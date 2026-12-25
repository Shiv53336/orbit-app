/**
 * Phone notifications: who hears about what, and in which words.
 *
 * The app tells the server only "something of this kind happened on this trip".
 * The server reads the trip and the item itself and builds the message here, so a
 * phone can't make up a notification's text or send one for a trip it isn't on.
 */
import type { Expense, TabKey, Trip, TripDoc, UserId } from "./types";

export const NOTIFY_KINDS = ["update", "expense", "doc", "shift"] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

export interface PushMessage {
  title: string;
  body: string;
  /** The trip tab a tap opens */
  tab: TabKey;
  /** User ids to send to: never the person who did it */
  to: UserId[];
}

/** How old the thing may be and still be announced: a retry or a replay never notifies twice a day later. */
const FRESH_MS = 10 * 60_000;
const UPDATE_TITLE = { time: "Change of time", meeting: "Meeting point", late: "Running late", note: "Reminder" } as const;

type TripBits = Pick<Trip, "name" | "members" | "memberUserIds" | "updates" | "lastShift" | "agency">;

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
export function buildPush(kind: NotifyKind, trip: TripBits, actor: UserId, now: number, item?: Partial<Expense> | Partial<TripDoc> | null, count = 1): PushMessage | null {
  if (!trip.memberUserIds.includes(actor)) return null;
  let to = others(trip, actor);
  const who = nameOf(trip, actor);
  let msg: Omit<PushMessage, "to"> | null = null;

  if (kind === "update") {
    const u = trip.updates?.[0];
    if (!u || u.by !== actor || now - u.at > FRESH_MS) return null;
    msg = { title: `${trip.name}: ${UPDATE_TITLE[u.kind] ?? "Update"}`, body: clip(u.text, 240), tab: "itinerary" };
  } else if (kind === "shift") {
    const s = trip.lastShift;
    if (!s || s.by !== actor || now - s.at > FRESH_MS) return null;
    const later = s.minutes >= 0;
    msg = { title: `${trip.name}: Day ${s.day} moved`, body: `${who} moved the rest of the day ${Math.abs(s.minutes)} min ${later ? "later" : "earlier"}. Open the plan for the new times.`, tab: "itinerary" };
  } else if (kind === "expense") {
    const e = item as Partial<Expense> | null | undefined;
    if (!e?.title || e.createdBy !== actor || now - (e.createdAt ?? 0) > FRESH_MS) return null;
    // The agency stays out of the group's own cost-splitting
    if (trip.agency) to = to.filter((u) => u !== trip.agency!.ownerId);
    msg = { title: trip.name, body: `${who} added an expense: ${clip(e.title, 80)}`, tab: "expenses" };
  } else if (kind === "doc") {
    const d = item as Partial<TripDoc> | null | undefined;
    if (!d?.title || d.createdBy !== actor || d.visibility === "private" || now - (d.createdAt ?? 0) > FRESH_MS) return null;
    if (d.forMemberId) {
      // A ticket for one traveller goes to them alone
      const uid = trip.members.find((m) => m.id === d.forMemberId)?.userId;
      to = uid && uid !== actor ? [uid] : [];
      msg = { title: trip.name, body: `${who} sent you ${count > 1 ? `${count} tickets` : `a ticket: ${clip(d.title, 80)}`}`, tab: "vault" };
    } else {
      msg = { title: trip.name, body: count > 1 ? `${who} added ${count} files to the Vault` : `${who} added to the Vault: ${clip(d.title, 80)}`, tab: "vault" };
    }
  }
  return msg && to.length ? { ...msg, to } : null;
}
