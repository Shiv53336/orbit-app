import { clock, closesTooSoon, closingMin, fitDay, lastArrival, visitMin } from "./dayTimes";
import { fmtDuration, fmtMinutes, minutesOf } from "./dates";
import type { Stop, Trip } from "./types";

/**
 * "Running late?" cutoff guard. Every stop with a closing time (temple gate,
 * darshan slot, last ferry) is a hard cutoff. Shift the rest of the day by
 * the delay and see which cutoffs still hold: the group has to get there and be done before it closes.
 */

export interface CutoffCheck {
  stop: Stop;
  /** planned arrival + delay, minutes since midnight */
  eta: number;
  closes: number;
  /** closes − eta; negative = missed */
  buffer: number;
  /** closes − eta − the time the group stays there; negative = it closes before they are done */
  spare: number;
}

/** A closing time that needs a warning: the place is closed by then, or closes before the group is done. */
export const atRisk = (c: Pick<CutoffCheck, "spare">): boolean => c.spare < 0;

/**
 * Whether a stop's closing time is worth a warning on its row. Ahead of its time: the place closes before the group
 * would be done. Once its time has come (`nowMin`, today only): less than half an hour is left.
 */
export function closingAlert(stop: Pick<Stop, "time" | "closesAt" | "stayMin" | "done">, nowMin: number | null): boolean {
  const closes = closingMin(stop);
  if (closes === null || stop.done) return false;
  return nowMin !== null && nowMin >= minutesOf(stop.time) ? closes - nowMin < 30 : closesTooSoon(stop);
}

/** The closing times that need a warning, the worst first: closed by then, then the least time to be done. */
export const worstFirst = (checks: CutoffCheck[]): CutoffCheck[] => checks.filter(atRisk).sort((a, b) => Number(a.buffer >= 0) - Number(b.buffer >= 0) || a.spare - b.spare);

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
      const closes = closingMin(s)!;
      return { stop: s, eta, closes, buffer: closes - eta, spare: closes - eta - visitMin(s) };
    });
}

/**
 * The latest the group can be at the first remaining stop and still be done everywhere before it closes: its planned
 * time plus the smallest time to spare. null when the day has no cutoffs.
 */
export function latestSafeExit(stops: Stop[]): { minutes: number; bottleneck: Stop } | null {
  const rest = remaining(stops);
  if (!rest.length) return null;
  const checks = checksFor(stops, 0);
  if (!checks.length) return null;
  const tightest = checks.reduce((a, b) => (b.spare < a.spare ? b : a));
  return { minutes: minutesOf(rest[0].time) + Math.max(0, tightest.spare), bottleneck: tightest.stop };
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
  const tight = checks.filter((c) => c.buffer >= 0 && atRisk(c));
  if (missed.length) {
    const c = missed[0];
    const move = nextDayNumber ? ` Move it to Day ${nextDayNumber} or cut a halt before it.` : " Cut a halt before it or skip it.";
    return {
      level: "red",
      title: `Cutoff risk · ${c.stop.place}`,
      detail: `It closes at ${fmtMinutes(c.closes)} but you'd reach ~${fmtMinutes(c.eta)} (${fmtDuration(-c.buffer)} too late).${move}`,
      checks,
      last,
    };
  }
  if (tight.length) {
    const c = tight.reduce((a, b) => (b.spare < a.spare ? b : a));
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
    title: `On track · ${fmtDuration(c.buffer)} buffer`,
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

// ---------------- Running late: shift the day, with fixes ----------------

/**
 * A change that wins back time when the group is late. skip: drop a stop today ·
 * move: put a stop on another day (same time) · shorten: spend less time at a stop.
 * `minutes` is the time it frees for the stops after it.
 */
export type LateFix =
  | { kind: "skip"; stopId: string; minutes: number }
  | { kind: "move"; stopId: string; toDay: number; minutes: number }
  | { kind: "shorten"; stopId: string; minutes: number };

export type LateSuggestion = LateFix & { id: string; title: string; why: string };

export interface ShiftedStop {
  stop: Stop;
  /** new time, minutes since midnight */
  eta: number;
}

export interface ShiftPlan {
  kept: ShiftedStop[];
  skipped: Stop[];
  moved: { stop: Stop; toDay: number }[];
  outcome: DelayOutcome;
}

/** Time a stop takes up before the next one (its visit and the drive on), 15 min – 3 h; an hour for the day's last. */
export function freedMinutes(stops: Stop[], stopId: string): number {
  const rest = remaining(stops);
  const i = rest.findIndex((s) => s.id === stopId);
  if (i < 0) return 0;
  const next = rest[i + 1];
  if (!next) return 60;
  return Math.max(15, Math.min(180, minutesOf(next.time) - minutesOf(rest[i].time)));
}

/**
 * Today's stops after the group is `delay` minutes late and the chosen fixes are applied:
 * each remaining stop moves by the delay, less the time won back by fixes before it.
 */
export function shiftPlan(stops: Stop[], delay: number, fixes: LateFix[], nextDayNumber: number | null): ShiftPlan {
  let back = 0;
  const kept: ShiftedStop[] = [];
  const skipped: Stop[] = [];
  const moved: { stop: Stop; toDay: number }[] = [];
  for (const s of remaining(stops)) {
    const fix = fixes.find((f) => f.stopId === s.id);
    if (fix?.kind === "skip") {
      skipped.push(s);
      back += fix.minutes;
      continue;
    }
    if (fix?.kind === "move") {
      moved.push({ stop: s, toDay: fix.toDay });
      back += fix.minutes;
      continue;
    }
    kept.push({ stop: s, eta: minutesOf(s.time) + Math.max(0, delay - back) });
    if (fix?.kind === "shorten") back += fix.minutes;
  }
  // The checks and wording of delayOutcome, on the shifted times
  // The same times the shift will save (lib/stopTime.ts fitDay), so what is checked and shown is what is written
  const fitted = fitDay(kept.map((k) => k.eta));
  const shifted = kept.map((k, i) => ({ ...k.stop, time: clock(fitted[i]) }));
  const outcome = delayOutcome(shifted, 0, nextDayNumber);
  // delayOutcome saw the shifted times as the plan; say the real delay where its wording mentions one
  if (outcome.title === "No hard cutoffs") outcome.detail = `None of today's remaining stops has a closing time, so a ${fmtDuration(delay)} delay only pushes the day later.`;
  return { kept, skipped, moved, outcome };
}

/**
 * Orbit's own suggestions when a closing time is tight or missed (no AI, works offline):
 * move the stop at risk to the next day, skip the halt that frees the most time before it,
 * or spend 30 minutes less at the stop just before it. At most three, for the worst stop first: it is the one
 * Running late names over them.
 */
export function ruleSuggestions(stops: Stop[], delay: number, nextDayNumber: number | null): LateSuggestion[] {
  const all = worstFirst(checksFor(stops, delay)).flatMap((risk) => fixesFor(risk, stops, nextDayNumber));
  return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i).slice(0, 3);
}

function fixesFor(risk: CutoffCheck, stops: Stop[], nextDayNumber: number | null): LateSuggestion[] {
  const rest = remaining(stops);
  const before = rest.filter((s) => minutesOf(s.time) < minutesOf(risk.stop.time) && s.id !== risk.stop.id);
  const missed = risk.buffer < 0;
  const move: LateSuggestion | null = nextDayNumber
    ? {
        id: `move-${risk.stop.id}`,
        kind: "move",
        stopId: risk.stop.id,
        toDay: nextDayNumber,
        minutes: freedMinutes(stops, risk.stop.id),
        title: `Move ${risk.stop.place} to Day ${nextDayNumber}`,
        why: `It closes at ${fmtMinutes(risk.closes)}, and you'd get there around ${fmtMinutes(risk.eta)}. Same time on Day ${nextDayNumber}.`,
      }
    : null;
  const halt = before.filter((s) => !s.closesAt).sort((a, b) => freedMinutes(stops, b.id) - freedMinutes(stops, a.id))[0];
  const skip: LateSuggestion | null = halt
    ? {
        id: `skip-${halt.id}`,
        kind: "skip",
        stopId: halt.id,
        minutes: freedMinutes(stops, halt.id),
        title: `Skip ${halt.place}`,
        why: `Wins back about ${fmtDuration(freedMinutes(stops, halt.id))} before ${risk.stop.place} closes.`,
      }
    : null;
  const lastBefore = before[before.length - 1];
  const shorten: LateSuggestion | null =
    lastBefore && lastBefore.id !== halt?.id
      ? { id: `shorten-${lastBefore.id}`, kind: "shorten", stopId: lastBefore.id, minutes: 30, title: `Spend 30 min less at ${lastBefore.place}`, why: `Gives ${risk.stop.place} 30 more minutes.` }
      : null;
  return (missed ? [move, skip, shorten] : [skip, shorten, move]).filter((s) => s !== null);
}

export interface LateLine {
  tone: "ok" | "late";
  text: string;
  /** Minutes behind the plan at that stop, counting the drive; 0 when the group is on time */
  late: number;
}

/**
 * The one line under today's stops, from the clock and the drive rather than from the plan alone. At a place that
 * closes, the time to leave leaves room for the visit (lib/dayTimes.ts lastArrival).
 * `driveMin` is the drive from where the group is to `next`; null when it isn't known.
 */
export function lateLine(next: Pick<Stop, "time" | "closesAt" | "stayMin"> | undefined, place: string, driveMin: number | null, nowMin: number): LateLine | null {
  if (!next || driveMin === null) return null;
  const leaveBy = lastArrival(next) - driveMin;
  const eta = nowMin + driveMin;
  const late = Math.max(0, eta - minutesOf(next.time));
  if (leaveBy >= nowMin) return { tone: "ok", late, text: `Leave by ${fmtMinutes(leaveBy)} for ${place}` };
  // Past midnight the clock time alone would read as this morning
  const when = eta >= 24 * 60 ? "after midnight" : `around ${fmtMinutes(eta)}`;
  const closes = closingMin(next);
  const how = closes === null ? `${fmtDuration(late)} late` : eta >= closes ? "after it closes" : `and it closes at ${fmtMinutes(closes)}`;
  return { tone: "late", late, text: `Leave now: ${place} ${when}, ${how}` };
}

/** Longer than this after a stop's time, with nothing ticked, the group has most likely moved on. */
const STAY_MAX = 3 * 60;

/** A stop whose time has come but which is probably over: it has closed, or its time was hours ago. */
export function probablyOver(stop: Pick<Stop, "time" | "closesAt" | "done">, nowMin: number): boolean {
  if (stop.done) return false;
  if (stop.closesAt) return closingMin(stop)! <= nowMin;
  return nowMin - minutesOf(stop.time) >= STAY_MAX;
}

/**
 * Today's stops as Running late should see them: a stop whose time has come and which the group has most
 * likely already left (probablyOver) counts as done, ticked or not. Few groups tick every stop. At 3 pm an
 * unticked 09:00 temple was still "ahead": it was shifted with the rest, raised a missed-closing warning and
 * sent the group a notification about a place they had left hours ago.
 */
export function aheadNow(stops: Stop[], nowMin: number): Stop[] {
  return stops.map((s) => (minutesOf(s.time) <= nowMin && probablyOver(s, nowMin) ? { ...s, done: true } : s));
}

export type TripShift = NonNullable<Trip["lastShift"]>;

/** How late a day runs: every "Running late" of that day added up. 0 on any other day. */
export const lateOn = (trip: Pick<Trip, "lastShift">, day: number): number => (trip.lastShift?.day === day ? Math.max(0, trip.lastShift.total ?? trip.lastShift.minutes) : 0);

/** The shift to save, with what was already late that day counted in, so 30 minutes and then 15 more reads "45 min late". */
export const addShift = (trip: Pick<Trip, "lastShift">, shift: Omit<TripShift, "total">): TripShift => {
  const before = lateOn(trip, shift.day);
  return before ? { ...shift, total: before + shift.minutes } : shift;
};
