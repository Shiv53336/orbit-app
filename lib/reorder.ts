import { closingMin } from "./dayTimes";
import type { Day, Stop } from "./types";

/**
 * Reordering a day's stops. The order of a day comes from its times, so moving a stop
 * means giving it another time. Orbit keeps the day's times ("time slots") and moves the
 * stops between them: 11:00, 13:30, 16:30 stay 11:00, 13:30, 16:30 whatever is dragged
 * where. (Decided 8 Dec 2026.)
 */

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** The list with one item moved from `from` to `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const out = list.slice();
  const [it] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, it);
  return out;
}

/** The day's times, earliest first: the slots its stops move between. */
export function timeSlots(stops: Stop[]): string[] {
  return stops.map((s) => s.time).sort((a, b) => toMin(a) - toMin(b));
}

/**
 * A typed "km and time to the next stop" after its stop's time changes. One that names its next stop
 * (toStopId) is kept: it is ignored by itself while another stop stands in between, and counts again when
 * the old order comes back, so Undo restores it. One from before that (no toStopId) can't tell, so it goes
 * when the order changes.
 */
const keptLeg = (s: Stop, orderChanged: boolean): Pick<Stop, "legOverride"> | Record<string, never> => (s.legOverride && !s.legOverride.toStopId && orderChanged ? { legOverride: null } : {});

/** Each stop in `order` gets the slot at its position. */
export function intoSlots(order: Stop[], slots: string[]): Stop[] {
  return order.map((s, i) => {
    const time = slots[i] ?? s.time;
    return time === s.time ? s : { ...s, time, ...keptLeg(s, true) };
  });
}

const sameOrder = (a: Stop[], b: Stop[]): boolean => {
  const ids = (list: Stop[]) => list.map((s, i) => ({ s, i })).sort((x, y) => toMin(x.s.time) - toMin(y.s.time) || x.i - y.i).map((x) => x.s.id).join("|");
  return ids(a) === ids(b);
};

/** Stops that would now start after they close. */
export function missedCutoffs(stops: Stop[]): Stop[] {
  return stops.filter((s) => s.closesAt && toMin(s.time) > closingMin(s)!);
}

/**
 * Writes new times for some stops on one day, onto the trip's days as they are now
 * (a stop added meanwhile by someone else stays as it is).
 */
export function withTimes(days: Day[], day: number, times: Record<string, string>): Day[] {
  return days.map((d, i) => {
    if (i !== day - 1) return d;
    const timed = d.stops.map((s) => (times[s.id] && times[s.id] !== s.time ? { ...s, time: times[s.id] } : s));
    // Running late moves the rest of the day by the same minutes: the order stays, and so does every typed
    // km and time between stops. Only a new order can make one stale (keptLeg).
    const reordered = !sameOrder(d.stops, timed);
    return { ...d, stops: timed.map((s, k) => (s === d.stops[k] ? s : { ...s, ...keptLeg(s, reordered) })) };
  });
}
