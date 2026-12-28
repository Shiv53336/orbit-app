/**
 * Running late, on the agency's Manage page: what being some minutes late makes of the rest of today. The Plan has a
 * sheet of its own with fixes (skip a stop, move one); both shift the day the same way and offer the same delays
 * (lib/cutoff.ts shiftPlan, lateChoices).
 *
 * Pure: no storage and no browser APIs.
 */
import { canShift, lateChoices as choices, shiftPlan, type ShiftPlan } from "./cutoff";
import { minutesOf } from "./dates";
import { clock, fitDay } from "./dayTimes";
import { keepsTime } from "./fixedTime";
import type { MeetingPoint, Stop, Trip } from "./types";

/** The Plan's own delays, up to an hour: Manage has no fixes for a day that is later than that */
export const lateChoices = (day: Stop[], late: number, nowMin: number): number[] => choices(day, late, nowMin, [15, 30, 60]);

export interface LatePlan extends Pick<ShiftPlan, "at" | "hold" | "missed" | "unsure"> {
  /** The stops that move, with their new times */
  moved: { stop: Stop; time: string }[];
  /** All that is ahead, for the list: the ones above, a train that keeps its time, and what comes after it */
  rows: { stop: Stop; time: string; fixed: boolean }[];
  /** Closing times on the new times */
  checks: ShiftPlan["outcome"]["checks"];
}

/**
 * `day`: today's stops, without those the group has clearly left (lib/cutoff.ts aheadNow). null when it can't be:
 * nothing is left to move (a train that comes next does not wait, and the day after it runs as planned), or a stop
 * would land in the past or no longer fit before midnight.
 */
export function latePlan(day: Stop[], by: number, nowMin: number): LatePlan | null {
  const plan = shiftPlan(day, by, [], null, nowMin);
  if (!canShift(plan)) return null;
  const row = (k: ShiftPlan["kept"][number]) => ({ stop: k.stop, time: clock(k.eta), fixed: k.fixed });
  const { at, hold, missed, unsure, kept } = plan;
  return { at, hold, missed, unsure, moved: kept.filter((k) => k.eta !== minutesOf(k.stop.time)).map(row), rows: kept.filter((k) => k.stop !== at).map(row), checks: plan.outcome.checks };
}

/** The train the group goes to next: with no stop before it there is nothing to move */
export function trainNext(day: Stop[], nowMin: number): Stop | null {
  const next = day.find((s) => !s.done && minutesOf(s.time) > nowMin);
  return next && keepsTime(next) ? next : null;
}

/** How late the day runs already, after every time it was moved: 30 minutes twice is an hour. */
export function lateSoFar(trip: Pick<Trip, "lastShift">, day: number): number {
  const s = trip.lastShift;
  return s?.day === day ? (s.total ?? s.minutes) : 0;
}

/**
 * Meeting points still ahead today leave later too. Point id → the new time, only for those that can move. `hold` is
 * the next stop that does not wait: the group leaves for it before its time, and later meeting points stay as planned.
 */
export function laterPoints(points: MeetingPoint[] | undefined, day: number, by: number, nowMin: number, hold: Pick<Stop, "time"> | null = null): Record<string, string> {
  const out: Record<string, string> = {};
  const until = hold ? minutesOf(hold.time) : null;
  for (const p of points ?? []) {
    if (p.day !== day || !p.leavesAt || minutesOf(p.leavesAt) < nowMin || (until !== null && minutesOf(p.leavesAt) >= until)) continue;
    const to = until === null ? fitDay([minutesOf(p.leavesAt) + by])[0] : Math.min(minutesOf(p.leavesAt) + by, until - 5);
    if (to > minutesOf(p.leavesAt)) out[p.id] = clock(to);
  }
  return out;
}
