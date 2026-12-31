/**
 * Orbit for agencies: a travel agency runs trips for its clients.
 *
 * The agency's own details live with the person's account (this phone, and their
 * users/{uid} document when cloud sync is on). A trip the agency creates carries a
 * copy (Trip.agency), so travellers see the name and logo without reading anyone's profile.
 */
import { useSyncExternalStore } from "react";
import { bookingStatus } from "./bookings";
import { addDays, diffDays, fmtSpan, fmtSpanYear, hasDates, parseISODate, startOfDay, toISODate, tripPhase } from "./dates";
import { newId } from "./ids";
import { paidIndex, standing, type Standing } from "./pay/plan";
import { readJSON, writeJSON } from "./storage";
import { notYetClients } from "./toLead";
import type { Wording } from "./pay/remind";
import type { CrewLeader } from "./crew";
import type { Booking, Member, PayHow, Room, Stay, Stop, Trip, TripAgency, TripDoc, TripUpdate, UpdateKind, UserId } from "./types";

export interface Agency {
  name: string;
  city: string;
  phone: string;
  /** Square logo as a small data URL */
  logo?: string | null;
  /** How travellers usually pay this agency: its own UPI ID, pay page and bank details. A trip can have its own (TripPay.how). */
  how?: PayHow;
  /** The agency's own wording for payment reminders (lib/pay/remind.ts) */
  wording?: Wording;
  /** The agency's tour leaders, on one list for all its trips (lib/crew.ts). Only the agency's own account can read it. */
  crew?: CrewLeader[];
  createdAt: number;
}

/** "agency": Home shows the agency's trips. "own": Home shows the person's own trips. */
export type HomeMode = "agency" | "own";

interface AgencyState {
  agency: Agency | null;
  mode: HomeMode;
  /** The setup screen is open (first time, or editing) */
  setup: boolean;
  /** When these details were last saved, on any device: the newer copy wins when two differ (syncAgency) */
  at?: number;
  /** Saved here but not on the account yet (it was offline): sent with the next sync */
  unsent?: boolean;
  /** The account did not take the last copy, though there was a connection. Forgotten when the app closes: the next start tries again. */
  failed?: boolean;
}

/** How a save got on: on the account, still on its way (no signal, a slow one), or not taken. On this phone it is saved in every case. */
export type AgencySaved = "saved" | "waiting" | "failed";

/** Fired when the account did not take the agency's details, or their removal (`detail.removed`): OrbitApp says so. Orbit goes on trying. */
export const AGENCY_SAVE_FAILED = "orbit:agency-save-failed";

const KEY = (uid: UserId) => `orbit.v1.agency.${uid}`;
const INTENT_KEY = "orbit.v1.agencyIntent";
const EMPTY: AgencyState = { agency: null, mode: "own", setup: false };

const cache = new Map<UserId, AgencyState>();
const listeners = new Set<() => void>();

function read(uid: UserId): AgencyState {
  let s = cache.get(uid);
  if (!s) {
    const saved = readJSON<Partial<AgencyState>>(KEY(uid), {});
    s = { agency: saved.agency ?? null, mode: saved.mode === "agency" && saved.agency ? "agency" : "own", setup: false, ...(saved.at ? { at: saved.at } : {}), ...(saved.unsent ? { unsent: true } : {}) };
    // Someone who tapped "Are you a travel agency?" before signing in lands on setup
    if (agencyIntent()) {
      if (s.agency) setAgencyIntent(false);
      else s = { ...s, setup: true };
    }
    cache.set(uid, s);
  }
  return s;
}

function write(uid: UserId, next: AgencyState) {
  cache.set(uid, next);
  writeJSON(KEY(uid), { agency: next.agency, mode: next.mode, ...(next.at ? { at: next.at } : {}), ...(next.unsent ? { unsent: true } : {}) });
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useAgencyState(uid: UserId): AgencyState {
  return useSyncExternalStore(
    subscribe,
    () => read(uid),
    () => EMPTY,
  );
}

/** The choice is for the sign-in it was made for: it lapses after this long, whatever happened to that sign-in */
export const INTENT_FOR_MS = 15 * 60_000;

/** Whether a stored choice still counts. "1" is how older versions wrote it, with no time: it is let go. */
export function intentStands(stored: string | null, now: number): boolean {
  const at = Number(stored);
  return Number.isFinite(at) && at > 1 && now - at >= 0 && now - at < INTENT_FOR_MS;
}

export function agencyIntent(): boolean {
  try {
    return intentStands(localStorage.getItem(INTENT_KEY), Date.now());
  } catch {
    return false;
  }
}

/** Remembered across sign-in: the sign-in screen was set to an agency. */
export function setAgencyIntent(on: boolean) {
  try {
    if (on) localStorage.setItem(INTENT_KEY, String(Date.now()));
    else localStorage.removeItem(INTENT_KEY);
  } catch {
    /* private mode: setup can still be opened from the profile */
  }
}

export function openAgencySetup(uid: UserId, open: boolean) {
  if (!open) setAgencyIntent(false);
  write(uid, { ...read(uid), setup: open });
}

export function setHomeMode(uid: UserId, mode: HomeMode) {
  const s = read(uid);
  write(uid, { ...s, mode: s.agency ? mode : "own" });
}

/** The details as they are now, for a change that starts from them outside a screen's own draw */
export const agencyNow = (uid: UserId): Agency | null => read(uid).agency;

/** Which save each person was told about, so a retry that fails too does not say it again */
const told = new Map<UserId, number>();
/** Tried again after this long, three times; then at the next start, or when the app comes back to the front (syncAgency) */
const RETRY_MS = [20_000, 60_000, 180_000];
const tries = new Map<UserId, { at: number; n: number }>();

function tryLater(uid: UserId, at: number) {
  const n = tries.get(uid)?.at === at ? tries.get(uid)!.n : 0;
  if (n >= RETRY_MS.length) return;
  tries.set(uid, { at, n: n + 1 });
  setTimeout(() => {
    // Saved meanwhile, or changed again (that save has its own tries)
    if (read(uid).unsent && read(uid).at === at) void sendAgency(uid, read(uid).agency, at);
  }, RETRY_MS[n]);
}

/** Sends this device's copy to the account; null is an agency that was removed. What was not sent stays marked unsent. */
async function sendAgency(uid: UserId, agency: Agency | null, at: number): Promise<AgencySaved> {
  try {
    const [{ doc, setDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    await setDoc(doc(firebaseDb(), "users", uid), { agency, agencyAt: at, agencyRemoved: !agency, updatedAt: Date.now() }, { merge: true });
    const s = read(uid);
    // Only if nothing newer was saved here while this was on its way
    if (s.at === at) write(uid, { ...s, unsent: false, failed: false });
    return "saved";
  } catch {
    const s = read(uid);
    // Something newer is on its way and holds this change too: how that one gets on is what counts
    if (s.at !== at) return "waiting";
    tryLater(uid, at);
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "waiting";
    write(uid, { ...s, unsent: true, failed: true });
    if (told.get(uid) !== at) {
      told.set(uid, at);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(AGENCY_SAVE_FAILED, { detail: { removed: !agency } }));
    }
    return "failed";
  }
}

/** The database answers only once it has a connection. The screen waits a moment for a refusal, and no longer. */
function answer(sending: Promise<AgencySaved>): Promise<AgencySaved> {
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return Promise.race([sending, new Promise<AgencySaved>((r) => setTimeout(() => r("waiting"), offline ? 0 : 1000))]);
}

/** "Try again": sends what the account did not take. Says so again when it still doesn't. */
export async function resendAgency(uid: UserId): Promise<AgencySaved> {
  const s = read(uid);
  if (!s.unsent || !s.at) return "saved";
  told.delete(uid);
  tries.delete(uid);
  return answer(sendAgency(uid, s.agency, s.at));
}

/** When this save was made. Later than the one before it even in the same instant, or on a clock behind the other device's: the newer copy wins. */
const stamp = (uid: UserId): number => Math.max(Date.now(), (read(uid).at ?? 0) + 1);

/** Saves the agency on this phone and, with cloud sync, on the person's own account document. */
export async function saveAgency(uid: UserId, agency: Agency, cloud: boolean): Promise<AgencySaved> {
  setAgencyIntent(false);
  const at = stamp(uid);
  write(uid, { agency, mode: "agency", setup: false, at, unsent: cloud });
  return cloud ? answer(sendAgency(uid, agency, at)) : "saved";
}

/**
 * Changes some of the agency's settings (how travellers pay, the reminder wording) from wherever the person is:
 * unlike saveAgency it does not move them to agency home or close the setup screen.
 */
export async function patchAgency(uid: UserId, patch: Partial<Agency>, cloud: boolean): Promise<AgencySaved> {
  const s = read(uid);
  if (!s.agency) return "saved";
  const agency = { ...s.agency, ...patch };
  const at = stamp(uid);
  write(uid, { ...s, agency, at, unsent: cloud, failed: false });
  return cloud ? answer(sendAgency(uid, agency, at)) : "saved";
}

/**
 * Stops being an agency on Orbit: the agency home and its details go, here and on the person's other
 * devices. Client trips already made stay as they are, with the agency's name on them. There was no way
 * back out once "Are you a travel agency?" had been filled in, even by mistake.
 */
export async function removeAgency(uid: UserId, cloud: boolean): Promise<AgencySaved> {
  const at = stamp(uid);
  setAgencyIntent(false);
  // With no signal it is gone on this phone, and on the account (and the other devices) once this one is online
  write(uid, { agency: null, mode: "own", setup: false, at, unsent: cloud });
  return cloud ? answer(sendAgency(uid, null, at)) : "saved";
}

/**
 * Which copy of the agency's details stands when this device and the account differ: the one saved last.
 * The device's copy used to be read from the account only once, on a new phone. Bank or UPI details changed
 * on the laptop stayed old on the phone, and the phone's next save put the old ones back on the account.
 *  - "remote": take the account's copy.  - "send": this device's copy is newer (or was never sent): send it.
 * A copy from before times were kept counts as the oldest, so the account's copy wins over it.
 */
export function newerAgency(local: { agency: Agency | null; at?: number; unsent?: boolean }, remote: { agency?: Agency | null; at?: number; removed?: boolean } | null): "remote" | "send" | "keep" | "gone" {
  const theirs = remote?.agency?.name ? remote.agency : null;
  // Removed on another device, later than anything saved here: it goes here too, instead of being sent back
  if (remote?.removed && !theirs) return local.agency && (remote.at ?? 0) >= (local.at ?? 0) ? "gone" : local.agency ? "send" : "keep";
  if (!local.agency) {
    // Removed here, and the account has not heard of it yet: it must not come back from there
    if (theirs && local.unsent && (local.at ?? 0) >= (remote?.at ?? 0)) return "send";
    return theirs ? "remote" : "keep";
  }
  if (!theirs) return "send";
  if (JSON.stringify(theirs) === JSON.stringify(local.agency)) return local.unsent ? "send" : "keep";
  const mine = local.at ?? 0;
  const their = remote?.at ?? 0;
  if (local.unsent && mine >= their) return "send";
  return their >= mine ? "remote" : "send";
}

/** Brings this device and the account to the same agency details: on a new phone, at every start and when the app comes back to the front. */
export async function syncAgency(uid: UserId): Promise<void> {
  try {
    const [{ doc, getDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    const snap = await getDoc(doc(firebaseDb(), "users", uid));
    const data = snap.exists() ? (snap.data() as { agency?: Agency | null; agencyAt?: number; agencyRemoved?: boolean }) : null;
    const s = read(uid);
    const pick = newerAgency(s, data ? { agency: data.agency, at: data.agencyAt, removed: !!data.agencyRemoved } : null);
    if (pick === "gone") write(uid, { agency: null, mode: "own", setup: false, at: data!.agencyAt ?? 0 });
    else if (pick === "remote") write(uid, { ...s, agency: data!.agency!, mode: s.agency ? s.mode : "agency", setup: s.agency ? s.setup : false, at: data!.agencyAt ?? 0, unsent: false, failed: false });
    else if (pick === "send") {
      const at = s.at ?? Date.now();
      if (!s.at) write(uid, { ...s, at, unsent: true });
      await sendAgency(uid, s.agency, at);
    }
  } catch {
    /* offline or not allowed: nothing to bring in now */
  }
}

/** @deprecated the old name: it only ran on a phone with no agency saved */
export const restoreAgency = syncAgency;

/** For tests */
export function forgetAgencyCache() {
  cache.clear();
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** What a trip carries about its agency. */
export function tripAgency(agency: Agency, ownerId: UserId): TripAgency {
  return { ownerId, name: agency.name, ...(agency.city ? { city: agency.city } : {}), ...(agency.phone ? { phone: agency.phone } : {}), ...(agency.logo ? { logo: agency.logo } : {}) };
}

/**
 * The agency's trips that should show its details as they are now: every client trip that has not finished.
 * A trip kept the name, number and logo it was made with, so a changed phone number left travellers on a
 * running trip calling the old one. Trips that are over keep what they had: they are a record.
 * Each entry is the trip with the `agency` to save on it (its tour leaders untouched).
 */
export function tripsToRefresh<T extends Pick<Trip, "agency" | "startDate" | "days">>(trips: T[], uid: UserId, agency: Agency, now: Date): { trip: T; agency: TripAgency }[] {
  const out: { trip: T; agency: TripAgency }[] = [];
  for (const trip of trips) {
    if (!isAgencyOwner(trip, uid) || tripPhase(trip, now).phase === "done") continue;
    const was = trip.agency!;
    const next: TripAgency = { ...tripAgency(agency, uid), ...(was.leaders ? { leaders: was.leaders } : {}), ...(was.toLead ? { toLead: was.toLead } : {}), ...(was.seats ? { seats: was.seats } : {}), ...(was.paper ? { paper: was.paper } : {}) };
    const same = was.name === next.name && (was.city ?? "") === (next.city ?? "") && (was.phone ?? "") === (next.phone ?? "") && (was.logo ?? null) === (next.logo ?? null);
    if (!same) out.push({ trip, agency: next });
  }
  return out;
}

export function isAgencyOwner(trip: Pick<Trip, "agency">, uid: UserId): boolean {
  return !!trip.agency && trip.agency.ownerId === uid;
}

/** The trips this person runs as an agency. */
export function agencyTrips<T extends Pick<Trip, "agency">>(trips: T[], uid: UserId): T[] {
  return trips.filter((t) => isAgencyOwner(t, uid));
}

/** Two letters for the logo tile: "Shree Yatra Travels" → "SY". */
export function agencyInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

/** Travellers are everyone on the trip but the agency itself. */
export function travellers(trip: Pick<Trip, "members" | "agency" | "ownerId">): Member[] {
  const agent = trip.agency?.ownerId ?? null;
  return trip.members.filter((m) => !agent || m.userId !== agent);
}

/** Clients who are in the app, out of all of them. Leaders are the agency's own people and are in no count. */
export function joinedCount(trip: Pick<Trip, "members" | "agency" | "ownerId">): { joined: number; total: number } {
  const all = guests(trip);
  return { joined: all.filter((m) => m.userId).length, total: all.length };
}

export interface AgencyTotals {
  live: number;
  upcoming: number;
  travellers: number;
}

/** The three numbers at the top of agency home: trips live now, trips coming up, travellers on those. */
export function agencyTotals(trips: Pick<Trip, "startDate" | "days" | "members" | "agency" | "ownerId">[], now: Date): AgencyTotals {
  const out: AgencyTotals = { live: 0, upcoming: 0, travellers: 0 };
  for (const t of trips) {
    const p = tripPhase(t, now).phase;
    if (p === "done") continue;
    if (p === "live") out.live++;
    else out.upcoming++;
    out.travellers += guests(t).length;
  }
  return out;
}

/** Tickets a traveller can see: the ones shared with everyone plus the ones meant for them. */
export function ticketsFor(memberId: string, docs: Pick<TripDoc, "forMemberId" | "visibility" | "file">[]): { own: number; shared: number } {
  let own = 0;
  let shared = 0;
  for (const d of docs) {
    if (d.visibility === "private" || !d.file) continue;
    if (d.forMemberId === memberId) own++;
    else if (!d.forMemberId) shared++;
  }
  return { own, shared };
}

/** Whether this person may see a document: one meant for a single traveller is hidden from the others. */
export function canSeeDoc(doc: Pick<TripDoc, "forMemberId" | "createdBy">, meId: string, uid: UserId, agencyOwner: boolean): boolean {
  return !doc.forMemberId || doc.forMemberId === meId || doc.createdBy === uid || agencyOwner;
}

export interface Attention {
  key: "urgent" | "book" | "join" | "tickets";
  tone: "red" | "gold";
  title: string;
  text: string;
}

/** What still needs doing on a trip, most pressing first. Empty when everything is in hand. */
export function needsAttention(trip: Pick<Trip, "members" | "agency" | "ownerId">, bookings: Pick<Booking, "title" | "tag" | "status" | "booked">[], docs: Pick<TripDoc, "forMemberId" | "visibility" | "file">[]): Attention[] {
  const out: Attention[] = [];
  const open = bookings.filter((b) => bookingStatus(b) !== "booked");
  const urgent = open.filter((b) => b.tag === "Urgent");
  const rest = open.filter((b) => b.tag !== "Urgent" && b.tag !== "Optional");
  const names = (list: { title: string }[]) =>
    list
      .slice(0, 3)
      .map((b) => b.title)
      .join(", ") + (list.length > 3 ? ` and ${list.length - 3} more` : "");
  if (urgent.length) out.push({ key: "urgent", tone: "red", title: `${urgent.length} urgent booking${urgent.length === 1 ? "" : "s"}`, text: names(urgent) });
  if (rest.length) out.push({ key: "book", tone: "gold", title: `${rest.length} booking${rest.length === 1 ? "" : "s"} to make`, text: names(rest) });
  const { joined, total } = joinedCount(trip);
  if (total === 0) out.push({ key: "join", tone: "gold", title: "No travellers yet", text: "Add their names or share the invite" });
  else if (joined < total) out.push({ key: "join", tone: "gold", title: `${total - joined} traveller${total - joined === 1 ? " hasn't" : "s haven't"} joined`, text: "Send them the invite again" });
  const shared = docs.some((d) => d.visibility !== "private" && !!d.file);
  if (total > 0 && !shared) out.push({ key: "tickets", tone: "gold", title: "No tickets shared yet", text: "Travellers find them in their Vault" });
  return out;
}

export const UPDATE_LABEL: Record<UpdateKind, string> = { time: "Change of time", meeting: "Meeting point", late: "Running late", note: "Reminder" };
const KEEP_UPDATES = 20;

/** Adds an update to the front of the trip's list, keeping the latest few. */
export function withUpdate(updates: TripUpdate[] | undefined, kind: UpdateKind, text: string, by: UserId, at: number): TripUpdate[] {
  return [{ id: newId(), kind, text: text.trim().slice(0, 500), by, at }, ...(updates ?? [])].slice(0, KEEP_UPDATES);
}

export function latestUpdate(trip: Pick<Trip, "updates">): TripUpdate | null {
  return trip.updates?.[0] ?? null;
}

/** The message to paste into WhatsApp alongside the in-app update. */
export function updateMessage(trip: Pick<Trip, "name" | "agency">, kind: UpdateKind, text: string): string {
  const from = trip.agency?.name ? ` from ${trip.agency.name}` : "";
  return `${trip.name}: ${UPDATE_LABEL[kind].toLowerCase()}${from}\n\n${text.trim()}`;
}

/** "10 min ago", "3 h ago", "Yesterday", or the date: "27 December". Yesterday is the day before today, not any time up to two days ago. */
export function fmtAgo(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const [then, today] = [startOfDay(new Date(at)), startOfDay(new Date(now))];
  if (diffDays(today, then) === 1) return "Yesterday";
  const day = toISODate(then);
  return then.getFullYear() === today.getFullYear() ? fmtSpan(day, day) : fmtSpanYear(day, day);
}

/**
 * A copy of an earlier trip's plan for new dates: the same stops with nothing ticked off.
 * Stops get new ids; `ids` maps old to new so bookings and checklist links can follow.
 */
/**
 * What a copied trip takes from the earlier one besides its plan: the price and its instalments (dates moved
 * by as many days as the trip itself), the contacts, the hotels with their rooms empty, and the "Good to
 * know" notes. A copy used to bring the plan, bookings and checklists only, and all of this was typed again
 * for every departure. Nothing about people comes along: no payments, own prices or room lists.
 */
export function copyExtras(src: Pick<Trip, "startDate" | "pay" | "contacts" | "stays" | "info">, newStart: string): Partial<Pick<Trip, "pay" | "contacts" | "stays" | "info">> {
  const shift = diffDays(parseISODate(newStart), parseISODate(src.startDate));
  // From or to a trip without dates there is no number of days to move by
  const dated = hasDates(src) && hasDates({ startDate: newStart });
  const move = (iso: string | null | undefined) => (iso && dated ? toISODate(addDays(parseISODate(iso), shift)) : null);
  const out: Partial<Pick<Trip, "pay" | "contacts" | "stays" | "info">> = {};
  if (src.pay) {
    const { paid: _paid, own: _own, records: _records, tallied: _tallied, ...plan } = src.pay;
    out.pay = { ...plan, due: move(plan.due), ...(plan.parts ? { parts: plan.parts.map((p) => ({ ...p, due: move(p.due) })) } : {}), paid: {} };
  }
  if (src.contacts?.length) out.contacts = src.contacts.map((c) => ({ ...c, id: newId() }));
  // The nights are the earlier trip's: left for the organiser to fill in
  if (src.stays?.length) out.stays = src.stays.map((s) => ({ ...s, id: newId(), when: "", rooms: s.rooms.map((r) => ({ ...r, id: newId(), members: [] })) }));
  if (src.info?.length) out.info = src.info.map((i) => ({ ...i, id: newId() }));
  return out;
}

export function copyPlan(days: Trip["days"]): { days: Trip["days"]; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const copy = days.map((d) => ({
    ...d,
    stops: d.stops.map((s) => {
      const { done: _done, skipped: _skipped, docId: _docId, road: _road, ...rest } = s;
      const id = newId();
      ids.set(s.id, id);
      return { ...rest, id };
    }),
  }));
  // A typed-in drive names the stop it leads to: point it at the copy
  for (const d of copy) for (const s of d.stops) if (s.legOverride?.toStopId) s.legOverride = { ...s.legOverride, toStopId: ids.get(s.legOverride.toStopId) ?? s.legOverride.toStopId };
  // So does the organiser's own time for a leg ("6 h" for a trek day)
  for (const d of copy) for (const s of d.stops) if (s.legTime?.toStopId) s.legTime = { ...s.legTime, toStopId: ids.get(s.legTime.toStopId) ?? s.legTime.toStopId };
  // And a drive with stops on the way (Stop.drive)
  for (const d of copy) for (const s of d.stops) if (s.drive) s.drive = { ...s.drive, toStopId: ids.get(s.drive.toStopId) ?? s.drive.toStopId };
  return { days: copy, ids };
}

// ---------------------------------------------------------------------------
// Running the trip: who may manage, roll call, rooming, payments, feedback
// ---------------------------------------------------------------------------

/** The agency and its tour leaders get the Manage tab. */
export function canManage(trip: Pick<Trip, "agency">, uid: UserId): boolean {
  return !!trip.agency && (trip.agency.ownerId === uid || !!trip.agency.leaders?.includes(uid));
}

/**
 * What someone running an agency trip may do while they look at it as a traveller ("See it as a traveller"):
 * nothing a client could not. The link used to open the same editable Plan, which showed the agency nothing
 * of what its clients get.
 */
export function asTravellerView(runs: boolean, canEdit: boolean, preview: boolean): { runs: boolean; canEdit: boolean; preview: boolean } {
  const on = preview && runs;
  return on ? { runs: false, canEdit: false, preview: true } : { runs, canEdit, preview: false };
}

/**
 * Friends plan together, all but those whoever runs the trip lets only look at it (Trip.lookers); on an agency trip only
 * the agency and its tour leaders change the plan (the security rules say the same).
 */
export function canEditPlan(trip: Pick<Trip, "agency" | "ownerId" | "lookers">, uid: UserId): boolean {
  if (trip.ownerId === uid) return true;
  return trip.agency ? canManage(trip, uid) : !trip.lookers?.includes(uid);
}

/** Bookings are an agency's own work list, which its clients don't see. On a friends' trip they are everyone's, also of someone who may only look at the plan. */
export function sharesBookings(trip: Pick<Trip, "agency" | "ownerId">, uid: UserId): boolean {
  return !trip.agency || canEditPlan(trip, uid);
}

/**
 * The paying clients: travellers without the tour leaders, who are the agency's own people. Used for the count,
 * rooms, payments and feedback. Someone picked to lead (toLead) is not a client either, and neither is the account
 * that may be theirs, until the agency has said who it is: a leader must never be told to pay for the trip.
 */
export function guests(trip: Pick<Trip, "members" | "agency" | "ownerId">): Member[] {
  const staff = trip.agency?.leaders ?? [];
  const asked = notYetClients(trip);
  return travellers(trip).filter((m) => !asked.has(m.id) && (!m.userId || !staff.includes(m.userId)));
}

/** Whether this person is one of the clients: someone who pays, signs and is counted. */
export function isGuest(trip: Pick<Trip, "members" | "agency" | "ownerId">, memberId: string): boolean {
  return guests(trip).some((m) => m.id === memberId);
}

/**
 * Who shares a trip's costs. On an agency trip that is the travellers: the agency and its tour leaders have no
 * Expenses tab and are not part of the clients' shared costs. On a friends trip it is everyone.
 */
export function splitByDefault(trip: Pick<Trip, "members" | "agency" | "ownerId">): Set<string> {
  const among = trip.agency ? guests(trip) : trip.members;
  return new Set((among.length ? among : trip.members).map((m) => m.id));
}

/**
 * Who a new expense is split between to begin with. Friends share: everyone. The travellers of an agency don't know
 * each other, so there it is only for the person who adds it, until they pick who shares it.
 */
export function newSplit(trip: Pick<Trip, "members" | "agency" | "ownerId">, meId: string): Set<string> {
  return trip.agency ? new Set([meId]) : splitByDefault(trip);
}

export function rollCallState(trip: Pick<Trip, "members" | "agency" | "ownerId" | "rollCall">): { here: Member[]; missing: Member[]; total: number } {
  const ticked = new Set(trip.rollCall?.here ?? []);
  const away = new Set((trip.rollCall?.away ?? []).filter((id) => !ticked.has(id)));
  const all = guests(trip).filter((m) => !away.has(m.id));
  return { here: all.filter((m) => ticked.has(m.id)), missing: all.filter((m) => !ticked.has(m.id)), total: all.length };
}

export interface RoomOf {
  stay: Stay;
  room: Room;
  /** The others in the same room */
  mates: Member[];
}

/** Where a traveller sleeps at each stay, in the order the stays were entered. */
export function roomsOf(trip: Pick<Trip, "members" | "stays">, memberId: string): RoomOf[] {
  const out: RoomOf[] = [];
  for (const stay of trip.stays ?? []) {
    const room = stay.rooms.find((r) => r.members.includes(memberId));
    if (room) out.push({ stay, room, mates: room.members.filter((id) => id !== memberId).flatMap((id) => trip.members.find((m) => m.id === id) ?? []) });
  }
  return out;
}

/**
 * Clients with no room at a stay, and how many have one. A leader without a room is not somebody left over: many
 * sleep elsewhere. `staff` are those, for whoever wants to give them one. `heads` is everyone the hotel gets.
 */
export function stayState(trip: Pick<Trip, "members" | "agency" | "ownerId">, stay: Stay): { unplaced: Member[]; placed: number; total: number; staff: Member[]; heads: number } {
  const all = guests(trip);
  const clients = new Set(all.map((m) => m.id));
  const inRoom = new Set(stay.rooms.flatMap((r) => r.members));
  const unplaced = all.filter((m) => !inRoom.has(m.id));
  const staff = travellers(trip).filter((m) => !clients.has(m.id));
  return { unplaced, placed: all.length - unplaced.length, total: all.length, staff: staff.filter((m) => !inRoom.has(m.id)), heads: all.length + staff.filter((m) => inRoom.has(m.id)).length };
}

/** Moves a traveller into a room (or out of every room with roomId null); nobody is in two rooms at one stay. */
export function placeInRoom(stays: Stay[], stayId: string, memberId: string, roomId: string | null): Stay[] {
  return stays.map((s) => (s.id !== stayId ? s : { ...s, rooms: s.rooms.map((r) => ({ ...r, members: r.id === roomId ? [...r.members.filter((id) => id !== memberId), memberId] : r.members.filter((id) => id !== memberId) })) }));
}

/** The rooming list as plain text, for the hotel: "201 (Twin): Asha Kulkarni, Ravi Deshmukh". */
export function roomingText(trip: Pick<Trip, "name" | "members" | "agency" | "ownerId">, stay: Stay): string {
  const name = (id: string) => trip.members.find((m) => m.id === id)?.name ?? "";
  const lines = stay.rooms.filter((r) => r.members.length).map((r) => `${r.no}${r.kind ? ` (${r.kind})` : ""}: ${r.members.map(name).filter(Boolean).join(", ")}`);
  const { unplaced, heads } = stayState(trip, stay);
  const head = `${trip.name}: rooming list${stay.hotel ? ` for ${stay.hotel}` : ""}${stay.when ? `, ${stay.when}` : ""}`;
  return [head, `${heads} guest${heads === 1 ? "" : "s"}, ${lines.length} room${lines.length === 1 ? "" : "s"}`, "", ...lines, ...(unplaced.length ? ["", `No room yet: ${unplaced.map((m) => m.name).join(", ")}`] : []), ...(trip.agency?.name ? ["", trip.agency.name + (trip.agency.phone ? `, ${trip.agency.phone}` : "")] : [])].join("\n");
}

/** One traveller on the payments list: who, and where they stand on their plan (lib/pay/plan.ts). */
export interface PayRow extends Standing {
  member: Member;
}

export interface PayState {
  received: number;
  due: number;
  overdue: PayRow[];
  pending: PayRow[];
  full: PayRow[];
  /**
   * Money written down for people who are no longer on the trip (removed after they paid). It is not part
   * of `received`, which is the people travelling, but it must not vanish from the books: it came in, and
   * is either owed back or kept.
   */
  fromLeft: { amount: number; people: number };
  /**
   * People on the trip who have paid and are not clients any more: made a tour leader, or picked to be one. They owe
   * nothing now, but their money came in, so it stays part of `received` and is shown with their name.
   */
  leading: { member: Member; paid: number }[];
}

/**
 * Who has paid what. Overdue = something is still unpaid after its date. `today` is YYYY-MM-DD.
 * Each traveller's price, plan and payments are worked out in lib/pay/plan.ts, so every screen agrees.
 */
export function payState(trip: Pick<Trip, "members" | "agency" | "ownerId" | "pay">, today: string): PayState {
  const out: PayState = { received: 0, due: 0, overdue: [], pending: [], full: [], fromLeft: { amount: 0, people: 0 }, leading: [] };
  const pay = trip.pay;
  if (!pay) return out;
  const paid = paidIndex(pay);
  const here = new Set(trip.members.flatMap((m) => [m.id, ...(m.was ?? [])]));
  for (const id of new Set([...Object.keys(pay.paid ?? {}), ...Object.values(pay.records ?? {}).map((r) => r?.memberId).filter((x): x is string => !!x)])) {
    const amount = here.has(id) ? 0 : paid(id);
    if (amount > 0) out.fromLeft = { amount: out.fromLeft.amount + amount, people: out.fromLeft.people + 1 };
  }
  const clients = guests(trip);
  for (const member of trip.members) {
    const amount = clients.includes(member) ? 0 : paid(member.id);
    if (amount > 0) {
      out.leading.push({ member, paid: amount });
      out.received += amount;
    }
  }
  for (const member of clients) {
    const row: PayRow = { member, ...standing(pay, member.id, today, paid(member.id)) };
    out.received += row.paid;
    out.due += row.owes;
    (row.owes === 0 ? out.full : row.late > 0 ? out.overdue : out.pending).push(row);
  }
  return out;
}

/** The agency's name and number under a message it sends. */
export function signOff(trip: Pick<Trip, "agency">): string {
  return trip.agency?.name ? `\n\n${trip.agency.name}${trip.agency.phone ? `, ${trip.agency.phone}` : ""}` : "";
}

export const FEEDBACK_QUESTIONS = [
  { key: "overall", label: "Overall" },
  { key: "stay", label: "Stay" },
  { key: "food", label: "Food" },
  { key: "leader", label: "Tour leader" },
] as const;
export type FeedbackKey = (typeof FEEDBACK_QUESTIONS)[number]["key"];

export interface FeedbackSummary {
  answered: number;
  total: number;
  /** One decimal, 0 when nobody rated that question */
  avg: Record<FeedbackKey, number>;
  comments: { member: Member | null; text: string; stars: number; at: number }[];
}

export function feedbackSummary(trip: Pick<Trip, "members" | "agency" | "ownerId" | "feedback">): FeedbackSummary {
  const all = guests(trip);
  // Answers count only from the clients: a traveller who was later made a tour leader drops out
  const asked = new Set(all.map((m) => m.id));
  const entries = Object.entries(trip.feedback ?? {}).filter(([id, f]) => asked.has(id) && f && f.overall > 0);
  const avg = {} as Record<FeedbackKey, number>;
  for (const q of FEEDBACK_QUESTIONS) {
    const rated = entries.map(([, f]) => f[q.key]).filter((n) => n > 0);
    avg[q.key] = rated.length ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 : 0;
  }
  const comments = entries
    .filter(([, f]) => f.text.trim())
    .map(([id, f]) => ({ member: trip.members.find((m) => m.id === id) ?? null, text: f.text.trim(), stars: f.overall, at: f.at }))
    .sort((a, b) => b.at - a.at);
  // Someone who answered and has left the app since was asked too
  const said = new Set(entries.map(([id]) => id));
  return { answered: entries.length, total: all.filter((m) => m.userId || said.has(m.id)).length, avg, comments };
}

/** Travellers are asked on the last day of the trip and for two weeks after it. */
export function feedbackOpen(trip: Pick<Trip, "startDate" | "days" | "agency">, now: Date): boolean {
  if (!trip.agency) return false;
  const p = tripPhase(trip, now);
  return (p.phase === "live" && p.day === trip.days.length) || (p.phase === "done" && p.daysAgo <= 14);
}

/** What is happening now on a trip day and what comes next, from the day's stop times. `hhmm` is the time now. */
export function nowAndNext(stops: Pick<Stop, "time" | "place">[], hhmm: string): { now: Pick<Stop, "time" | "place"> | null; next: Pick<Stop, "time" | "place"> | null } {
  const sorted = [...stops].filter((s) => s.time).sort((a, b) => a.time.localeCompare(b.time));
  let now: Pick<Stop, "time" | "place"> | null = null;
  let next: Pick<Stop, "time" | "place"> | null = null;
  for (const s of sorted) {
    if (s.time <= hhmm) now = s;
    else if (!next) next = s;
  }
  return { now, next };
}

export const INFO_STARTERS = ["Meeting point", "What to carry", "Dress code", "Included"] as const;
