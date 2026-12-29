import { fmtMinutes, minutesOf, sortStops } from "../dates";
import { closingMin } from "../dayTimes";
import { legBetween } from "../geo";
import { ROUTER, type Router } from "../roads";
import { hhmm } from "../stopTime";
import type { LatLng, Stop } from "../types";
import { canRoute, matrixFor, type EngineOptions } from "./engine";
import { KIND_PHRASE, legKind } from "./kinds";
import { isRouted, type LegKind, type RoutedKind } from "./types";
import { going } from "../skipped";

/**
 * Does the day fit? Given a day's stops (planned time, how long the group stays) and the travel time
 * of each leg, this says how late the group reaches each stop, which legs take longer than the plan
 * allows, how far the day runs over, and whether another order of the stops would save time while
 * every fixed-time stop (a booked lunch, a train) stays where it is.
 *
 * Plain data plus the sentences to show. No screen code, no network in checkDay itself.
 */

/** Under this many minutes a difference is not worth a warning. */
export const NOTICE_MIN = 5;
/** A plan that says 1 h 35 min for a drive it gives 1 h 30 min to has only rounded its clock */
const OWN_ROUNDING_MIN = 10;
/** A new order is only suggested when it saves at least this much travel. */
export const MIN_SAVING_MIN = 10;
/** Every order is tried, which is quick up to this many movable stops (9! = 362,880 orders). */
export const MAX_MOVABLE = 9;

export interface TimingStop {
  id: string;
  name: string;
  /** Planned arrival, 24h "HH:mm" */
  time: string;
  /** Minutes the group stays. Not known: taken as none, so only travel that cannot fit is flagged. */
  stayMin?: number | null;
  /** The time cannot move: a new order keeps this stop in its place */
  fixed?: boolean;
  /** "HH:mm" the place closes: a new order never arrives after it */
  closesAt?: string | null;
}

export interface TimingLeg {
  /** Travel time to the next stop; null when Orbit does not know it */
  minutes: number | null;
  kind?: LegKind;
  /** The time is a guess (no route yet): the sentence says "About" */
  estimate?: boolean;
  /** The plan's own time for the way, which its clock times round: under 10 minutes too long is no news */
  own?: boolean;
}

export interface TimingOptions {
  /** Minutes since midnight to a clock time in the user's style. Default: the app's own (lib/dates.ts fmtMinutes); pass a 24-hour one where the app shows 24-hour times. */
  fmtClock?: (minutes: number) => string;
  /** Travel seconds between any two stops, by their index in `stops` (the route server's matrix). Without it no new order is suggested. */
  matrixSeconds?: (number | null)[][];
  /** The matrix is a guess: the suggestion says "about" */
  matrixEstimate?: boolean;
  /** The day's first and last stop keep their place (the hotel the day starts from, where the group sleeps). Default true. */
  keepEnds?: boolean;
}

export interface StopTiming {
  id: string;
  name: string;
  /** Minutes since midnight */
  plannedMin: number;
  arriveMin: number;
  leaveMin: number;
  stayMin: number;
  /** False when no stay length was given */
  stayKnown: boolean;
  lateMin: number;
  /** "2:20 PM": when the group really gets there */
  arriveText: string;
  /** "25 min late", or null when on time */
  lateText: string | null;
}

export interface LegTiming {
  fromId: string;
  toId: string;
  kind: LegKind;
  travelMin: number | null;
  /** What the plan leaves between leaving one stop and reaching the next */
  allowedMin: number;
  /** travelMin − allowedMin, never below 0 */
  overMin: number;
  tooLong: boolean;
  /** "35 min by road. You allowed 10 min." / "25 min by road" / null when the time is not known */
  text: string | null;
}

export interface OrderSuggestion {
  /** Stop ids in the suggested order */
  order: string[];
  /** New "HH:mm" for each stop whose time changes (fits lib/reorder.ts withTimes) */
  times: Record<string, string>;
  /** Minutes of travel saved */
  savedMin: number;
  /** How far the day runs over in the new order */
  overMin: number;
  estimate: boolean;
  /** "A quicker order for this day" */
  title: string;
  /** "Going to Jal Mahal second saves 40 minutes of driving. The day then runs 10 minutes over." */
  text: string;
}

export interface DayTiming {
  stops: StopTiming[];
  legs: LegTiming[];
  /** How late the group reaches the day's last stop */
  overMin: number;
  /** The latest the group is at any stop */
  worstLateMin: number;
  tooLongLegs: number;
  /** "This day runs 50 minutes over", or null when the day fits */
  headline: string | null;
  /** "Two drives are longer than the plan allows.", or null */
  detail: string | null;
  suggestion: OrderSuggestion | null;
}

// ---------- words ----------

/** "35 min", "1 h 30 min", "2 h" */
export function span(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** "50 minutes", "1 hour", "1 hour 20 minutes" */
export function spanWords(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hours = h ? `${h} ${h === 1 ? "hour" : "hours"}` : "";
  const mins = r || !h ? `${r} ${r === 1 ? "minute" : "minutes"}` : "";
  return [hours, mins].filter(Boolean).join(" ");
}

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

const onFoot = (k: LegKind) => k === "walk" || k === "hike";

/** "Two drives are longer than the plan allows." */
function tooLongSentence(kinds: LegKind[]): string | null {
  const n = kinds.length;
  if (!n) return null;
  const noun = kinds.every((k) => k === "drive") ? "drive" : kinds.every(onFoot) ? "walk" : "leg";
  return `${COUNT[n] ?? n} ${noun}${n === 1 ? " is" : "s are"} longer than the plan allows.`;
}

// ---------- the check ----------

const ceil5 = (m: number) => Math.ceil(m / 5) * 5;

export function checkDay(stops: TimingStop[], legs: TimingLeg[], opts: TimingOptions = {}): DayTiming {
  const clock = opts.fmtClock ?? fmtMinutes;
  const planned = stops.map((s) => minutesOf(s.time));
  const stay = stops.map((s) => Math.max(0, Math.round(s.stayMin ?? 0)));
  const outStops: StopTiming[] = [];
  const outLegs: LegTiming[] = [];
  let arrive = planned[0] ?? 0;
  stops.forEach((s, i) => {
    // The group does not run ahead of the plan: arriving early means starting on time
    const leave = Math.max(arrive, planned[i]) + stay[i];
    const late = Math.max(0, arrive - planned[i]);
    outStops.push({ id: s.id, name: s.name, plannedMin: planned[i], arriveMin: arrive, leaveMin: leave, stayMin: stay[i], stayKnown: s.stayMin != null, lateMin: late, arriveText: clock(arrive), lateText: late >= NOTICE_MIN ? `${span(late)} late` : null });
    const next = stops[i + 1];
    if (!next) return;
    const leg = legs[i] ?? { minutes: null };
    const kind = leg.kind ?? "drive";
    const travel = leg.minutes === null ? null : Math.max(0, Math.round(leg.minutes));
    const allowed = Math.max(0, planned[i + 1] - (planned[i] + stay[i]));
    const past = travel === null ? 0 : Math.max(0, travel - allowed);
    const over = leg.own && past < OWN_ROUNDING_MIN ? 0 : past;
    const tooLong = over >= NOTICE_MIN;
    const said = travel === null ? null : `${leg.estimate ? "About " : ""}${span(travel)} ${KIND_PHRASE[kind]}`;
    outLegs.push({ fromId: s.id, toId: next.id, kind, travelMin: travel, allowedMin: allowed, overMin: over, tooLong, text: said && tooLong ? `${said}. You allowed ${allowed ? span(allowed) : "no time"}.` : said });
    arrive = leave + (travel ?? 0) - (past - over);
  });
  const overMin = outStops.length ? outStops[outStops.length - 1].lateMin : 0;
  const worst = outStops.reduce((w, s) => (s.lateMin > w.lateMin ? s : w), outStops[0] ?? { lateMin: 0, name: "" });
  const long = outLegs.filter((l) => l.tooLong);
  const headline = overMin >= NOTICE_MIN ? `This day runs ${spanWords(overMin)} over` : worst.lateMin >= NOTICE_MIN ? `The group reaches ${worst.name} ${spanWords(worst.lateMin)} late` : null;
  const timing: DayTiming = { stops: outStops, legs: outLegs, overMin, worstLateMin: worst.lateMin, tooLongLegs: long.length, headline, detail: tooLongSentence(long.map((l) => l.kind)), suggestion: null };
  timing.suggestion = suggestOrder(stops, legs, timing, opts);
  return timing;
}

// ---------- a better order ----------

/**
 * Tries every order of the movable stops. Fixed-time stops, and by default the day's first and last
 * stop, keep their place and time. A new order is suggested only when it saves at least 10 minutes of
 * travel, makes no fixed stop later than it is now, does not make the day end later, and reaches
 * nothing after it closes. Moved stops start when the group arrives (rounded up to 5 minutes).
 */
export function suggestOrder(stops: TimingStop[], legs: TimingLeg[], now: DayTiming, opts: TimingOptions = {}): OrderSuggestion | null {
  const n = stops.length;
  const matrix = opts.matrixSeconds;
  if (!matrix || matrix.length !== n || n < 3) return null;
  const keepEnds = opts.keepEnds ?? true;
  const pinned = stops.map((s, i) => !!s.fixed || (keepEnds && (i === 0 || i === n - 1)));
  const movable = pinned.flatMap((p, i) => (p ? [] : [i]));
  if (movable.length < 2 || movable.length > MAX_MOVABLE) return null;

  const planned = now.stops.map((s) => s.plannedMin);
  const stay = now.stops.map((s) => s.stayMin);
  const closes = stops.map((s) => closingMin(s));
  /** Minutes from stop i to stop j: the day's own leg where they are neighbours today (it may be the organiser's time), else the matrix */
  const travel = (i: number, j: number): number | null => {
    if (j === i + 1 && legs[i] && legs[i].minutes !== null) return Math.round(legs[i].minutes!);
    const s = matrix[i]?.[j];
    return typeof s === "number" && Number.isFinite(s) ? Math.round(s / 60) : null;
  };
  let travelNow = 0;
  for (let i = 0; i < n - 1; i++) {
    const t = travel(i, i + 1);
    if (t === null) return null; // a leg nobody can time: no honest comparison
    travelNow += t;
  }
  const dayEnd = planned[n - 1];

  interface Best {
    order: number[];
    begin: number[];
    travel: number;
    over: number;
    late: number;
  }
  let best: Best | null = null;
  const order: number[] = [];
  const begin: number[] = [];
  const used = new Array<boolean>(n).fill(false);

  const place = (slot: number, idx: number, leaveBefore: number, from: number, travelled: number, late: number) => {
    // The day starts when it starts today, whichever stop comes first
    let arrive = planned[0];
    let total = travelled;
    if (slot > 0) {
      const t = travel(from, idx);
      if (t === null) return;
      arrive = leaveBefore + t;
      total += t;
    }
    if (closes[idx] !== null && arrive > closes[idx]!) return;
    let starts: number;
    let lateHere = 0;
    if (pinned[idx]) {
      lateHere = Math.max(0, arrive - planned[idx]);
      // never later at a booked lunch or a train than the plan already is
      if (lateHere > now.stops[idx].lateMin) return;
      starts = Math.max(arrive, planned[idx]);
    } else starts = slot === 0 ? arrive : ceil5(arrive);
    order[slot] = idx;
    begin[slot] = starts;
    if (slot === n - 1) {
      const over = Math.max(0, arrive - dayEnd);
      const cand: Best = { order: order.slice(), begin: begin.slice(), travel: total, over, late: late + lateHere };
      if (!best || cand.over < best.over || (cand.over === best.over && (cand.late < best.late || (cand.late === best.late && cand.travel < best.travel)))) best = cand;
      return;
    }
    fill(slot + 1, starts + stay[idx], idx, total, late + lateHere);
  };
  const fill = (slot: number, leaveBefore: number, from: number, travelled: number, late: number) => {
    if (pinned[slot]) return place(slot, slot, leaveBefore, from, travelled, late);
    for (const idx of movable) {
      if (used[idx]) continue;
      used[idx] = true;
      place(slot, idx, leaveBefore, from, travelled, late);
      used[idx] = false;
    }
  };
  fill(0, 0, -1, 0, 0);

  const found = best as Best | null;
  if (!found || found.order.every((idx, slot) => idx === slot)) return null;
  const saved = travelNow - found.travel;
  if (saved < MIN_SAVING_MIN || found.over > now.overMin) return null;

  const times: Record<string, string> = {};
  found.order.forEach((idx, slot) => {
    if (!pinned[idx] && found.begin[slot] !== planned[idx]) times[stops[idx].id] = hhmm(found.begin[slot]);
  });
  const estimate = !!opts.matrixEstimate || legs.some((l) => l.estimate);
  const kinds = legs.map((l) => l.kind ?? "drive");
  const what = kinds.every((k) => k === "drive") ? "driving" : kinds.every(onFoot) ? "walking" : "travel";
  const saves = `saves ${estimate ? "about " : ""}${spanWords(saved)} of ${what}`;
  const moved = singleMove(found.order);
  const first = moved !== null && moved.to < ORDINAL.length ? `Going to ${stops[moved.idx].name} ${ORDINAL[moved.to]} ${saves}.` : `Visiting ${found.order.map((i) => stops[i].name).join(", ")} in this order ${saves}.`;
  const then = found.over >= NOTICE_MIN ? ` The day then runs ${spanWords(found.over)} over.` : now.overMin >= NOTICE_MIN ? " The day then fits the plan." : "";
  return { order: found.order.map((i) => stops[i].id), times, savedMin: saved, overMin: found.over, estimate, title: "A quicker order for this day", text: first + then };
}

/** When the new order is the old one with a single stop moved: which stop, and to which place (0-based). A stop moved earlier is preferred. */
function singleMove(order: number[]): { idx: number; to: number } | null {
  const hits: { idx: number; to: number }[] = [];
  order.forEach((idx, to) => {
    const rest = order.filter((x) => x !== idx);
    if (rest.every((x, i) => i === 0 || rest[i - 1] < x)) hits.push({ idx, to });
  });
  return hits.find((h) => h.to < h.idx) ?? hits[0] ?? null;
}

// ---------- from a trip's stops ----------

export interface DayInput {
  stops: TimingStop[];
  legs: TimingLeg[];
  /** Each stop's pin, in the same order; null where a stop has none */
  points: (LatLng | null)[];
  /** The one way every leg of the day is travelled, when it is one a route server can time; else null */
  kind: RoutedKind | null;
}

/**
 * A day's stops as the timing check wants them. Stay lengths come from Stop.stayMin; a stop is fixed when
 * Stop.fixedTime says so, or when a flight, train or boat leaves from it or arrives at it. Leg times are
 * the app's own (lib/geo.ts legBetween): the organiser's time for the leg, a typed drive, the saved route,
 * else an estimate.
 */
export function dayInput(dayStops: Stop[], nameOf: (s: Stop) => string = (s) => s.place): DayInput {
  const sorted = sortStops(going(dayStops));
  const kinds = sorted.slice(0, -1).map((s, i) => legKind(s, sorted[i + 1]));
  const stops = sorted.map((s, i): TimingStop => {
    const byPlan = (k: LegKind | undefined) => !!k && !isRouted(k);
    return { id: s.id, name: nameOf(s), time: s.time, stayMin: s.stayMin ?? null, fixed: s.fixedTime ?? (byPlan(kinds[i - 1]) || byPlan(kinds[i])), closesAt: s.closesAt ?? null };
  });
  const legs = kinds.map((kind, i): TimingLeg => {
    const leg = legBetween(sorted[i], sorted[i + 1]);
    return { minutes: leg && !leg.suspect && leg.minutes > 0 ? leg.minutes : null, kind, estimate: !!leg?.estimated && !leg.timeTyped, ...(leg?.timeTyped ? { own: true } : {}) };
  });
  const one = kinds.length && kinds.every((k) => k === kinds[0]) && isRouted(kinds[0]) ? (kinds[0] as RoutedKind) : null;
  return { stops, legs, points: sorted.map((s) => s.coords ?? null), kind: one };
}

/**
 * The whole check for a trip's day. It asks the route server for its matrix (one request) only when a new
 * order is possible: at least two movable stops, every stop pinned, one way of travelling, and a server
 * that can time it. Without a matrix the check still runs; there is just no suggested order.
 */
export async function dayTiming(dayStops: Stop[], opts: TimingOptions & EngineOptions & { router?: Router; nameOf?: (s: Stop) => string } = {}): Promise<DayTiming> {
  const input = dayInput(dayStops, opts.nameOf);
  const router = opts.router ?? ROUTER;
  const n = input.stops.length;
  const keepEnds = opts.keepEnds ?? true;
  const movable = input.stops.filter((s, i) => !s.fixed && !(keepEnds && (i === 0 || i === n - 1))).length;
  let matrixSeconds = opts.matrixSeconds;
  if (!matrixSeconds && input.kind && movable >= 2 && movable <= MAX_MOVABLE && input.points.every(Boolean) && canRoute(input.kind, router)) {
    const m = await matrixFor(input.points as LatLng[], input.kind, router, opts);
    if (m.ok) matrixSeconds = m.seconds;
  }
  return checkDay(input.stops, input.legs, { ...opts, matrixSeconds });
}
