/**
 * What an agency keeps about each traveller: how to reach them, food, an emergency contact, and whether
 * their photo ID has come in. The ID itself is never stored, only that it was received.
 * Private to the agency and its tour leaders (lib/agencyPrivate.ts).
 */
import { guests, payState, rollCallState } from "./agency";
import { tripPhase, toISODate } from "./dates";
import type { Member, TravellerRecord, Trip } from "./types";

export interface PastedPerson {
  name: string;
  phone: string;
}

/** A phone number inside pasted text: 10 to 13 digits, with spaces, dashes or a + allowed. */
const PHONE = /\+?\d(?:[\s-]?\d){9,12}/;

/**
 * People pasted from a sheet or a message, one per line: "2) Vikram Nair, +91 98220 11111". The phone number is
 * kept with its name; list numbers are dropped. A line with several names ("Asha, Ravi") gives several people.
 * Names already on the trip are skipped, whatever their capitals.
 */
export function parsePeople(text: string, existing: string[] = []): PastedPerson[] {
  const seen = new Set(existing.map((n) => n.trim().toLowerCase()));
  const out: PastedPerson[] = [];
  for (const line of text.split(/\n+/)) {
    let waiting = "";
    let last: PastedPerson | null = null;
    for (const raw of line.replace(/^\s*\d{1,3}\s*[.)-]\s*/, "").split(/[,;\t|]+/)) {
      const phone = tidyPhone(PHONE.exec(raw)?.[0] ?? "");
      const name = raw.replace(PHONE, "").replace(/[+\d][\d\s-]{6,}/g, "").replace(/^[\s:–-]+|[\s:–-]+$/g, "").replace(/\s+/g, " ").slice(0, 40);
      if (name.length < 2 || !/\p{L}/u.test(name)) {
        if (phone && last && !last.phone) last.phone = phone;
        else if (phone && !last) waiting = phone;
        continue;
      }
      last = { name, phone: phone || waiting };
      waiting = "";
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(last);
    }
  }
  return out;
}

/** "+91 98220-11111" → "+919822011111" */
export function tidyPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits ? (phone.trim().startsWith("+") ? "+" : "") + digits : "";
}

/** A WhatsApp chat with this number, or null when it can't be one. Ten digits on their own are an Indian mobile. */
export function whatsappUrl(phone: string, text = ""): string | null {
  const d = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (d.length < 10) return null;
  return `https://wa.me/${d.length === 10 ? `91${d}` : d}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export const EMPTY_RECORD: TravellerRecord = { phone: "", food: "", emergency: "", idReceived: false };

export function recordOf(trip: Pick<Trip, "people">, memberId: string): TravellerRecord {
  return { ...EMPTY_RECORD, ...(trip.people?.[memberId] ?? {}) };
}

/** Clients whose photo ID hasn't come in. */
export function idsMissing(trip: Pick<Trip, "members" | "agency" | "ownerId" | "people">): Member[] {
  return guests(trip).filter((m) => !recordOf(trip, m.id).idReceived);
}

/** How long a roll call counts as "now" */
export const ROLL_FRESH_MS = 2 * 60 * 60_000;
/** IDs are asked for once a trip is this close */
const ID_DAYS = 30;

export interface DoToday {
  key: string;
  kind: "roll" | "pay" | "ids" | "join";
  trip: Trip;
  title: string;
  text: string;
  action: string;
  urgent: boolean;
}

/** What needs doing today across all of the agency's trips, most pressing first. */
export function doToday(trips: Trip[], now: Date, fmt: (minor: number, trip: Trip) => string): DoToday[] {
  const out: DoToday[] = [];
  const people = (n: number) => `${n} traveller${n === 1 ? "" : "s"}`;
  for (const trip of trips) {
    const p = tripPhase(trip, now);
    if (p.phase === "live" && trip.rollCall && now.getTime() - trip.rollCall.at < ROLL_FRESH_MS) {
      const { missing } = rollCallState(trip);
      if (missing.length) out.push({ key: `${trip.id}:roll`, kind: "roll", trip, title: `${missing.length} not here yet`, text: `${trip.name}, ${trip.rollCall.label}`, action: "Open", urgent: true });
    }
    const pay = payState(trip, toISODate(now));
    if (pay.overdue.length) out.push({ key: `${trip.id}:pay`, kind: "pay", trip, title: `${fmt(pay.overdue.reduce((n, r) => n + r.owes, 0), trip)} overdue`, text: `${trip.name}, ${people(pay.overdue.length)}`, action: "Remind", urgent: false });
    if (p.phase === "upcoming" && p.inDays <= ID_DAYS) {
      const soon = p.inDays === 1 ? "leaves tomorrow" : `leaves in ${p.inDays} days`;
      const ids = idsMissing(trip);
      if (ids.length) out.push({ key: `${trip.id}:ids`, kind: "ids", trip, title: `${ids.length} ID${ids.length === 1 ? "" : "s"} missing`, text: `${trip.name} ${soon}`, action: "Ask", urgent: false });
      const out2 = guests(trip).filter((m) => !m.userId).length;
      if (out2 && p.inDays <= 7) out.push({ key: `${trip.id}:join`, kind: "join", trip, title: `${out2} haven't joined`, text: `${trip.name} ${soon}`, action: "Invite", urgent: false });
    }
  }
  const order = { roll: 0, pay: 1, ids: 2, join: 3 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}
