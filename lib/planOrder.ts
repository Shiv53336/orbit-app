import { sortStops } from "./dates";
import { closesTooSoon, distinctSlots } from "./dayTimes";
import { intoSlots, missedCutoffs, moveItem, timeSlots } from "./reorder";
import { dayInput } from "./routing/timing";
import type { Stop } from "./types";

/**
 * Reordering a day in place on the Plan. The stops still to come change places with each other and the day keeps
 * its times (lib/reorder.ts). Two kinds of stop stay where they are: one that is ticked off, and one with a fixed
 * time (a booked lunch, a train), whose time is not the group's to give to another stop.
 */

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Stops whose time cannot change, by the same rule as "Does the day fit?": the organiser said so, or a flight, train or boat. */
export const fixedStops = (stops: Stop[]): Set<string> => new Set(dayInput(stops).stops.flatMap((s) => (s.fixed ? [s.id] : [])));

/** The stops that stay where they are in a new order, by id. `stops` is the day as saved: a new order can't change which these are. */
export function staying(stops: Stop[]): Set<string> {
  const out = fixedStops(stops);
  for (const s of stops) if (s.done) out.add(s.id);
  return out;
}

/** The stops that can change places. `stops` in time order. */
export const movable = (stops: Stop[], stays: Set<string> = staying(stops)): Stop[] => stops.filter((s) => !stays.has(s.id));

/** The day with the stop `id` at place `to` among the ones that can move; the same list when nothing moves. */
export function movedOrder(stops: Stop[], id: string, to: number, stays: Set<string> = staying(stops)): Stop[] {
  const open = movable(stops, stays);
  const from = open.findIndex((s) => s.id === id);
  const at = Math.max(0, Math.min(open.length - 1, to));
  if (from < 0 || from === at) return stops;
  // The moving stops share out their own times only. Two at the same time have no order to change, so those are
  // spread a little first.
  const next = intoSlots(moveItem(open, from, at), distinctSlots(timeSlots(open)));
  return sortStops([...stops.filter((s) => stays.has(s.id)), ...next]);
}

/** What changed, as stop id to new time, for lib/reorder.ts withTimes */
export const newTimes = (before: Stop[], after: Stop[]): Record<string, string> => {
  const was = new Map(before.map((s) => [s.id, s.time]));
  return Object.fromEntries(after.filter((s) => was.get(s.id) !== s.time).map((s) => [s.id, s.time]));
};

/**
 * What a new order breaks at places that close: the group gets there after closing time (`missed`), or, at a stop the
 * new order gave another time, before it but too late to be done. A visit that was planned too short all along is not
 * the new order's doing.
 */
export function closingTrouble(before: Stop[], after: Stop[]): { stop: Stop; missed: boolean }[] {
  const was = new Map(before.map((s) => [s.id, s.time]));
  const missed = new Set(missedCutoffs(after).map((s) => s.id));
  return after.filter((s) => missed.has(s.id) || (was.get(s.id) !== s.time && closesTooSoon(s))).map((stop) => ({ stop, missed: missed.has(stop.id) }));
}

/**
 * One place up (-1) or down (1): the stop's new time, for "Move earlier, to 1:00 PM", and the times to save. The two
 * stops change times. Planned for the same time they have none to change, so this one goes just before or after the
 * other, by up to five minutes and never past a third stop. Null when there is no such place.
 */
export function step(stops: Stop[], id: string, by: -1 | 1): { time: string; times: Record<string, string> } | null {
  const open = movable(stops);
  const i = open.findIndex((s) => s.id === id);
  const me = open[i];
  const other = i < 0 ? undefined : open[i + by];
  if (!me || !other) return null;
  if (other.time !== me.time) return { time: other.time, times: { [me.id]: other.time, [other.id]: me.time } };
  const at = toMin(me.time);
  const free = [5, 4, 3, 2, 1].map((d) => at + by * d).find((t) => t >= 0 && t < 24 * 60 && !stops.some((s) => s !== me && (by < 0 ? toMin(s.time) >= t && toMin(s.time) < at : toMin(s.time) <= t && toMin(s.time) > at)));
  if (free === undefined) return null;
  const time = `${String(Math.floor(free / 60)).padStart(2, "0")}:${String(free % 60).padStart(2, "0")}`;
  return { time, times: { [me.id]: time } };
}
