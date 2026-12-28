import { minutesOf, tripPhase, todayIndex } from "./dates";
import { minutesTo, spanOfDays, whenShort, type StopAt } from "./soon";
import { tripMinutes } from "./tripClock";
import type { Stop, Trip, TripDoc } from "./types";

/**
 * The Vault's papers in the order a traveller needs them. A paper knows the stop it is for, and the stop
 * knows its day and time: that says which ticket comes next, and which ones have been used.
 */
type TripDays = Pick<Trip, "startDate" | "days">;
type Stops = Map<string, StopAt>;
type Paper = Pick<TripDoc, "category" | "stopId" | "day"> & Partial<Pick<TripDoc, "title" | "details">>;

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

/**
 * The day the group leaves a hotel. With no hotel named on its day the plan does not say, so the booking is kept
 * until the plan has the group sleeping at a hotel it does name, or the trip ends.
 */
function leavingDay(trip: TripDays, doc: Paper, at: StopAt): number {
  const stay = stayDays(trip, doc, at);
  if (stay) return stay.to;
  const next = trip.days.findIndex((d, i) => i >= at.day && !!d.stay?.trim());
  return next < 0 ? trip.days.length : next + 1;
}

/** A ticket still counts as the next one for this long after its time: the group can be late. */
const LATE_MIN = 60;

/** Words of a ticket for a train, a flight, a bus or a boat, in its own name or its stop's, and in its details ("Coach C4, seats 21 to 24") */
const RIDE = /\b(?:trains?|rail|railways?|metro|tram|vande bharat|shatabdi|rajdhani|flights?|fly|flying|plane|air(?:port|lines?|ways)|boarding|bus|buses|coach|ferry|ferries|boats?|ship|cruise|terminal|jetty)\b/i;
const RIDE_SEAT = /\b(?:coach [a-z]{0,2}\d|berth|platform \d|boarding pass)/i;

/** A ticket that is shown again on the way, long after the time it leaves at. */
export function isRide(doc: Paper, stop: Stop): boolean {
  return doc.category === "Tickets & Darshan" && (!!stop.leg || RIDE.test([doc.title, stop.place, stop.placeEn].filter(Boolean).join("\n")) || RIDE_SEAT.test(doc.details ?? ""));
}

const DAY_MIN = 24 * 60;
/** Minutes from the start of the trip's first day. A stop with no time counts as the end of its day, as in minutesTo(). */
const minuteOf = (stop: Stop, day: number) => (day - 1) * DAY_MIN + (stop.time ? minutesOf(stop.time) : DAY_MIN - 1);

/** When the stop after this one on the plan starts, or null after the last. */
function nextStopMinute(trip: TripDays, at: StopAt): number | null {
  const i = trip.days[at.day - 1]?.stops.findIndex((s) => s.id === at.stop.id) ?? -1;
  const rest = trip.days.slice(at.day - 1).flatMap((d, n) => (n ? d.stops : i < 0 ? [] : d.stops.slice(i + 1)).map((s) => minuteOf(s, at.day + n)));
  return rest[0] ?? null;
}

/** The last minute a ticket is good for: an hour after its time. On a train or a flight, until the next stop or the end of that day, whichever is later. */
function lastMinute(trip: TripDays, doc: Paper, at: StopAt): number {
  const late = minuteOf(at.stop, at.day) + LATE_MIN;
  return isRide(doc, at.stop) ? Math.max(late, at.day * DAY_MIN - 1, nextStopMinute(trip, at) ?? 0) : late;
}

const minuteNow = (trip: TripDays, now: Date) => (todayIndex(trip, now) - 1) * DAY_MIN + tripMinutes(trip, now);

/**
 * Only a ticket is used up: its stop is ticked off, or its time is well past. A hotel booking is over once the group
 * has left the hotel. Car papers, insurance, plans and IDs are needed for as long as the group has them.
 */
export function isUsed(trip: TripDays, doc: Paper, at: StopAt | undefined, now: Date): boolean {
  if (doc.category === "Hotels & Stays") return !!at && todayIndex(trip, now) > leavingDay(trip, doc, at);
  if (doc.category !== "Tickets & Darshan") return false;
  if (at) return !!at.stop.done || minuteNow(trip, now) > lastMinute(trip, doc, at);
  // Tickets from the first version of the app have a day and no stop
  return !!doc.day && todayIndex(trip, now) > doc.day;
}

export interface NextPaper<D> {
  doc: D;
  at: StopAt;
  /** Minutes until it is needed; below zero when it is needed now */
  inMin: number;
  /** A hotel the group is staying at now, and no ticket is ahead */
  staying: boolean;
}

/** Within this many minutes a paper is up for the gate: nothing else is shown before it */
export const SOON_MIN = 60;

/**
 * The paper needed next: the first one whose stop is still ahead, else the hotel of tonight. On a train or a boat its
 * ticket stays up until the next stop, unless another paper is needed within the hour.
 */
export function nextPaper<D extends TripDoc>(trip: TripDays, docs: D[], stops: Stops, now: Date): NextPaper<D> | null {
  if (tripPhase(trip, now).phase === "done") return null;
  const linked = docs.flatMap((doc) => {
    const at = stopOf(doc, stops);
    return at ? [{ doc, at, inMin: minutesTo(trip, at, now) }] : [];
  });
  const ahead = linked.filter((x) => !x.at.stop.done && x.inMin >= -LATE_MIN).sort((a, b) => a.inMin - b.inMin || a.doc.createdAt - b.doc.createdAt)[0];
  if (ahead && ahead.inMin <= SOON_MIN) return { ...ahead, staying: false };
  const minute = minuteNow(trip, now);
  const riding = linked
    .filter((x) => !x.at.stop.done && x.inMin < -LATE_MIN && isRide(x.doc, x.at.stop) && minute < (nextStopMinute(trip, x.at) ?? x.at.day * DAY_MIN))
    .sort((a, b) => b.inMin - a.inMin || a.doc.createdAt - b.doc.createdAt)[0];
  if (riding) return { ...riding, staying: false };
  if (ahead) return { ...ahead, staying: false };
  const today = todayIndex(trip, now);
  // On the day the group moves, the hotel it moves to
  const hotel = linked.filter((x) => x.doc.category === "Hotels & Stays" && today >= x.at.day && today <= leavingDay(trip, x.doc, x.at)).sort((a, b) => b.at.day - a.at.day)[0];
  return hotel ? { ...hotel, staying: true } : null;
}

/** In the wallet: what is ahead by its time, then hotels, then papers with no date, and used ones last. */
export function walletOrder<D extends TripDoc>(trip: TripDays, docs: D[], stops: Stops, now: Date): D[] {
  const key = (d: D) => {
    const at = stopOf(d, stops);
    const min = at ? minutesTo(trip, at, now) : 0;
    // Car papers for a stop that has passed are kept with those that have no date
    const dated = !!at && (d.category === "Tickets & Darshan" || min >= -LATE_MIN);
    const rank = isUsed(trip, d, at, now) ? 9 : d.category === "Hotels & Stays" ? 2 : dated ? 1 : 3;
    return { rank, min: rank === 3 ? 0 : min };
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

/** The people who run a trip: they can open every ticket meant for one traveller (firebase/firestore.rules, tickets), so the app says so. */
export function whoRuns(trip: Pick<Trip, "agency">): string {
  if (!trip.agency) return "the organiser";
  return trip.agency.leaders?.length ? "the agency and its tour leaders" : "the agency";
}

/** Who sees a ticket meant for one traveller: "Asha, the agency and its tour leaders". */
export function seenBy(trip: Pick<Trip, "agency">, who: string): string {
  return `${who}${trip.agency?.leaders?.length ? "," : " and"} ${whoRuns(trip)}`;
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
