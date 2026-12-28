import { legBetween } from "./geo";
import { closingMin, clock } from "./dayTimes";
import { fmtTime, sortStops } from "./dates";
import { DEFAULT_VISIT_MIN } from "./stopTime";
import { leavingBy, sayStop } from "./planWords";
import type { LatLng, Stop } from "./types";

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

const stayOf = (s: { stayMin?: number | null }) => s.stayMin || DEFAULT_VISIT_MIN;

/** The way between two spots, without anything typed for another pair of stops */
function way(a: LatLng | null | undefined, b: LatLng | null | undefined): { km: number; min: number } | null {
  if (!a || !b) return null;
  const at = (coords: LatLng): Stop => ({ id: "", time: "09:00", place: "", note: "", coords });
  const leg = legBetween(at(a), at(b));
  return leg ? { km: leg.km, min: leg.km < 1 ? 0 : up15(leg.minutes) } : null;
}
const minutesTo = (a: LatLng | null | undefined, b: LatLng | null | undefined) => way(a, b)?.min ?? 0;
const kmTo = (a: LatLng | null | undefined, b: LatLng | null | undefined) => way(a, b)?.km ?? 0;

/** Every gap of a day a place fits in, earliest first. `stops` without the stop being edited. */
export function freeTimes(dayStops: Stop[], place: NewPlace, { nowMin = null, lastDay = false }: DayNow = {}): FreeTime[] {
  const stops = sortStops(dayStops);
  const stay = stayOf(place);
  const out: FreeTime[] = [];
  for (let i = -1; i < stops.length; i++) {
    const a = stops[i] ?? null;
    const b = stops[i + 1] ?? null;
    // Before a stop that is already ticked off, or after the train home: that part of the day is gone
    if (b?.done || (lastDay && !b && a && leavingBy(a))) continue;
    let lo = a ? toMin(a.time) + stayOf(a) + minutesTo(a.coords, place.coords) : DAY_FROM;
    let hi = b ? toMin(b.time) - minutesTo(place.coords, b.coords) - stay : Math.max(DAY_TO, lo);
    if (nowMin !== null) lo = Math.max(lo, nowMin + 15);
    if (place.closesAt) hi = Math.min(hi, toMin(place.closesAt) - stay);
    lo = up15(lo);
    hi = down15(Math.min(hi, 23 * 60 + 45));
    if (lo > hi) continue;
    if (!a && !b) {
      out.push({ time: clock(Math.min(hi, Math.max(lo, EMPTY_DAY))), after: null, before: null, addKm: 0 });
      continue;
    }
    const addKm = !place.coords ? 0 : a && b ? Math.max(0, kmTo(a.coords, place.coords) + kmTo(place.coords, b.coords) - kmTo(a.coords, b.coords)) : kmTo((a ?? b)!.coords, place.coords);
    out.push({ time: clock(a ? lo : hi), after: a, before: b, addKm });
  }
  return out;
}

/** The gap to offer first: the one that adds the least way. One between two stops beats the ends of the day. */
export function bestTime(times: FreeTime[]): FreeTime | null {
  const cost = (t: FreeTime) => t.addKm + (t.after && t.before ? 0 : 5);
  return [...times].sort((x, y) => cost(x) - cost(y) || toMin(x.time) - toMin(y.time))[0] ?? null;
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
  const stops = sortStops(dayStops);
  const a = stops.filter((s) => toMin(s.time) <= at).pop();
  const b = stops.find((s) => toMin(s.time) > at);
  if (nowMin !== null && at < nowMin) return { text: "That time has already passed." };
  const closes = place.closesAt ? closingMin({ time, closesAt: place.closesAt }) : null;
  if (closes !== null && at + stay > closes) return { text: closes <= at ? `It closes at ${fmtTime(place.closesAt!)}, before you get there.` : `It closes at ${fmtTime(place.closesAt!)}, before you'd be done.` };
  if (a && lastDay && !b) {
    const by = leavingBy(a);
    if (by) return { text: `Your ${by} leaves at ${fmtTime(a.time)}, before this.`, stopId: a.id };
  }
  if (a && !a.done) {
    const free = toMin(a.time) + stayOf(a) + minutesTo(a.coords, place.coords);
    if (free > at) return { text: `Too soon after ${sayStop(name(a))}. You'd get here around ${fmtTime(clock(up15(free)))}.`, stopId: a.id };
  }
  if (b && at + stay + minutesTo(place.coords, b.coords) > toMin(b.time)) return { text: `Too close to ${sayStop(name(b))} at ${fmtTime(b.time)}.`, stopId: b.id };
  return null;
}
