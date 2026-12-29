import { legBetween } from "./geo";
import { closesTooSoon, closingMin, clock, visitMin as stayOf } from "./dayTimes";
import { fmtTime, sortStops } from "./dates";
import { leavingBy, sayWhen } from "./planWords";
import type { LatLng, Stop } from "./types";
import { going } from "./skipped";

/**
 * Add a stop: where a new place fits in a day, and what is wrong with a time that doesn't.
 *
 * A gap is the time between two stops that is long enough for the visit and the way there and back. Each stop
 * takes as long as the organiser said (Stop.stayMin), else about an hour; the way comes from lib/geo.ts and is
 * rounded up to a quarter of an hour, so a day is never packed to the minute.
 */

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const up15 = (m: number) => Math.ceil(m / 15) * 15;
const down15 = (m: number) => Math.floor(m / 15) * 15;

/** A day out starts and ends here when no stop says otherwise */
const DAY_FROM = 7 * 60;
const DAY_TO = 21 * 60;
/** An empty day starts at nine, as everywhere in the app (lib/stopTime.ts suggestTime) */
const EMPTY_DAY = 9 * 60;

export interface NewPlace {
  coords: LatLng | null;
  stayMin?: number | null;
  closesAt?: string | null;
  /** What it is called: "Dinner with cousins" is offered in the evening */
  name?: string;
}

export interface FreeTime {
  /** "HH:mm" */
  time: string;
  after: Stop | null;
  before: Stop | null;
  /** Extra km for the day; 0 when it isn't known */
  addKm: number;
}

export interface DayNow {
  /** Today: the clock where the trip is, in minutes. Null for any other day. */
  nowMin?: number | null;
  /** The last day of the trip: nothing fits after the train home */
  lastDay?: boolean;
}

/** The way between two spots, without anything typed for another pair of stops */
function way(a: LatLng | null | undefined, b: LatLng | null | undefined): { km: number; min: number } | null {
  if (!a || !b) return null;
  const at = (coords: LatLng): Stop => ({ id: "", time: "09:00", place: "", note: "", coords });
  const leg = legBetween(at(a), at(b));
  return leg ? { km: leg.km, min: leg.km < 1 ? 0 : up15(leg.minutes) } : null;
}
const minutesTo = (a: LatLng | null | undefined, b: LatLng | null | undefined) => way(a, b)?.min ?? 0;
const kmTo = (a: LatLng | null | undefined, b: LatLng | null | undefined) => way(a, b)?.km ?? 0;

/** A closing time this early belongs to the night before: a bar that closes at 1:00 AM */
const SMALL_HOURS = 6 * 60;
const NOON = 12 * 60;

export interface Gap {
  after: Stop | null;
  before: Stop | null;
  /** The first and the last minute of the day a visit can start in it */
  from: number;
  to: number;
  addKm: number;
}

/** Every gap of a day a place fits in, earliest first. `stops` without the stop being edited. */
export function gapsFor(dayStops: Stop[], place: NewPlace, { nowMin = null, lastDay = false }: DayNow = {}): Gap[] {
  const stops = sortStops(going(dayStops));
  const stay = stayOf(place);
  const shuts = place.closesAt ? toMin(place.closesAt) : null;
  // Open past midnight: the whole evening is free, and the morning is not (lib/dayTimes.ts closingMin)
  const late = shuts !== null && shuts < SMALL_HOURS;
  const out: Gap[] = [];
  for (let i = -1; i < stops.length; i++) {
    const a = stops[i] ?? null;
    const b = stops[i + 1] ?? null;
    // Before a stop that is already ticked off, or after the train home: that part of the day is gone
    if (b?.done || (lastDay && !b && a && leavingBy(a))) continue;
    let lo = a ? toMin(a.time) + stayOf(a) + minutesTo(a.coords, place.coords) : DAY_FROM;
    let hi = b ? toMin(b.time) - minutesTo(place.coords, b.coords) - stay : Math.max(DAY_TO, lo);
    if (nowMin !== null) lo = Math.max(lo, nowMin + 15);
    if (late) lo = Math.max(lo, NOON);
    if (shuts !== null) hi = Math.min(hi, shuts + (late ? 24 * 60 : 0) - stay);
    lo = up15(lo);
    hi = down15(Math.min(hi, 23 * 60 + 45));
    if (lo > hi) continue;
    const addKm = !place.coords || (!a && !b) ? 0 : a && b ? Math.max(0, kmTo(a.coords, place.coords) + kmTo(place.coords, b.coords) - kmTo(a.coords, b.coords)) : kmTo((a ?? b)!.coords, place.coords);
    out.push({ after: a, before: b, from: lo, to: hi, addKm });
  }
  return out;
}

/**
 * When something is done, from its name: dinner is not at 7:00 AM because the morning is free. From, to, and the usual
 * time. Null for a name that says nothing about it. The last word of these counts: "Tea before dinner" is tea at six,
 * "Breakfast at Sunset Point" breakfast.
 */
export interface Hours {
  from: number;
  to: number;
  usual: number;
}
const h = (from: number, to: number, usual: number): Hours => ({ from: from * 60, to: to * 60, usual: usual * 60 });
const HOURS: [RegExp, Hours][] = [
  [/(?<!\p{L})(?:breakfast|desayuno|petit[- ]déjeuner|frühstück|colazione|café da manhã|नाश्ता|न्याहारी)(?!\p{L})/iu, h(7, 10, 8)],
  [/(?<!\p{L})brunch(?!\p{L})/iu, h(10, 12.5, 11)],
  [/(?<!\p{L})(?:lunch|almuerzo|déjeuner|mittagessen|pranzo|almoço|दोपहर का (?:खाना|भोजन))(?!\p{L})/iu, h(12, 14.5, 13)],
  [/(?<!\p{L})(?:dinner|supper|cena|dîner|abendessen|jantar|रात का (?:खाना|भोजन)|रात्रीचे जेवण)(?!\p{L})/iu, h(18.5, 22, 19.5)],
  [/(?<!\p{L})sunrise(?!\p{L})/iu, h(5, 7, 5.75)],
  [/(?<!\p{L})sunset(?!\p{L}| point)/iu, h(16.5, 19, 17.5)],
  [/(?<!\p{L})(?:night ?club|night market|night safari|pub crawl|bar crawl|bar|pub|nightlife|night walk)(?!\p{L})/iu, h(18, 23, 20)],
];
export function hoursOf(name: string): Hours | null {
  return HOURS.find(([re]) => re.test(name))?.[1] ?? null;
}

/** The time a gap is offered at: its start after a stop, its end before the day's first, or the hour that suits the name. */
function timeIn(g: Gap, hours: Hours | null): number {
  if (hours && g.from <= hours.to && g.to >= hours.from) return down15(Math.min(g.to, Math.max(g.from, hours.usual)));
  if (!g.after && !g.before) return Math.min(g.to, Math.max(g.from, EMPTY_DAY));
  return g.after ? g.from : g.to;
}

/** The time to offer in every gap of a day a place fits in, earliest first. */
export function freeTimes(dayStops: Stop[], place: NewPlace, now: DayNow = {}): FreeTime[] {
  const hours = place.name ? hoursOf(place.name) : null;
  return gapsFor(dayStops, place, now).map((g) => ({ time: clock(timeIn(g, hours)), after: g.after, before: g.before, addKm: g.addKm }));
}

/**
 * The gap to offer first: the one that adds the least way. One between two stops beats the ends of the day. With a
 * name that says when ("Dinner with cousins"), the one nearest to that hour.
 */
export function bestTime(times: FreeTime[], name = ""): FreeTime | null {
  const cost = (t: FreeTime) => t.addKm + (t.after && t.before ? 0 : 5);
  const hours = hoursOf(name);
  const off = (t: FreeTime) => (hours ? Math.max(0, hours.from - toMin(t.time), toMin(t.time) - hours.to) : 0);
  const from = (t: FreeTime) => (hours ? Math.abs(toMin(t.time) - hours.usual) : 0);
  return [...times].sort((x, y) => off(x) - off(y) || from(x) - from(y) || cost(x) - cost(y) || toMin(x.time) - toMin(y.time))[0] ?? null;
}

/** The free time closest to the one that was picked: what "Use 11:00 AM" offers */
export function nearestTime(times: FreeTime[], time: string): FreeTime | null {
  return [...times].sort((x, y) => Math.abs(toMin(x.time) - toMin(time)) - Math.abs(toMin(y.time) - toMin(time)))[0] ?? null;
}

export interface TimeClash {
  text: string;
  /** The stop it runs into, to mark in the day's list */
  stopId?: string;
}

/** What is wrong with putting the place at this time, in one sentence; null when it fits. */
export function timeClash(dayStops: Stop[], time: string, place: NewPlace, { nowMin = null, lastDay = false, name = (s: Stop) => s.place }: DayNow & { name?: (s: Stop) => string } = {}): TimeClash | null {
  const at = toMin(time);
  const stay = stayOf(place);
  const stops = sortStops(going(dayStops));
  const a = stops.filter((s) => toMin(s.time) <= at).pop();
  const b = stops.find((s) => toMin(s.time) > at);
  if (nowMin !== null && at < nowMin) return { text: "That time has already passed." };
  const there = { time, closesAt: place.closesAt, stayMin: place.stayMin };
  if (closesTooSoon(there)) return { text: closingMin(there)! < at ? `It closes at ${fmtTime(place.closesAt!)}, before you get there.` : `It closes at ${fmtTime(place.closesAt!)}, before you'd be done.` };
  if (a && lastDay && !b) {
    const by = leavingBy(a);
    if (by) return { text: `Your ${by} leaves at ${fmtTime(a.time)}, before this.`, stopId: a.id };
  }
  if (a && !a.done) {
    const free = toMin(a.time) + stayOf(a) + minutesTo(a.coords, place.coords);
    if (free > at) return { text: `Too soon after ${sayWhen(name(a))}. You'd get here around ${fmtTime(clock(up15(free)))}.`, stopId: a.id };
  }
  if (b && at + stay + minutesTo(place.coords, b.coords) > toMin(b.time)) return { text: `Too close to ${sayWhen(name(b))} at ${fmtTime(b.time)}.`, stopId: b.id };
  return null;
}
