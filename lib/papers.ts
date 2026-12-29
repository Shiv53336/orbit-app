import { fmtTime, minutesOf, tripPhase, todayIndex } from "./dates";
import { timeIsGuessed } from "./geo";
import { isSkipped } from "./skipped";
import { dayShort, knownTime, minutesTo, spanOfDays, whenShort, type StopAt } from "./soon";
import { tripMinutes } from "./tripClock";
import type { Stop, Trip, TripDoc, VaultCategory } from "./types";

/**
 * The Vault's papers in the order a traveller needs them. A paper knows the stop it is for, and the stop
 * knows its day and time: that says which ticket comes next, and which ones have been used.
 */
type TripDays = Pick<Trip, "startDate" | "days">;
type Stops = Map<string, StopAt>;
type Paper = Pick<TripDoc, "category" | "stopId" | "day"> & Partial<Pick<TripDoc, "title" | "details" | "facts">>;

/**
 * The stop a paper is for and its day. The time printed on the ticket itself beats the plan's. A ticket for a day, with
 * no stop, gets a stop with no name: it still comes up on its day.
 */
export function stopOf(doc: Pick<TripDoc, "stopId"> & Partial<Pick<TripDoc, "day" | "category" | "facts">>, stops: Stops): StopAt | undefined {
  const time = doc.category === "Tickets & Darshan" ? doc.facts?.time : undefined;
  const at = doc.stopId ? stops.get(doc.stopId) : undefined;
  if (at) return time ? { day: at.day, stop: { ...at.stop, time, said: undefined, chips: at.stop.chips?.filter((c) => !timeIsGuessed({ chips: [c] })) } } : at;
  return doc.day && doc.category === "Tickets & Darshan" ? { day: doc.day, stop: { id: "", time: time ?? "", place: "", note: "" } } : undefined;
}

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

/** What to call the paper a booking still needs: only what lets you in is a ticket. */
export function paperNoun(category: VaultCategory): "ticket" | "confirmation" | "paper" {
  return category === "Tickets & Darshan" ? "ticket" : category === "Hotels & Stays" ? "confirmation" : "paper";
}

/** The days a hotel booking covers: from its stop's day to the morning after the last night at that hotel. */
export function stayDays(trip: TripDays, doc: Paper, at: StopAt | undefined): { from: number; to: number } | null {
  if (doc.category !== "Hotels & Stays" || !at) return null;
  const name = trip.days[at.day - 1]?.stay?.trim();
  if (!name) return null;
  let last = at.day;
  while (trip.days[last]?.stay?.trim() === name) last++;
  // The last night of the trip too is slept: the group leaves the morning after it
  return { from: at.day, to: last + 1 };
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

/** A paper is up for this long after its time at least: the group can be late */
const LATE_MIN = 60;

/** Words of a ticket for a train, a flight, a bus or a boat, in its own name or its stop's, and in its details ("Coach C4, seats 21 to 24") */
const RIDE = /\b(?:trains?|rail|railways?|metro|tram|vande bharat|shatabdi|rajdhani|flights?|fly|flying|plane|air(?:port|lines?|ways)|boarding|bus|buses|coach|ferry|ferries|boats?|ship|cruise|terminal|jetty)\b/i;
const RIDE_SEAT = /\b(?:coach [a-z]{0,2}\d|berth|platform \d|boarding pass)/i;

/** A ticket that is shown again on the way, long after the time it leaves at. */
export function isRide(doc: Pick<Paper, "category" | "title" | "details" | "facts">, stop: Stop | undefined): boolean {
  return doc.category === "Tickets & Darshan" && (!!stop?.leg || !!doc.facts?.coach || RIDE.test([doc.title, stop?.place, stop?.placeEn].filter(Boolean).join("\n")) || RIDE_SEAT.test(doc.details ?? ""));
}

const DAY_MIN = 24 * 60;
/** Minutes from the start of the trip's first day. A stop with no known time counts as the end of its day, as in minutesTo(). */
const minuteOf = (stop: Stop, day: number) => {
  const time = knownTime(stop);
  return (day - 1) * DAY_MIN + (time ? minutesOf(time) : DAY_MIN - 1);
};
/** The same with the import's guess where there is no real time: good enough to put papers in the plan's order, never to show */
const planned = (at: StopAt) => (at.day - 1) * DAY_MIN + (at.stop.time ? minutesOf(at.stop.time) : DAY_MIN - 1);

/** What the plan has after this stop */
function stopsAfter(trip: TripDays, at: StopAt): StopAt[] {
  const i = trip.days[at.day - 1]?.stops.findIndex((s) => s.id === at.stop.id) ?? -1;
  return trip.days.slice(at.day - 1).flatMap((d, n) => (n ? d.stops : i < 0 ? [] : d.stops.slice(i + 1)).map((stop) => ({ stop, day: at.day + n })));
}

/** When the stop after this one on the plan starts, or null after the last. */
function nextStopMinute(trip: TripDays, at: StopAt): number | null {
  const next = stopsAfter(trip, at)[0];
  return next ? minuteOf(next.stop, next.day) : null;
}

/** The last minute a ticket can still be for: the end of its day. On a night train, until the next stop. */
function lastMinute(trip: TripDays, doc: Paper, at: StopAt): number {
  const day = Math.max(minuteOf(at.stop, at.day) + LATE_MIN, at.day * DAY_MIN - 1);
  return isRide(doc, at.stop) ? Math.max(day, nextStopMinute(trip, at) ?? 0) : day;
}

/** An hour after the day's next stop with a known time has started, or null when the day has none */
function nextToday(trip: TripDays, at: StopAt): number | null {
  const next = stopsAfter(trip, at).find((x) => x.day === at.day && knownTime(x.stop));
  return next ? minuteOf(next.stop, next.day) + LATE_MIN : null;
}

/**
 * How long after its time a ticket stays on top: on a train until the next stop, at a place until it closes. When the
 * plan doesn't say, until an hour after the day's next stop has started: a group that runs late is still at the gate.
 */
function onTopUntil(trip: TripDays, doc: Paper, at: StopAt): number {
  const start = minuteOf(at.stop, at.day);
  const endOfDay = at.day * DAY_MIN - 1;
  if (isRide(doc, at.stop)) return Math.max(start + LATE_MIN, nextStopMinute(trip, at) ?? endOfDay);
  const next = nextToday(trip, at);
  const closes = at.stop.closesAt ? (at.day - 1) * DAY_MIN + minutesOf(at.stop.closesAt) : 0;
  // A place that closes after midnight ("1:00") closes tomorrow
  return Math.max(start + LATE_MIN, closes ? (closes < start ? closes + DAY_MIN : closes) : (next ?? endOfDay));
}

const minuteNow = (trip: TripDays, now: Date) => (todayIndex(trip, now) - 1) * DAY_MIN + tripMinutes(trip, now);

/**
 * "used" once its stop is ticked off: only the group knows that. "past" once its day is over, or the group has left the
 * hotel: nobody said it was used, so it is never called that, nor is the ticket of a stop the group skipped. Car papers, insurance, plans and IDs are needed for as
 * long as the group has them.
 */
export function paperState(trip: TripDays, doc: Paper, at: StopAt | undefined, now: Date): "used" | "past" | null {
  if (doc.category === "Hotels & Stays") return at && todayIndex(trip, now) > leavingDay(trip, doc, at) ? "past" : null;
  if (doc.category !== "Tickets & Darshan" || !at) return null;
  if (at.stop.done && !isSkipped(at.stop)) return "used";
  return minuteNow(trip, now) > lastMinute(trip, doc, at) ? "past" : null;
}

export interface NextPaper<D> {
  doc: D;
  at: StopAt;
  /** Minutes until it is needed; below zero when it is needed now. With no known time: until the end of its day */
  inMin: number;
  /** A hotel the group is staying at now, and no ticket is ahead */
  staying: boolean;
  /** It is for right now: within the hour, just past its time, or on the way with it */
  soon: boolean;
}

/** Within this many minutes a paper is up for the gate: nothing else is shown before it */
export const SOON_MIN = 60;

/**
 * The paper needed next: the first one whose stop is still ahead, else the hotel of tonight. A ticket for where the
 * group is now stays up (onTopUntil), unless another paper is needed within the hour or a later stop is ticked off.
 */
export function nextPaper<D extends TripDoc>(trip: TripDays, docs: D[], stops: Stops, now: Date): NextPaper<D> | null {
  if (tripPhase(trip, now).phase === "done") return null;
  const minute = minuteNow(trip, now);
  const linked = docs.flatMap((doc) => {
    const at = stopOf(doc, stops);
    return at ? [{ doc, at, inMin: minutesTo(trip, at, now), timed: !!knownTime(at.stop) }] : [];
  });
  const open = linked.filter((x) => !x.at.stop.done);
  type Found = (typeof open)[number];
  const first = (a: Found, b: Found) => planned(a.at) - planned(b.at) || a.doc.createdAt - b.doc.createdAt;
  const near = open.filter((x) => x.timed && x.inMin >= -LATE_MIN && x.inMin <= SOON_MIN).sort(first)[0];
  if (near) return { ...near, staying: false, soon: true };
  const passed = (x: Found) => stopsAfter(trip, x.at).some((s) => s.stop.done && !isSkipped(s.stop));
  const here = open.filter((x) => x.timed && x.inMin < -LATE_MIN && x.doc.category === "Tickets & Darshan" && minute < onTopUntil(trip, x.doc, x.at) && !passed(x)).sort((a, b) => first(b, a))[0];
  if (here) return { ...here, staying: false, soon: isRide(here.doc, here.at.stop) };
  // With no known time it is up on its whole day, until the group is plainly past it
  const stillToCome = (x: Found) => x.inMin >= 0 && !passed(x) && minute < (nextToday(trip, x.at) ?? Infinity);
  const ahead = open.filter((x) => (x.timed ? x.inMin >= -LATE_MIN : stillToCome(x))).sort(first)[0];
  if (ahead) return { ...ahead, staying: false, soon: false };
  const today = todayIndex(trip, now);
  // On the day the group moves, the hotel it moves to
  const hotel = linked.filter((x) => x.doc.category === "Hotels & Stays" && today >= x.at.day && today <= leavingDay(trip, x.doc, x.at)).sort((a, b) => b.at.day - a.at.day)[0];
  return hotel ? { ...hotel, staying: true, soon: false } : null;
}

/** In the wallet: what is ahead by its time, then hotels, then papers with no date, and used or past ones last. */
export function walletOrder<D extends TripDoc>(trip: TripDays, docs: D[], stops: Stops, now: Date): D[] {
  const minute = minuteNow(trip, now);
  const key = (d: D) => {
    const at = stopOf(d, stops);
    const min = at ? planned(at) - minute : 0;
    // Car papers for a stop that has passed are kept with those that have no date
    const dated = !!at && (d.category === "Tickets & Darshan" || min >= -LATE_MIN);
    const rank = paperState(trip, d, at, now) ? 9 : d.category === "Hotels & Stays" ? 2 : dated ? 1 : 3;
    return { rank, min: rank === 3 ? 0 : min };
  };
  const keys = new Map(docs.map((d) => [d, key(d)]));
  return [...docs].sort((a, b) => {
    const x = keys.get(a)!, y = keys.get(b)!;
    return x.rank - y.rank || x.min - y.min || b.createdAt - a.createdAt;
  });
}

/**
 * The short facts on a ticket: "Leaves 11:15 AM, Coach C4, Seats 21 to 24", or a stay's days in and out. The time is the
 * ticket's own, or the plan's where the plan really gives one; a stop with neither says so.
 */
export function paperFacts(trip: TripDays, doc: Paper, at: StopAt | undefined, now: Date): { label: string; value: string | number }[] {
  const f = doc.facts ?? {};
  const own = [
    { label: "Coach", value: f.coach },
    { label: "Seats", value: f.seats },
    { label: "Gate", value: f.gate },
    { label: "Room", value: f.room },
    { label: "People", value: f.people },
  ].flatMap((x) => (x.value ? [{ label: x.label, value: x.value }] : []));
  const stay = stayDays(trip, doc, at);
  if (stay)
    return [
      { label: "In", value: dayShort(trip, stay.from, now) },
      { label: "Out", value: dayShort(trip, stay.to, now) },
      { label: "Nights", value: stay.to - stay.from },
      ...own,
    ];
  if (!at) return [...(f.time ? [{ label: "Time", value: fmtTime(f.time) }] : []), ...own];
  const time = knownTime(at.stop);
  const closes = doc.category === "Tickets & Darshan" && at.stop.closesAt && !isRide(doc, at.stop) ? [{ label: "Open until", value: fmtTime(at.stop.closesAt) }] : [];
  const when = time ? fmtTime(time) : doc.category === "Tickets & Darshan" && at.stop.id ? "Not in the plan" : "";
  return [...(when ? [{ label: time && isRide(doc, at.stop) ? "Leaves" : "Time", value: when }] : []), ...own, ...closes];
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

/** What a paper's number is called: a train, flight or bus ticket has a PNR (10 digits, or 6 letters and digits in one piece). A museum's has a number. */
export function codeName(doc: Pick<TripDoc, "category" | "code"> & Partial<Pick<TripDoc, "title" | "details" | "facts">>, stop?: Stop): "PNR" | "number" {
  const c = doc.code.trim();
  return isRide(doc, stop) && (/^\d{10}$/.test(c.replace(/[\s-]+/g, "")) || (/^[A-Z0-9]{6}$/i.test(c) && /[A-Z]/i.test(c))) ? "PNR" : "number";
}

/** A private number with all but its end covered, for a screen other people may see. */
export function maskCode(code: string): string {
  const clean = code.replace(/\s+/g, "");
  if (clean.length <= 8) return clean.replace(/.(?=.{2})/g, "•");
  return `•••• •••• ${clean.slice(-4)}`;
}
