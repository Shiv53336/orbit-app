import { tripPhase, todayIndex } from "./dates";
import { minutesTo, spanOfDays, whenShort, type StopAt } from "./soon";
import type { Trip, TripDoc } from "./types";

/**
 * The Vault's papers in the order a traveller needs them. A paper knows the stop it is for, and the stop
 * knows its day and time: that says which ticket comes next, and which ones have been used.
 */
type TripDays = Pick<Trip, "startDate" | "days">;
type Stops = Map<string, StopAt>;
type Paper = Pick<TripDoc, "category" | "stopId" | "day">;

export const stopOf = (doc: Pick<TripDoc, "stopId">, stops: Stops): StopAt | undefined => (doc.stopId ? stops.get(doc.stopId) : undefined);

/** What kind of paper it is, in a word or two, and what its button says: "Show ticket". */
export function paperKind(doc: Pick<TripDoc, "category">): { name: string; show: string } {
  switch (doc.category) {
    case "Tickets & Darshan":
      return { name: "Ticket", show: "Show ticket" };
    case "Hotels & Stays":
      return { name: "Hotel booking", show: "Show booking" };
    case "Car & Road":
      return { name: "Car paper", show: "Show paper" };
    case "Itinerary & Plans":
      return { name: "Plan", show: "Show plan" };
    case "Personal IDs":
      return { name: "ID card", show: "Show ID" };
    default:
      return { name: "Paper", show: "Show paper" };
  }
}

/** The days a hotel booking covers: from its stop's day to the morning after the last night at that hotel. */
export function stayDays(trip: TripDays, doc: Paper, at: StopAt | undefined): { from: number; to: number } | null {
  if (doc.category !== "Hotels & Stays" || !at) return null;
  const name = trip.days[at.day - 1]?.stay?.trim();
  if (!name) return null;
  let last = at.day;
  while (trip.days[last]?.stay?.trim() === name) last++;
  return { from: at.day, to: Math.min(last + 1, trip.days.length) };
}

/** A ticket still counts as the next one for this long after its time: the group can be late. */
const LATE_MIN = 60;

/** Its stop is ticked off, or its time is well past. A hotel booking is used once the stay is over. */
export function isUsed(trip: TripDays, doc: Paper, at: StopAt | undefined, now: Date): boolean {
  if (doc.category === "Personal IDs") return false;
  const stay = stayDays(trip, doc, at);
  if (stay) return todayIndex(trip, now) > stay.to;
  if (at) return !!at.stop.done || minutesTo(trip, at, now) < -LATE_MIN;
  // Papers from the first version of the app have a day and no stop
  return doc.category === "Tickets & Darshan" && !!doc.day && todayIndex(trip, now) > doc.day;
}

export interface NextPaper<D> {
  doc: D;
  at: StopAt;
  /** Minutes until it is needed; below zero when it is needed now */
  inMin: number;
  /** A hotel the group is staying at now, and no ticket is ahead */
  staying: boolean;
}

/** The paper needed next: the first one whose stop is still ahead, else the hotel of tonight. */
export function nextPaper<D extends TripDoc>(trip: TripDays, docs: D[], stops: Stops, now: Date): NextPaper<D> | null {
  if (tripPhase(trip, now).phase === "done") return null;
  const linked = docs.flatMap((doc) => {
    const at = stopOf(doc, stops);
    return at ? [{ doc, at, inMin: minutesTo(trip, at, now) }] : [];
  });
  const ahead = linked.filter((x) => !x.at.stop.done && x.inMin >= -LATE_MIN).sort((a, b) => a.inMin - b.inMin || a.doc.createdAt - b.doc.createdAt)[0];
  if (ahead) return { ...ahead, staying: false };
  const today = todayIndex(trip, now);
  const hotel = linked.find((x) => {
    const s = stayDays(trip, x.doc, x.at);
    return !!s && today >= s.from && today <= s.to;
  });
  return hotel ? { ...hotel, staying: true } : null;
}

/** In the wallet: what is ahead by its time, then hotels, then papers with no date, and used ones last. */
export function walletOrder<D extends TripDoc>(trip: TripDays, docs: D[], stops: Stops, now: Date): D[] {
  const key = (d: D) => {
    const at = stopOf(d, stops);
    const rank = isUsed(trip, d, at, now) ? 9 : d.category === "Hotels & Stays" ? 2 : at ? 1 : 3;
    return { rank, min: at ? minutesTo(trip, at, now) : 0 };
  };
  const keys = new Map(docs.map((d) => [d, key(d)]));
  return [...docs].sort((a, b) => {
    const x = keys.get(a)!, y = keys.get(b)!;
    return x.rank - y.rank || x.min - y.min || b.createdAt - a.createdAt;
  });
}

/** When a paper is for: "Wed 30, 11:15 AM", "27 to 30 December" for a stay, or "" when it isn't linked to the plan. */
export function paperWhen(trip: TripDays, doc: Paper, at: StopAt | undefined, now: Date): string {
  const stay = stayDays(trip, doc, at);
  if (stay) return spanOfDays(trip, stay.from, stay.to);
  if (at) return whenShort(trip, at, now);
  return doc.day && doc.day <= trip.days.length ? spanOfDays(trip, doc.day, doc.day) : "";
}

/** What a paper's number is called: train and flight tickets have a PNR (10 digits, or 6 letters and digits in one piece). */
export function codeName(doc: Pick<TripDoc, "category" | "code">): "PNR" | "number" {
  const c = doc.code.trim();
  return doc.category === "Tickets & Darshan" && (/^\d{10}$/.test(c.replace(/[\s-]+/g, "")) || (/^[A-Z0-9]{6}$/i.test(c) && /[A-Z]/i.test(c))) ? "PNR" : "number";
}

/** A private number with all but its end covered, for a screen other people may see. */
export function maskCode(code: string): string {
  const clean = code.replace(/\s+/g, "");
  if (clean.length <= 8) return clean.replace(/.(?=.{2})/g, "•");
  return `•••• •••• ${clean.slice(-4)}`;
}
