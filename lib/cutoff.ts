import { clock, closesTooSoon, closingMin, fitDay, lastArrival, visitMin } from "./dayTimes";
import { fmtDuration, fmtMinutes, minutesOf } from "./dates";
import { dueAt, keepsTime } from "./fixedTime";
import { legBetween } from "./geo";
import { isRoadMode, legMode } from "./travel";
import type { Stop } from "./types";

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

/** When a group that gets to `last` at `at` is at the fixed stop after it: its stay there, then the way, when that is known. */
function reachFixed(last: Stop, at: number, fixed: Stop, lessStay = 0): number {
  // "Train to Agra" with a pin in Agra: what is between the two pins is the ride, not the way to the station
  const mode = legMode(last, fixed);
  const leg = isRoadMode(mode) || mode === "walk" ? legBetween(last, fixed) : null;
  return at + Math.max(0, visitMin(last) - lessStay) + (leg && !leg.suspect ? leg.minutes : 0);
}

/**
 * The latest the group can be at the first remaining stop and still be done everywhere before it closes, and be in
 * time for a stop that does not wait (`fixed`: that is the tighter of the two). Its planned time plus the smallest
 * time to spare; null when nothing on the day sets a limit. What comes after a fixed stop runs as planned anyway.
 */
export function latestSafeExit(stops: Stop[]): { minutes: number; bottleneck: Stop; fixed: boolean } | null {
  const rest = remaining(stops);
  const hold = rest.findIndex(keepsTime);
  const free = hold < 0 ? rest : rest.slice(0, hold);
  if (!free.length) return null;
  const limits = checksFor(free, 0).map((c) => ({ spare: c.spare, bottleneck: c.stop, fixed: false }));
  const last = free[free.length - 1];
  if (hold > 0) limits.push({ spare: dueAt(rest[hold]) - reachFixed(last, minutesOf(last.time), rest[hold]), bottleneck: rest[hold], fixed: true });
  if (!limits.length) return null;
  const { spare, bottleneck, fixed } = limits.reduce((a, b) => (b.spare < a.spare ? b : a));
  return { minutes: minutesOf(free[0].time) + Math.max(0, spare), bottleneck, fixed };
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
  /** new time, minutes since midnight: the one that is shown, checked and saved */
  eta: number;
  /** It does not wait for the group (lib/fixedTime.ts) */
  fixed: boolean;
  /** It is not the delay's to move: a fixed stop, or one after it */
  stays: boolean;
}

export interface ShiftPlan {
  kept: ShiftedStop[];
  skipped: Stop[];
  moved: { stop: Stop; toDay: number }[];
  outcome: DelayOutcome;
  /** The fixed stop still ahead: what comes before it moves, and from there on the day runs as planned */
  hold: Stop | null;
  /** The group may not be there in time: `before` is the last stop on the way to it */
  missed: { stop: Stop; before: Stop } | null;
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

/** Between the last stop that moves and a fixed one, and between the stops squeezed in before it */
const BEFORE_FIXED = 5;

/**
 * Today's stops after the group is `delay` minutes late and the chosen fixes are applied:
 * each remaining stop moves by the delay, less the time won back by fixes before it.
 * A train does not wait: it keeps its time, and so does the rest of the day after it. The stops before it still move,
 * but never to its time or past it. `nowMin` (today only): a train whose time has come is behind the group, and holds
 * nothing after it.
 */
export function shiftPlan(stops: Stop[], delay: number, fixes: LateFix[], nextDayNumber: number | null, nowMin: number | null = null): ShiftPlan {
  let back = 0;
  const kept: ShiftedStop[] = [];
  const skipped: Stop[] = [];
  const moved: { stop: Stop; toDay: number }[] = [];
  const rest = remaining(stops);
  // What the group has left by train is behind it, ticked or not
  const gone = nowMin === null ? -1 : rest.reduce((at, s, i) => (keepsTime(s) && minutesOf(s.time) <= nowMin ? i : at), -1);
  let hold: Stop | null = null;
  let missed: ShiftPlan["missed"] = null;
  let before: { stop: Stop; eta: number; lessStay: number } | null = null;
  rest.forEach((s, i) => {
    const fix = fixes.find((f) => f.stopId === s.id);
    if (fix?.kind === "skip" || fix?.kind === "move") {
      if (fix.kind === "skip") skipped.push(s);
      else moved.push({ stop: s, toDay: fix.toDay });
      back += fix.minutes;
      return;
    }
    const planned = minutesOf(s.time);
    const fixed = keepsTime(s);
    if (hold || fixed || i <= gone) {
      if (!hold && i > gone) {
        hold = s;
        // As planned it was the organiser's to judge; only a delay makes it a risk
        if (before && before.eta > minutesOf(before.stop.time) && reachFixed(before.stop, before.eta, s, before.lessStay) > dueAt(s)) missed = { stop: s, before: before.stop };
      }
      kept.push({ stop: s, eta: planned, fixed, stays: true });
      return;
    }
    const eta = planned + Math.max(0, delay - back);
    kept.push({ stop: s, eta, fixed, stays: false });
    before = { stop: s, eta, lessStay: fix?.kind === "shorten" ? fix.minutes : 0 };
    if (fix?.kind === "shorten") back += fix.minutes;
  });
  const free = kept.filter((k) => !k.stays);
  if (hold) {
    let limit = minutesOf((hold as Stop).time) - BEFORE_FIXED;
    for (const k of [...free].reverse()) {
      k.eta = Math.max(minutesOf(k.stop.time), Math.min(k.eta, limit));
      limit = k.eta - BEFORE_FIXED;
    }
  } else {
    // Stops pushed past the end of the day keep their order and stay apart (lib/dayTimes.ts fitDay)
    fitDay(free.map((k) => k.eta)).forEach((eta, i) => (free[i].eta = eta));
  }
  // The checks and wording of delayOutcome, on the shifted times: what is checked and shown is what is written
  const shifted = kept.map((k) => ({ ...k.stop, time: clock(k.eta) }));
  const outcome = delayOutcome(shifted, 0, nextDayNumber);
  // delayOutcome saw the shifted times as the plan; say the real delay where its wording mentions one
  if (outcome.title === "No hard cutoffs") outcome.detail = `None of today's remaining stops has a closing time, so a ${fmtDuration(delay)} delay only pushes the day later.`;
  return { kept, skipped, moved, outcome, hold, missed };
}

/** What Running late names over the list, and what its first suggestion is about */
export type LateRisk = { kind: "closing"; check: CutoffCheck } | { kind: "fixed"; stop: Stop; before: Stop };

/** The worst closing time, or a train the group may miss: with both, the one that comes first in the day. */
export function firstRisk({ outcome, missed }: Pick<ShiftPlan, "outcome" | "missed">): LateRisk | null {
  const closing = worstFirst(outcome.checks);
  const check = missed ? closing.find((c) => c.eta < minutesOf(missed.stop.time)) : closing[0];
  if (check) return { kind: "closing", check };
  return missed ? { kind: "fixed", ...missed } : null;
}

/**
 * Orbit's own suggestions when a closing time is tight or missed (no AI, works offline):
 * move the stop at risk to the next day, skip the halt that frees the most time before it,
 * or spend 30 minutes less at the stop just before it. For a train the group may miss: skip the stop before it.
 * At most three, for the stop Running late names first; the train always has one of them.
 */
export function ruleSuggestions(stops: Stop[], delay: number, nextDayNumber: number | null, nowMin: number | null = null): LateSuggestion[] {
  const plan = shiftPlan(stops, delay, [], nextDayNumber, nowMin);
  const closing = worstFirst(plan.outcome.checks).flatMap((risk) => fixesFor(risk, stops, plan, nextDayNumber));
  const train = plan.missed ? skipsBefore(plan.missed.stop, stops, delay, nowMin) : [];
  const all = firstRisk(plan)?.kind === "fixed" ? [...train, ...closing] : [...closing.slice(0, train.length ? 2 : 3), ...train];
  return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i).slice(0, 3);
}

/** The stops to skip to be in time for a fixed one: the last before it, and one more when that is not enough. */
function skipsBefore(fixed: Stop, stops: Stop[], delay: number, nowMin: number | null): LateSuggestion[] {
  const out: (LateSuggestion & { kind: "skip" })[] = [];
  for (let i = 0; i < 2; i++) {
    const { missed } = shiftPlan(stops, delay, out, null, nowMin);
    if (!missed) break;
    const minutes = freedMinutes(stops, missed.before.id);
    out.push({ id: `skip-${missed.before.id}`, kind: "skip", stopId: missed.before.id, minutes, title: `Skip ${missed.before.place}`, why: `Wins back about ${fmtDuration(minutes)} before ${fixed.place} at ${fmtMinutes(minutesOf(fixed.time))}.` });
  }
  return out;
}

function fixesFor(risk: CutoffCheck, stops: Stop[], { kept }: ShiftPlan, nextDayNumber: number | null): LateSuggestion[] {
  const at = kept.findIndex((k) => k.stop.id === risk.stop.id);
  // After a train the day runs as planned, so time won back before it is no help there
  const before = kept[at].stays ? [] : kept.slice(0, at).flatMap((k) => (k.stays ? [] : [k.stop]));
  const missed = risk.buffer < 0;
  const move: LateSuggestion | null = nextDayNumber && !kept[at].fixed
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
