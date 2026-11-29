import { fmtDuration, fmtMinutes, minutesOf } from "./dates";
import type { Stop } from "./types";

/**
 * "Running late?" cutoff guard. Every stop with a closing time (temple gate,
 * darshan slot, last ferry) is a hard cutoff. Shift the rest of the day by
 * the delay and see which cutoffs still hold.
 */

/** Under this much spare time a cutoff is "tight". */
export const TIGHT_MIN = 30;

export interface CutoffCheck {
  stop: Stop;
  /** planned arrival + delay, minutes since midnight */
  eta: number;
  closes: number;
  /** closes − eta; negative = missed */
  buffer: number;
}

export type Level = "green" | "amber" | "red";

export interface DelayOutcome {
  level: Level;
  title: string;
  detail: string;
  checks: CutoffCheck[];
  /** where the day ends, shifted */
  last: { stop: Stop; eta: number } | null;
}

/** Stops still ahead today (not ticked off), in time order. */
function remaining(stops: Stop[]): Stop[] {
  return stops.filter((s) => !s.done);
}

function checksFor(stops: Stop[], delay: number): CutoffCheck[] {
  return remaining(stops)
    .filter((s) => s.closesAt)
    .map((s) => {
      const eta = minutesOf(s.time) + delay;
      const closes = minutesOf(s.closesAt!);
      return { stop: s, eta, closes, buffer: closes - eta };
    });
}

/**
 * Latest you can leave the first remaining stop and still make every cutoff:
 * its planned time plus the smallest buffer. null when the day has no cutoffs.
 */
export function latestSafeExit(stops: Stop[]): { minutes: number; bottleneck: Stop } | null {
  const rest = remaining(stops);
  if (!rest.length) return null;
  const checks = checksFor(stops, 0);
  if (!checks.length) return null;
  const tightest = checks.reduce((a, b) => (b.buffer < a.buffer ? b : a));
  return { minutes: minutesOf(rest[0].time) + tightest.buffer, bottleneck: tightest.stop };
}

export function delayOutcome(stops: Stop[], delay: number, nextDayNumber: number | null): DelayOutcome {
  const checks = checksFor(stops, delay);
  const rest = remaining(stops);
  const lastStop = rest[rest.length - 1];
  const last = lastStop ? { stop: lastStop, eta: minutesOf(lastStop.time) + delay } : null;

  if (!rest.length) {
    return { level: "green", title: "Day complete", detail: "Every stop is ticked off — nothing left to miss today.", checks, last };
  }
  if (!checks.length) {
    return {
      level: "green",
      title: "No hard cutoffs",
      detail: `None of today's remaining stops has a closing time, so a ${fmtDuration(delay)} delay only pushes the day later.`,
      checks,
      last,
    };
  }

  const missed = checks.filter((c) => c.buffer < 0);
  const tight = checks.filter((c) => c.buffer >= 0 && c.buffer < TIGHT_MIN);
  if (missed.length) {
    const c = missed[0];
    const move = nextDayNumber ? ` Move it to Day ${nextDayNumber} or cut a halt before it.` : " Cut a halt before it or skip it.";
    return {
      level: "red",
      title: `Cutoff risk • ${c.stop.place}`,
      detail: `It closes at ${fmtMinutes(c.closes)} but you'd reach ~${fmtMinutes(c.eta)} (${fmtDuration(-c.buffer)} too late).${move}`,
      checks,
      last,
    };
  }
  if (tight.length) {
    const c = tight.reduce((a, b) => (b.buffer < a.buffer ? b : a));
    return {
      level: "amber",
      title: `Tight at ${c.stop.place}`,
      detail: `You'd reach ~${fmtMinutes(c.eta)} with only ${fmtDuration(c.buffer)} before it closes at ${fmtMinutes(c.closes)}. Keep breaks short.`,
      checks,
      last,
    };
  }
  const c = checks.reduce((a, b) => (b.buffer < a.buffer ? b : a));
  return {
    level: "green",
    title: `On track • ${fmtDuration(c.buffer)} buffer`,
    detail: `All ${checks.length} timed stop${checks.length === 1 ? "" : "s"} stay open. Tightest: ${c.stop.place} (closes ${fmtMinutes(c.closes)}).`,
    checks,
    last,
  };
}

/**
 * How late the group is right now: minutes past the planned time of the first
 * stop that isn't ticked off. 0 when on time; null when it's not today.
 */
export function liveDelay(stops: Stop[], nowMin: number): number {
  const next = remaining(stops)[0];
  if (!next) return 0;
  const late = nowMin - minutesOf(next.time);
  return late > 0 && late < 12 * 60 ? late : 0;
}
