import { intoSlots, moveItem, timeSlots } from "./reorder";
import { distinctSlots } from "./dayTimes";
import type { Stop } from "./types";

/**
 * Reordering a day in place on the Plan. The stops still to come change places with each other and the day keeps
 * its times (lib/reorder.ts); a stop that is ticked off stays where it is.
 */

/** The stops that can be moved: the ones not ticked off. `stops` in time order. */
export const movable = (stops: Stop[]): Stop[] => stops.filter((s) => !s.done);

/** The day with the open stop `id` at place `to` among the open ones; the same list when nothing moves. */
export function movedOrder(stops: Stop[], id: string, to: number): Stop[] {
  const open = movable(stops);
  const from = open.findIndex((s) => s.id === id);
  const at = Math.max(0, Math.min(open.length - 1, to));
  if (from < 0 || from === at) return stops;
  const next = moveItem(open, from, at);
  let k = 0;
  // Two stops at the same time have no order to change, so the day's times are spread a little first
  return intoSlots(
    stops.map((s) => (s.done ? s : next[k++])),
    distinctSlots(timeSlots(stops)),
  );
}

/** What changed, as stop id to new time, for lib/reorder.ts withTimes */
export const newTimes = (before: Stop[], after: Stop[]): Record<string, string> => {
  const was = new Map(before.map((s) => [s.id, s.time]));
  return Object.fromEntries(after.filter((s) => was.get(s.id) !== s.time).map((s) => [s.id, s.time]));
};

/** "Move earlier, to 1:00 PM": the time a stop gets one place up (-1) or down (1), or null when there is none. */
export function stepTime(stops: Stop[], id: string, by: -1 | 1): string | null {
  const open = movable(stops);
  const from = open.findIndex((s) => s.id === id);
  if (from < 0 || !open[from + by]) return null;
  return movedOrder(stops, id, from + by).find((s) => s.id === id)?.time ?? null;
}
