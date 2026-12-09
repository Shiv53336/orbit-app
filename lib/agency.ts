/**
 * Orbit for agencies: a travel agency runs trips for its clients.
 *
 * The agency's own details live with the person's account (this phone, and their
 * users/{uid} document when cloud sync is on). A trip the agency creates carries a
 * copy (Trip.agency), so travellers see the name and logo without reading anyone's profile.
 */
import { useSyncExternalStore } from "react";
import { bookingStatus } from "./bookings";
import { tripPhase } from "./dates";
import { newId } from "./ids";
import { readJSON, writeJSON } from "./storage";
import type { Booking, Member, Trip, TripAgency, TripDoc, TripUpdate, UpdateKind, UserId } from "./types";

export interface Agency {
  name: string;
  city: string;
  phone: string;
  /** Square logo as a small data URL */
  logo?: string | null;
  createdAt: number;
}

/** "agency": Home shows the agency's trips. "own": Home shows the person's own trips. */
export type HomeMode = "agency" | "own";

interface AgencyState {
  agency: Agency | null;
  mode: HomeMode;
  /** The setup screen is open (first time, or editing) */
  setup: boolean;
}

const KEY = (uid: UserId) => `orbit.v1.agency.${uid}`;
const INTENT_KEY = "orbit.v1.agencyIntent";
const EMPTY: AgencyState = { agency: null, mode: "own", setup: false };

const cache = new Map<UserId, AgencyState>();
const listeners = new Set<() => void>();

function read(uid: UserId): AgencyState {
  let s = cache.get(uid);
  if (!s) {
    const saved = readJSON<Partial<AgencyState>>(KEY(uid), {});
    s = { agency: saved.agency ?? null, mode: saved.mode === "agency" && saved.agency ? "agency" : "own", setup: false };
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
  writeJSON(KEY(uid), { agency: next.agency, mode: next.mode });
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

export function agencyIntent(): boolean {
  try {
    return localStorage.getItem(INTENT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Remembered across sign-in: the welcome screen's agency row was tapped. */
export function setAgencyIntent(on: boolean) {
  try {
    if (on) localStorage.setItem(INTENT_KEY, "1");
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

/** Saves the agency on this phone and, with cloud sync, on the person's own account document. */
export async function saveAgency(uid: UserId, agency: Agency, cloud: boolean): Promise<void> {
  setAgencyIntent(false);
  write(uid, { agency, mode: "agency", setup: false });
  if (!cloud) return;
  try {
    const [{ doc, setDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    await setDoc(doc(firebaseDb(), "users", uid), { agency, updatedAt: Date.now() }, { merge: true });
  } catch {
    /* offline: it stays on this phone and is sent again with the next edit */
  }
}

/** A new phone or a reinstall: bring the agency back from the account. */
export async function restoreAgency(uid: UserId): Promise<void> {
  if (read(uid).agency) return;
  try {
    const [{ doc, getDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    const snap = await getDoc(doc(firebaseDb(), "users", uid));
    const remote = snap.exists() ? (snap.data() as { agency?: Agency }).agency : undefined;
    if (remote?.name) write(uid, { ...read(uid), agency: remote, mode: "agency", setup: false });
  } catch {
    /* offline or not allowed: nothing to restore */
  }
}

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

export function joinedCount(trip: Pick<Trip, "members" | "agency" | "ownerId">): { joined: number; total: number } {
  const all = travellers(trip);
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
    out.travellers += travellers(t).length;
  }
  return out;
}

/**
 * Names pasted from a sheet or a message, one traveller per line (commas and
 * semicolons split too). List numbers and phone numbers are dropped; names already
 * on the trip are skipped, whatever their capitals.
 */
export function parseNames(text: string, existing: string[] = []): string[] {
  const seen = new Set(existing.map((n) => n.trim().toLowerCase()));
  const out: string[] = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const name = raw
      .replace(/^\s*\d+\s*[.)-]\s*/, "")
      .replace(/[+\d][\d\s-]{6,}/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40);
    if (name.length < 2 || !/\p{L}/u.test(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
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

/** "10 min ago", "3 h ago", "Yesterday", or the date. */
export function fmtAgo(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  if (h < 48) return "Yesterday";
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * A copy of an earlier trip's plan for new dates: the same stops with nothing ticked off.
 * Stops get new ids; `ids` maps old to new so bookings and checklist links can follow.
 */
export function copyPlan(days: Trip["days"]): { days: Trip["days"]; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const copy = days.map((d) => ({
    ...d,
    stops: d.stops.map((s) => {
      const { done: _done, docId: _docId, road: _road, ...rest } = s;
      const id = newId();
      ids.set(s.id, id);
      return { ...rest, id };
    }),
  }));
  // A typed-in drive names the stop it leads to: point it at the copy
  for (const d of copy) for (const s of d.stops) if (s.legOverride?.toStopId) s.legOverride = { ...s.legOverride, toStopId: ids.get(s.legOverride.toStopId) ?? s.legOverride.toStopId };
  return { days: copy, ids };
}
