import { clock, closesTooSoon, closingMin, fitDay, lastArrival, visitMin } from "./dayTimes";
import { fmtDuration, fmtMinutes, minutesOf } from "./dates";
import { dueAt, isRide, keepsTimeBefore, RIDES } from "./fixedTime";
import { legBetween } from "./geo";
import type { LateFix, LateSuggestion } from "./late/fix";
import { isRoadMode, legMode, travelChip } from "./travel";
import { comeIndex, untilOf } from "./tripClock";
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

/** The doors are shut by the time the group gets there. At the very minute they close it is too late as well. */
export const shutBy = (c: Pick<CutoffCheck, "buffer">): boolean => c.buffer <= 0;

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
export const worstFirst = (checks: CutoffCheck[]): CutoffCheck[] => checks.filter(atRisk).sort((a, b) => Number(!shutBy(a)) - Number(!shutBy(b)) || a.spare - b.spare);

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

/** A pin farther than this from the stop before is where the train goes, not where it leaves from */
const TO_STATION_KM = 60;

/**
 * Minutes from one stop to the next by road or on foot; null when the plan can't say. For a train or a flight this is
 * the way to where it leaves from: "Train to Agra" pinned in Agra tells how long the ride is, not how far the station is.
 */
export function wayTo(from: Stop, to: Stop): number | null {
  if (to.leg?.at === "to") return null;
  if (isRide(to)) {
    // Its name, and its tag on the stop before, say how the group travels after the station
    const tagged = travelChip(from.chips);
    const leg = legBetween({ ...from, chips: tagged && RIDES.includes(tagged.mode) ? [] : from.chips }, { ...to, place: "", placeEn: undefined });
    return leg && !leg.suspect && (to.leg || leg.km <= TO_STATION_KM) ? leg.minutes : null;
  }
  const mode = legMode(from, to);
  const leg = isRoadMode(mode) || mode === "walk" ? legBetween(from, to) : null;
  return leg && !leg.suspect ? leg.minutes : null;
}

/** When a group that gets to `last` at `at` is at the fixed stop after it: its stay there, then the way, when that is known. */
const reachFixed = (last: Stop, at: number, fixed: Stop, lessStay = 0): number => at + Math.max(0, visitMin(last) - lessStay) + (wayTo(last, fixed) ?? 0);

/**
 * The latest the group can be at the first remaining stop and still be done everywhere before it closes, and be in
 * time for a stop that does not wait (`fixed`: that is the tighter of the two). Its planned time plus the smallest
 * time to spare; null when nothing on the day sets a limit. What comes after a fixed stop runs as planned anyway.
 */
export function latestSafeExit(stops: Stop[]): { minutes: number; bottleneck: Stop; fixed: boolean } | null {
  const rest = remaining(stops);
  const hold = rest.findIndex((s, i) => keepsTimeBefore(s, rest[i + 1]));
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

  const missed = checks.filter(shutBy);
  const tight = checks.filter((c) => !shutBy(c) && atRisk(c));
  if (missed.length) {
    const c = missed[0];
    const move = nextDayNumber ? ` Move it to Day ${nextDayNumber} or cut a halt before it.` : " Cut a halt before it or skip it.";
    return {
      level: "red",
      title: `Cutoff risk · ${c.stop.place}`,
      detail: `It closes at ${fmtMinutes(c.closes)} but you'd reach ~${fmtMinutes(c.eta)} (${c.buffer < 0 ? `${fmtDuration(-c.buffer)} too late` : "just too late"}).${move}`,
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

export type { LateFix, LateSuggestion };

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
  /** Today: the stop the group is at. Its time has come, and it keeps it. */
  at: Stop | null;
  /** The delay asked for is less than how late the group is already: the times start from the clock instead */
  raised: boolean;
  /** The fixed stop still ahead: what comes before it moves, and from there on the day runs as planned */
  hold: Stop | null;
  /** The group may not be there in time: `before` is the last stop on the way to it, null when it is on its way already */
  missed: { stop: Stop; before: Stop | null } | null;
  /** Nobody knows how long the way to `hold` takes, so it can't be said to fit: the minutes there are for it */
  unsure: { stop: Stop; left: number } | null;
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
 *
 * A train does not wait: it keeps its time, and so does the rest of the day after it. The stops before it still move,
 * but never to its time or past it.
 *
 * With `nowMin` (today) nobody is ever told a time that has passed. A stop whose time has come is where the group is,
 * or where it is still going: it moves only when the delay puts it in the future (at 10:47, "1 hour late" makes a
 * 10:00 bus 11:00, but "15 min late" is about what comes after it), and what comes after is no earlier than now and
 * the way there. `stops` is the whole day, ticked stops too: they say where the group is.
 */
export function shiftPlan(stops: Stop[], delay: number, fixes: LateFix[], nextDayNumber: number | null, nowMin: number | null = null): ShiftPlan {
  const come = nowMin === null ? -1 : comeIndex(stops, nowMin);
  const here = come >= 0 && !stops[come].done ? stops[come] : null;
  if (nowMin !== null && here && !keepsTimeBefore(here, stops[come + 1]) && !fixes.some((f) => f.stopId === here.id && f.kind !== "shorten")) {
    const onTheWay = come > 0 ? (wayTo(stops[come - 1], here) ?? 0) : 0;
    if (minutesOf(here.time) + delay >= nowMin + onTheWay) {
      const plan = shifted(stops, delay, fixes, nextDayNumber, nowMin, come, false);
      // Squeezed in before a train or the end of the day it may land in the past after all
      if (plan.kept.every((k) => k.stays || k.eta >= nowMin)) return plan;
    }
  }
  return shifted(stops, delay, fixes, nextDayNumber, nowMin, come, true);
}

/** `come`: the last stop whose time has come, -1 for none. `stands`: the group is there, so it keeps its time. */
function shifted(stops: Stop[], delay: number, fixes: LateFix[], nextDayNumber: number | null, nowMin: number | null, come: number, stands: boolean): ShiftPlan {
  const kept: ShiftedStop[] = [];
  const skipped: Stop[] = [];
  const moved: { stop: Stop; toDay: number }[] = [];
  let back = 0;
  let raised = false;
  let at: Stop | null = null;
  let hold: Stop | null = null;
  let missed: ShiftPlan["missed"] = null;
  let unsure: ShiftPlan["unsure"] = null;
  let before: { stop: Stop; eta: number; lessStay: number } | null = null;
  /** Where the group is, or was last */
  let from: Stop | null = come >= 0 ? stops[come] : null;
  stops.forEach((s, i) => {
    if (s.done) return void (i > come && (from = s));
    // What nobody ticked before the stop the group is at is behind it
    if (i < come) return;
    const fix = fixes.find((f) => f.stopId === s.id);
    if (fix?.kind === "skip" || fix?.kind === "move") {
      if (fix.kind === "skip") skipped.push(s);
      else moved.push({ stop: s, toDay: fix.toDay });
      back += fix.minutes;
      return;
    }
    const planned = minutesOf(s.time);
    const fixed = keepsTimeBefore(s, stops[i + 1]);
    if (i === come && stands) {
      at = s;
      kept.push({ stop: s, eta: planned, fixed, stays: true });
      return;
    }
    if (hold || fixed) {
      if (!hold) {
        hold = s;
        const due = dueAt(s);
        if (before) {
          // As planned it was the organiser's to judge; only a delay makes it a risk
          if (before.eta > minutesOf(before.stop.time) && reachFixed(before.stop, before.eta, s, before.lessStay) > due) missed = { stop: s, before: before.stop };
          else if (wayTo(before.stop, s) === null) unsure = { stop: s, left: due - reachFixed(before.stop, before.eta, s, before.lessStay) };
        } else if (nowMin !== null) {
          const way = from && wayTo(from, s);
          if (nowMin + (way ?? 0) > due) missed = { stop: s, before: null };
          else if (way === null) unsure = { stop: s, left: due - nowMin };
        }
      }
      kept.push({ stop: s, eta: planned, fixed, stays: true });
      return;
    }
    let eta = planned + Math.max(0, delay - back);
    if (nowMin !== null && !before && i > come) {
      const soonest = nowMin + (from ? (wayTo(from, s) ?? 0) : 0);
      if (soonest > eta) {
        raised = true;
        eta = soonest;
        back = delay - (eta - planned);
      }
    }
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
  const outcome = delayOutcome(
    kept.filter((k) => k.stop !== at).map((k) => ({ ...k.stop, time: clock(k.eta) })),
    0,
    nextDayNumber,
  );
  // delayOutcome saw the shifted times as the plan; say the real delay where its wording mentions one
  if (outcome.title === "No hard cutoffs") outcome.detail = `None of today's remaining stops has a closing time, so a ${fmtDuration(delay)} delay only pushes the day later.`;
  return { kept, skipped, moved, outcome, at, raised, hold, missed, unsure };
}

/** A new time that has gone by while the sheet was open */
export const timePassed = (plan: Pick<ShiftPlan, "kept">, nowMin: number): boolean => plan.kept.some((k) => !k.stays && k.eta < nowMin);

/** The minutes to choose from. The last three are only for a group that is more than an hour behind. */
const ROUND = [15, 30, 60, 90, 120, 180, 240];
/** Nobody waits longer than this for a stop to begin: after that its time has come and the group is there */
const WAIT_MAX = 90;

/** Whether the day can move by this much: something moves, nothing starts in the past or before its time, and it still fits before midnight. */
export function canShift(plan: ShiftPlan): boolean {
  const free = plan.kept.filter((k) => !k.stays);
  const later = free.filter((k) => k.eta > minutesOf(k.stop.time));
  // Right before a train a stop may have nowhere to go; anywhere else, one that can't move later means the day is too full
  return !plan.raised && later.length > 0 && (!!plan.hold || later.length === free.length);
}

/**
 * The delays to offer, the shortest first: how late the group is now (`late`), how long the stop it waits for is
 * overdue, and round ones. Never less than how late it really is, and none the day has no room for.
 */
export function lateChoices(stops: Stop[], late: number, nowMin: number, round: number[] = ROUND): number[] {
  const at = comeIndex(stops, nowMin);
  const come = stops[at];
  const over = come && !come.done && !keepsTimeBefore(come, stops[at + 1]) ? Math.ceil((nowMin - minutesOf(come.time)) / 5) * 5 : 0;
  const can = (m: number) => m > 0 && m >= late && canShift(shiftPlan(stops, m, [], null, nowMin));
  const own = [late, over <= WAIT_MAX ? over : 0].filter(can);
  // A few minutes more than Orbit's own number is no choice of its own
  const far = Math.max(0, ...own) > 60 ? Math.max(...own) + 15 : 0;
  const all = [...new Set([...own, ...round.filter((m) => (far ? m >= far : m <= 90) && can(m))])];
  // Room for four on a phone: the round ones give way, the longest first
  while (all.length > 4) all.splice(all.lastIndexOf(all.filter((m) => !own.includes(m)).at(-1) ?? all[all.length - 1]), 1);
  return all.sort((a, b) => a - b);
}

/** The one chosen to start with: how late the group is, else half an hour, else the first there is */
export const firstChoice = (options: number[], late: number): number => [late, 30].find((m) => options.includes(m)) ?? options[0] ?? 0;

/** What Running late names over the list, and what its first suggestion is about */
export type LateRisk = { kind: "closing"; check: CutoffCheck } | { kind: "fixed"; stop: Stop; before: Stop | null };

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
export function ruleSuggestions(stops: Stop[], delay: number, nextDayNumber: number | null, nowMin: number | null = null, name: (s: Stop) => string = (s) => s.place): LateSuggestion[] {
  const plan = shiftPlan(stops, delay, [], nextDayNumber, nowMin);
  const closing = worstFirst(plan.outcome.checks).flatMap((risk) => fixesFor(risk, stops, plan, nextDayNumber, name));
  const train = plan.missed ? skipsBefore(plan.missed.stop, stops, delay, nowMin, name) : [];
  const all = firstRisk(plan)?.kind === "fixed" ? [...train, ...closing] : [...closing.slice(0, train.length ? 2 : 3), ...train];
  return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i).slice(0, 3);
}

/** Setting off, getting there and checking in: the day can't go on without them, and there is no time to win back at them */
const NOT_SKIPPED = /^(?:(?:early|late|morning|evening|after \p{L}+,?)\s+)?(?:leave|leaving|depart\p{L}*|set(?:ting)?\s+(?:off|out)|start|starting|drive|driving|head|heading|proceed|to|go|going|travel|travell?ing|transfer|reach|reaching|arrive|arriving|arrival|return|returning|back|pick[\s-]?up|drop)(?=\s|$|[,:])|\bcheck[\s-]?(?:in|out)\b/iu;
/** Whether leaving this stop out is something a group can do: not a train, and not the way there (`placeEn`: a plan in another language) */
export const canSkip = (s: Pick<Stop, "place" | "placeEn" | "leg" | "chips">): boolean => !isRide(s) && !NOT_SKIPPED.test((s.placeEn || s.place).trim());

/** The stops to skip to be in time for a fixed one: the last before it, and one more when that is not enough. */
function skipsBefore(fixed: Stop, stops: Stop[], delay: number, nowMin: number | null, name: (s: Stop) => string): LateSuggestion[] {
  const out: (LateSuggestion & { kind: "skip" })[] = [];
  for (let i = 0; i < 2; i++) {
    const { missed } = shiftPlan(stops, delay, out, null, nowMin);
    if (!missed?.before || !canSkip(missed.before)) break;
    const minutes = freedMinutes(stops, missed.before.id);
    out.push({ id: `skip-${missed.before.id}`, kind: "skip", stopId: missed.before.id, minutes, title: `Skip ${name(missed.before)}`, why: `Wins back about ${fmtDuration(minutes)} before ${name(fixed)} at ${fmtMinutes(minutesOf(fixed.time))}.` });
  }
  return out;
}

function fixesFor(risk: CutoffCheck, stops: Stop[], { kept }: ShiftPlan, nextDayNumber: number | null, name: (s: Stop) => string): LateSuggestion[] {
  const at = kept.findIndex((k) => k.stop.id === risk.stop.id);
  // After a train the day runs as planned, so time won back before it is no help there. Nobody spends less time at a train.
  const before = kept[at].stays ? [] : kept.slice(0, at).flatMap((k) => (k.stays || !canSkip(k.stop) ? [] : [k.stop]));
  const missed = shutBy(risk);
  const move: LateSuggestion | null = nextDayNumber && !kept[at].fixed
    ? {
        id: `move-${risk.stop.id}`,
        kind: "move",
        stopId: risk.stop.id,
        toDay: nextDayNumber,
        minutes: freedMinutes(stops, risk.stop.id),
        title: `Move ${name(risk.stop)} to Day ${nextDayNumber}`,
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
        title: `Skip ${name(halt)}`,
        why: `Wins back about ${fmtDuration(freedMinutes(stops, halt.id))} before ${name(risk.stop)} closes.`,
      }
    : null;
  const lastBefore = before[before.length - 1];
  const shorten: LateSuggestion | null =
    lastBefore && lastBefore.id !== halt?.id
      ? { id: `shorten-${lastBefore.id}`, kind: "shorten", stopId: lastBefore.id, minutes: 30, title: `Spend 30 min less at ${name(lastBefore)}`, why: `Gives ${name(risk.stop)} 30 more minutes.` }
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

/** No more than this left at a stop the group is at, and its closing time is worth saying */
const CLOSES_SOON = 60;

/**
 * What a ticket says about the stop the group is at or goes to next, on Home, on the Plan and on an agency's Home alike.
 * Only the clock says its time has come, so it never says that the group is there. `over`: it has
 * most likely moved on, or the stop is an earlier one still open (`earlier`), so the ticket asks. `closes`: the closing time is worth a line.
 */
export function ticketSays(stop: Pick<Stop, "time" | "closesAt" | "stayMin" | "done">, here: boolean, nowMin: number, canEdit: boolean, earlier = false): { over: boolean; closes: boolean; kick: string } {
  const over = canEdit && (earlier || (here && probablyOver(stop, nowMin)));
  const closing = closingMin(stop);
  const closes = closing !== null && !over && (nowMin < minutesOf(stop.time) ? closesTooSoon(stop) : closing - nowMin <= CLOSES_SOON);
  return { over, closes, kick: over ? "Done with this stop?" : here ? "Planned for now" : "Next stop" };
}

/**
 * Today's stops as Running late should see them: a stop whose time has come and which the group has most
 * likely already left (probablyOver) counts as done, ticked or not. Few groups tick every stop. At 3 pm an
 * unticked 09:00 temple was still "ahead": it was shifted with the rest, raised a missed-closing warning and
 * sent the group a notification about a place they had left hours ago.
 */
export function aheadNow(stops: Stop[], nowMin: number): Stop[] {
  const until = untilOf(stops, nowMin);
  return stops.map((s) => (until(s) <= 0 && probablyOver(s, nowMin) ? { ...s, done: true } : s));
}
