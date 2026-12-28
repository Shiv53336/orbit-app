/**
 * Running late, on the agency's Manage page: what being some minutes late makes of the rest of today. The Plan has a
 * sheet of its own with fixes (skip a stop, move one); both shift the day the same way (lib/cutoff.ts shiftPlan).
 *
 * One rule on top: nobody is ever told a time that has passed.
 *
 * Pure: no storage and no browser APIs.
 */
import { shiftPlan, type ShiftPlan } from "./cutoff";
import { minutesOf } from "./dates";
import { clock, fitDay } from "./dayTimes";
import type { MeetingPoint, Stop, Trip } from "./types";

export interface LatePlan {
  /** The stop the group is at already: its time has come, and it keeps it */
  at: Stop | null;
  /** The stops that move, with their new times */
  moved: { stop: Stop; time: string }[];
  /** Closing times on the new times */
  checks: ShiftPlan["outcome"]["checks"];
}

/**
 * `ahead`: today's stops without the ones the group has clearly left (lib/cutoff.ts aheadNow). null when it can't be:
 * nothing is left to move, or a stop would land in the past or no longer fit before midnight.
 *
 * A stop whose time has come is where the group is, or where it is still going. It moves only when that puts it in
 * the future: at 10:47, "1 hour late" makes a 10:00 bus 11:00, but "15 min late" is about what comes after it.
 */
export function latePlan(ahead: Stop[], by: number, nowMin: number): LatePlan | null {
  const open = ahead.filter((s) => !s.done && s.time);
  const come = open.filter((s) => minutesOf(s.time) <= nowMin);
  const last = come[come.length - 1] ?? null;
  const waits = last && minutesOf(last.time) + by >= nowMin ? last : null;
  const plan = shiftPlan([...(waits ? [waits] : []), ...open.filter((s) => minutesOf(s.time) > nowMin)], by, [], null);
  const times = fitDay(plan.kept.map((k) => k.eta));
  if (!times.length || times.some((t, i) => t < nowMin || t <= minutesOf(plan.kept[i].stop.time))) return null;
  return { at: waits ? null : last, moved: plan.kept.map((k, i) => ({ stop: k.stop, time: clock(times[i]) })), checks: plan.outcome.checks };
}

/** Nobody waits longer than this for a stop to begin: after that its time has come and the group is there */
const WAIT_MAX = 90;

/** The delays to offer, the shortest first: how late the group is now, how long the stop it waits for is overdue, and round ones. Only those that can be. */
export function lateChoices(ahead: Stop[], late: number, nowMin: number): number[] {
  const come = ahead.filter((s) => !s.done && s.time && minutesOf(s.time) <= nowMin);
  const over = come.length ? Math.ceil((nowMin - minutesOf(come[come.length - 1].time)) / 5) * 5 : 0;
  const can = (m: number) => m > 0 && !!latePlan(ahead, m, nowMin);
  const own = [late, over <= WAIT_MAX ? over : 0].filter(can);
  const all = [...new Set([...own, ...[15, 30, 60].filter(can)])];
  // Room for four on a phone: the round ones give way
  while (all.length > 4)
    all.splice(
      all.findIndex((m) => !own.includes(m)),
      1,
    );
  return all.sort((a, b) => a - b);
}

/** How late the day runs already, after every time it was moved: 30 minutes twice is an hour. */
export function lateSoFar(trip: Pick<Trip, "lastShift">, day: number): number {
  const s = trip.lastShift;
  return s?.day === day ? (s.total ?? s.minutes) : 0;
}

/** Meeting points still ahead today leave later too. Point id → the new time, only for those that can move. */
export function laterPoints(points: MeetingPoint[] | undefined, day: number, by: number, nowMin: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of points ?? []) {
    if (p.day !== day || !p.leavesAt || minutesOf(p.leavesAt) < nowMin) continue;
    const to = fitDay([minutesOf(p.leavesAt) + by])[0];
    if (to > minutesOf(p.leavesAt)) out[p.id] = clock(to);
  }
  return out;
}
