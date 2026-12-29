/**
 * Phone notifications: who hears about what, and in which words.
 *
 * The app tells the server only "something of this kind happened on this trip".
 * The server reads the trip and the item itself and builds the message here, so a
 * phone can't make up a notification's text or send one for a trip it isn't on.
 */
import { formatMoney, memberNow } from "./money";
import { fmtTime } from "./dates";
import { planWords } from "./planLog";
import type { Expense, Payment, Photo, TabKey, Trip, TripDoc, UserId } from "./types";

/** What a phone may ask the server to announce. Joining a trip is announced by the server itself (invitePush). */
export const NOTIFY_KINDS = ["update", "expense", "doc", "shift", "payment", "photos", "plan"] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

export interface PushMessage {
  title: string;
  body: string;
  /** The trip tab a tap opens */
  tab: TabKey;
  /** User ids to send to: never the person who did it */
  to: UserId[];
  /** What to open in that tab: "requests" is Trip info, where someone who asked can be let in */
  open?: "requests";
}

/** How old the thing may be and still be announced: a retry or a replay never notifies twice a day later. */
const FRESH_MS = 10 * 60_000;
/** What was done with no signal is announced once the phone is back online, up to a day later: the phone says that it waited (lib/alertQueue.ts) */
export const WAITED_MS = 24 * 3_600_000;
export const UPDATE_TITLE = { time: "Change of time", meeting: "Meeting point", late: "Running late", note: "Reminder" } as const;

type TripBits = Pick<Trip, "name" | "members" | "memberUserIds" | "updates" | "lastShift" | "agency" | "planLog">;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function others(trip: TripBits, actor: UserId): UserId[] {
  return trip.memberUserIds.filter((u) => u !== actor);
}

function nameOf(trip: TripBits, actor: UserId): string {
  return trip.members.find((m) => m.userId === actor)?.name.split(/\s+/)[0] || "Someone";
}

/**
 * The notification for one event, or null when nobody should be told: the sender
 * isn't on the trip, the item isn't theirs or is old, or there is nobody else to tell.
 */
export function buildPush(kind: NotifyKind, trip: TripBits, actor: UserId, now: number, item?: Partial<Expense> | Partial<TripDoc> | Partial<Payment> | Partial<Photo> | null, count = 1, waited = false): PushMessage | null {
  const fresh = waited ? WAITED_MS : FRESH_MS;
  if (!trip.memberUserIds.includes(actor)) return null;
  let to = others(trip, actor);
  const who = nameOf(trip, actor);
  let msg: Omit<PushMessage, "to"> | null = null;

  if (kind === "update") {
    const u = trip.updates?.[0];
    if (!u || u.by !== actor || now - u.at > fresh) return null;
    msg = { title: `${trip.name}: ${UPDATE_TITLE[u.kind] ?? "Update"}`, body: clip(u.text, 240), tab: "itinerary" };
  } else if (kind === "plan") {
    const words = planWords((trip.planLog ?? []).filter((c) => c.by === actor && now - c.at <= fresh), fmtTime);
    if (!words) return null;
    msg = { title: trip.name, body: clip(`${who} ${words}`, 200), tab: "itinerary" };
  } else if (kind === "shift") {
    const s = trip.lastShift;
    if (!s || s.by !== actor || now - s.at > fresh) return null;
    const later = s.minutes >= 0;
    if (s.minutes <= 0 && s.skipped) msg = { title: `${trip.name}: Day ${s.day} changed`, body: `${who} skipped ${s.skipped === 1 ? "a stop" : `${s.skipped} stops`}. The other times stay as planned.`, tab: "itinerary" };
    else msg = { title: `${trip.name}: Day ${s.day} moved`, body: `${who} moved the rest of the day ${Math.abs(s.minutes)} min ${later ? "later" : "earlier"}. Open the plan for the new times.`, tab: "itinerary" };
  } else if (kind === "expense") {
    const e = item as Partial<Expense> | null | undefined;
    if (!e?.title || e.createdBy !== actor || now - (e.createdAt ?? 0) > fresh) return null;
    // The agency stays out of the group's own cost-splitting
    if (trip.agency) to = to.filter((u) => u !== trip.agency!.ownerId);
    msg = { title: trip.name, body: `${who} added an expense: ${clip(e.title, 80)}`, tab: "expenses" };
  } else if (kind === "doc") {
    const d = item as Partial<TripDoc> | null | undefined;
    if (!d?.title || d.createdBy !== actor || d.visibility === "private" || now - (d.createdAt ?? 0) > fresh) return null;
    if (d.forMemberId) {
      // A ticket for one traveller goes to them alone
      const uid = trip.members.find((m) => m.id === d.forMemberId)?.userId;
      to = uid && uid !== actor ? [uid] : [];
      msg = { title: trip.name, body: `${who} sent you ${count > 1 ? `${count} tickets` : `a ticket: ${clip(d.title, 80)}`}`, tab: "vault" };
    } else {
      msg = { title: trip.name, body: count > 1 ? `${who} added ${count} files to the Vault` : `${who} added to the Vault: ${clip(d.title, 80)}`, tab: "vault" };
    }
  } else if (kind === "payment") {
    // A settle-up: the two people it is between hear of it, whoever marked it. Not the rest of the group.
    const p = item as Partial<Payment> | null | undefined;
    if (!p?.from || !p.to || !p.amountPaise || p.createdBy !== actor || now - (p.createdAt ?? 0) > fresh) return null;
    const payer = memberNow(trip.members, p.from);
    const payee = memberNow(trip.members, p.to);
    to = [payer?.userId, payee?.userId].filter((u): u is UserId => !!u && u !== actor && trip.memberUserIds.includes(u));
    const first = (name: string | undefined) => name?.split(/\s+/)[0] || "Someone";
    msg = { title: trip.name, body: `${who} marked as paid: ${first(payer?.name)} to ${first(payee?.name)}, ${formatMoney(p.amountPaise, p.currency ?? "INR")}`, tab: "expenses" };
  } else if (kind === "photos") {
    // One notification for a batch of uploads: the phone names the last photo of it, which must be the sender's and new
    const p = item as Partial<Photo> | null | undefined;
    const mine = !!p && (p.uploaderUid === actor || memberNow(trip.members, p.uploaderMemberId ?? "")?.userId === actor);
    if (!p || !mine || now - (p.uploadedAt ?? 0) > fresh) return null;
    // The agency's own office has no part in the group's album chatter
    msg = { title: trip.name, body: count > 1 ? `${who} added ${count} photos` : `${who} added a photo`, tab: "photos" };
  }
  return msg && to.length ? { ...msg, to } : null;
}

/** Joining a trip, announced by the server once it has happened (functions/src/invites.ts). */
export type InviteEvent = "joined" | "request" | "approved";

/**
 * - joined: someone came in by the invite link: the others on the trip are told.
 * - request: someone asked to join a trip that needs approval: the admin is told, since nothing else does.
 * - approved: the admin let them in: the person who asked is told.
 * `subject` is the person who joined or asked; `trip` is the trip after the change.
 */
export function invitePush(event: InviteEvent, trip: Pick<Trip, "name" | "members" | "memberUserIds" | "ownerId" | "joinRequests">, subject: UserId): PushMessage | null {
  const first = (name: string | undefined) => name?.split(/\s+/)[0] || "Someone";
  if (event === "request") {
    const req = trip.joinRequests?.find((r) => r.userId === subject);
    if (!req || !trip.ownerId || trip.ownerId === subject) return null;
    return { title: trip.name, body: `${first(req.name)} asked to join. Open the trip to let them in.`, tab: "itinerary", open: "requests", to: [trip.ownerId] };
  }
  if (!trip.memberUserIds.includes(subject)) return null;
  if (event === "approved") return { title: trip.name, body: "You're in. Open the trip to see the plan.", tab: "itinerary", to: [subject] };
  const to = trip.memberUserIds.filter((u) => u !== subject);
  const who = first(trip.members.find((m) => m.userId === subject)?.name);
  return to.length ? { title: trip.name, body: `${who} joined the trip`, tab: "itinerary", to } : null;
}
