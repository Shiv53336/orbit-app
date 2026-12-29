/**
 * Where each part of a client trip stands, in the few words of a row on the Manage tab: two or three words, and a
 * short label for what is left ("6 missing") or that it is done. No label means there is nothing to say yet.
 *
 * Pure: no storage and no browser APIs.
 */
import { guests, payState, stayState } from "./agency";
import { andList, leadsOf, type CrewLeader } from "./crew";
import { minutesOf, sortStops } from "./dates";
import { forEveryone, ticketSets, type TicketSet } from "./groups/ticketSets";
import type { LiveStop } from "./liveStop";
import { currentMeetingPoint, fmtWait } from "./location/meetingPoint";
import { greetName } from "./names";
import { paidAndFree, payTotals } from "./pay/view";
import { idsMissing } from "./people";
import type { Day, MeetingPoint, Stay, Trip, TripContact, TripDoc } from "./types";

export interface Stand {
  text: string;
  pill?: string;
  /** warn: something is left. bad: it is late. good: nothing left. info: a first step to take. */
  tone?: "warn" | "bad" | "good" | "info";
}

type People = Pick<Trip, "members" | "agency" | "ownerId">;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** `fmt` writes an amount in the trip's currency; `today` is YYYY-MM-DD. */
export function payStand(trip: People & Pick<Trip, "pay">, today: string, fmt: (minor: number) => string): Stand {
  if (!trip.pay) return { text: "No price set" };
  const s = payState(trip, today);
  const { paid, free } = paidAndFree(s);
  const payers = paid.length + s.pending.length + s.overdue.length;
  // Every price is 0: nobody paid, and nobody has to
  if (!payers && free.length) return { text: "Nothing to pay" };
  if (!payers) return { text: trip.pay.price ? `${fmt(trip.pay.price)} each` : "No price set" };
  const late = s.overdue.reduce((n, r) => n + r.late, 0);
  const text = `${paid.length} of ${payers} paid`;
  if (late > 0) return { text: `${text}, ${fmt(late)} late`, pill: `${fmt(s.due)} due`, tone: "bad" };
  if (s.due > 0) return { text, pill: `${fmt(s.due)} due`, tone: "warn" };
  const { over } = payTotals(s);
  return over > 0 ? { text, pill: `${fmt(over)} to give back`, tone: "warn" } : { text, pill: "All paid", tone: "good" };
}

export function idStand(trip: People & Pick<Trip, "people">): Stand {
  const all = guests(trip).length;
  const missing = idsMissing(trip).length;
  if (!all) return { text: "Asked when people join" };
  return { text: `${all - missing} of ${all} in`, ...(missing ? { pill: `${missing} missing`, tone: "warn" as const } : { pill: "All in", tone: "good" as const }) };
}

/** The hotel that has the most people still without a room speaks for all of them. */
export function roomStand(trip: People & Pick<Trip, "stays">): Stand {
  const stays = trip.stays ?? [];
  if (!stays.length) return { text: "No hotel yet" };
  const worst = stays.map((s) => stayState(trip, s)).sort((a, b) => b.unplaced.length - a.unplaced.length)[0];
  const rooms = stays.reduce((n, s) => n + s.rooms.length, 0);
  if (!worst.total) return { text: rooms ? `${many(rooms, "room")} ready${stays.length > 1 ? ` in ${stays.length} hotels` : ""}` : "No rooms yet" };
  if (!worst.placed) return { text: "Nobody placed yet", pill: "To start", tone: "info" };
  return { text: `${worst.placed} of ${worst.total} placed`, ...(worst.unplaced.length ? { pill: `${worst.unplaced.length} left`, tone: "warn" as const } : { pill: "Done", tone: "good" as const }) };
}

/**
 * `soon`: the trip starts within days, so tickets nobody has yet are something to do. It counts what the Tickets page
 * counts (lib/groups/ticketSets.ts), a booking number without a file too. A ticket that some have and others do not is
 * said by name, whatever else the whole group shares.
 */
export function ticketStand(trip: People, docs: TripDoc[], soon: boolean): Stand {
  const all = guests(trip);
  const sets = ticketSets(
    // A hotel's voucher is on that page too, but it is no ticket somebody could miss
    docs.filter((d) => d.visibility !== "private" && (d.forMemberId || d.category === "Tickets & Darshan")),
    trip,
    "",
  ).filter((s) => !s.gone);
  if (!sets.length) return { text: "Nothing shared yet", ...(soon && all.length ? { pill: "To share", tone: "info" as const } : {}) };
  const has = (s: TicketSet) => all.filter((m) => s.for.includes(m.id)).length;
  // The one most of the group still waits for
  const short = sets.filter((s) => s.who === "each" && has(s) < all.length).sort((a, b) => has(a) - has(b))[0];
  if (short) return { text: `${short.title}: ${has(short)} of ${all.length} have one`, pill: `${all.length - has(short)} without`, tone: "warn" };
  if (sets.some((s) => forEveryone(s, trip))) return { text: "Everyone has theirs", pill: "Shared", tone: "good" };
  const without = all.filter((m) => !sets.some((s) => s.for.includes(m.id))).length;
  return without ? { text: `${many(without, "person", "people")} without one`, pill: `${without} missing`, tone: "warn" } : { text: "Everyone has theirs", pill: "Shared", tone: "good" };
}

/** Who still has no bed at one hotel: what the row for tonight says, whatever is left to do at the next one. */
export function nightStand(trip: People, stay: Stay | null): Pick<Stand, "pill" | "tone"> {
  if (!stay?.rooms.length) return {};
  const left = stayState(trip, stay).unplaced.length;
  return left ? { pill: `${left} left`, tone: "warn" } : {};
}

/** The trip is over: what was arranged, with nothing left to do. */
export const afterwards = (stand: Stand): Stand => ({ text: stand.text });

export function leadStand(trip: Parameters<typeof leadsOf>[0], crew?: CrewLeader[]): Stand & { title: string } {
  const leads = leadsOf(trip, crew);
  const title = leads.length > 1 ? "Tour leaders" : "Tour leader";
  if (!leads.length) return { title, text: "Nobody yet", pill: "To choose", tone: "info" };
  const waiting = leads.filter((l) => l.state === "waiting").length;
  const names = andList(leads.map((l) => greetName(l.name)));
  const confirm = leads.length - waiting - leads.filter((l) => l.state === "leads").length;
  return {
    title,
    text: waiting === leads.length ? `Waiting for ${names} to join` : names,
    ...(confirm ? { pill: "To confirm", tone: "info" as const } : waiting ? { pill: waiting === leads.length ? "Invited" : `${waiting} invited`, tone: "warn" as const } : {}),
  };
}

/** Where the group sleeps on a day, and how many rooms it has there. null when the plan and the rooming list name no hotel. */
export function tonight(trip: Pick<Trip, "stays">, day: Pick<Day, "stay"> | undefined): { hotel: string; rooms: number; stay: Stay | null } | null {
  const named = day?.stay?.trim() ?? "";
  const stays = trip.stays ?? [];
  const low = (s: string) => s.trim().toLowerCase();
  // "Taj View Palace" is that hotel, and only without one the "Taj": the name that says the most of the other wins
  const near = stays.filter((s) => low(s.hotel) && named && (low(named).includes(low(s.hotel)) || low(s.hotel).includes(low(named))));
  const off = (s: Stay) => Math.abs(low(s.hotel).length - low(named).length);
  const stay = near.sort((a, b) => off(a) - off(b))[0] ?? null;
  if (!named) return null;
  return { hotel: named, rooms: stay?.rooms.filter((r) => r.members.length).length ?? 0, stay };
}

/** "30 min", "1 hour", "1 h 30 min" */
export const lateWords = (minutes: number): string => (minutes === 60 ? "1 hour" : fmtWait(minutes));

/**
 * The meeting point that belongs to where the group is now: it leaves before the stop after this one begins. One for
 * this evening says nothing about the morning's bus. `live`: lib/liveStop.ts.
 */
export function meetingFor(trip: Parameters<typeof currentMeetingPoint>[0] & Pick<Trip, "days">, live: Pick<LiveStop, "stop" | "here"> | null, now: Date): MeetingPoint | null {
  const point = live ? currentMeetingPoint(trip, now) : null;
  if (!point?.leavesAt || !live?.stop) return point;
  const stops = sortStops(trip.days[point.day - 1]?.stops ?? []).filter((s) => s.time && !s.done);
  const next = live.here ? stops[stops.findIndex((s) => s.id === live.stop!.id) + 1] : live.stop;
  return next?.time && minutesOf(next.time) < minutesOf(point.leavesAt) ? null : point;
}

const DRIVES = /\b(driver|bus|coach|cab|taxi|jeep|car|chauffeur|mini ?van)\b/i;
/** "Van" is a car at the end of a name or before what it does ("Van 2", "Van hire"), and a family name in "Van der Berg" and "Van Gogh" */
const VAN = /\bvan(?=\s*$|\s*[,.:;()/&#\d-]|\s+(?:and|for|to|from|with|no|number|hire|rental|service|owner|transfer|leaves|pick|drop)\b)/i;

/** Whether these words are about a bus, a cab or a van: a museum, a hotel or a street that only sounds like one is not. */
export const isRide = (words: string): boolean => DRIVES.test(words) || VAN.test(words);
/** A ride as a stop of the plan: "Transfer to the hotel", "Drive to Agra", never "Marine Drive" */
export const isRideStop = (place: string): boolean => (isRide(place) && !/\b(?:museum|gallery|car park)\b/i.test(place)) || /\btransfer\b|\bdrive (?:to|from|back|on)\b/i.test(place);
/** A place to ring, not a person who drives, unless the driver is named */
const DESK = /\b(?:hotel|resort|hostel|desk|reception|hospital|clinic|police|restaurant|guide)\b/i;

/** The driver among the trip's contacts: who the leader rings most on the day. */
export function driverOf(contacts: TripContact[] | undefined): TripContact | null {
  const drives = (c: TripContact) => /\b(?:driver|chauffeur)\b/i.test(`${c.name} ${c.note}`) || (!DESK.test(c.name) && (isRide(c.name) || isRide(c.note)));
  return (contacts ?? []).find((c) => !!c.phone && drives(c)) ?? null;
}

/**
 * The first line of a stop's note, for a place with room for one line. Once the day has been moved ("Running late"),
 * a time written in the note is an old one ("Meet in the lobby at 9:45"): better nothing than the wrong time.
 */
export function noteLine(trip: Pick<Trip, "lastShift">, day: number, note: string): string {
  const line = note.split("\n")[0].trim();
  return trip.lastShift?.day === day && /\d{1,2}[:.]\d{2}|\d\s?[ap]\.?m\b/i.test(line) ? "" : line;
}
