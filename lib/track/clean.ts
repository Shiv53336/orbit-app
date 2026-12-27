import { distances, keepShape, metresBetween } from "./stats";
import type { TrackPoint } from "./types";

/**
 * Cleaning a recorded track before it is measured and saved: wild points out, then thinned to a
 * size that fits in the trip.
 */

/** Faster than this between two timed points (250 km/h) is a GPS jump, not travel */
export const MAX_SPEED_MS = 70;
/** Without times: a point that leaps at least this far out and straight back is a jump */
export const SPIKE_MIN_M = 150;
/** Heights outside this range are not on Earth's trails */
const MIN_ELE = -450;
const MAX_ELE = 8900;

const valid = (p: TrackPoint) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0);

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Drops points that cannot be real: off the globe, "0, 0" (a GPS with no fix), repeats of the
 * same spot, impossible speeds, and single points that leap away and straight back. Heights that
 * are not possible, or that jump 80 m for one point and come back, are blanked (the neighbours
 * fill them in). Returns the points kept and how many were dropped.
 */
export function dropWild(points: TrackPoint[]): { points: TrackPoint[]; dropped: number } {
  const ok = points.filter(valid).map((p) => (p.ele !== undefined && (!Number.isFinite(p.ele) || p.ele < MIN_ELE || p.ele > MAX_ELE) ? { ...p, ele: undefined } : p));
  // The usual step between points sets what counts as a leap for this recording
  const steps: number[] = [];
  for (let i = 1; i < ok.length && steps.length < 2000; i++) steps.push(metresBetween(ok[i - 1], ok[i]));
  const leap = Math.max(SPIKE_MIN_M, 12 * median(steps));

  const kept: TrackPoint[] = [];
  /** Points dropped in a row for speed: after a few, the recording really is somewhere else (it was paused and moved) */
  let run = 0;
  for (let i = 0; i < ok.length; i++) {
    const p = ok[i];
    const prev = kept[kept.length - 1];
    if (!prev) {
      kept.push(p);
      continue;
    }
    const d = metresBetween(prev, p);
    if (d === 0 && (p.ele === undefined || p.ele === prev.ele)) continue;
    if (prev.time !== undefined && p.time !== undefined) {
      const dt = (p.time - prev.time) / 1000;
      if (dt < 0) continue; // a clock that went backwards
      if (d > 30 && d / Math.max(dt, 1) > MAX_SPEED_MS && ++run < 5) continue;
    }
    run = 0;
    const next = ok[i + 1];
    if (next && d > leap) {
      const back = metresBetween(p, next);
      // Out and straight back: the points either side are close to each other, this one is far from both
      if (back > leap && metresBetween(prev, next) < 0.5 * Math.min(d, back)) continue;
    }
    kept.push(p);
  }
  // One-point height spikes
  for (let i = 1; i < kept.length - 1; i++) {
    const a = kept[i - 1].ele;
    const b = kept[i].ele;
    const c = kept[i + 1].ele;
    if (a === undefined || b === undefined || c === undefined) continue;
    if (Math.abs(b - a) > 80 && Math.abs(b - c) > 80 && Math.abs(a - c) < 40) kept[i] = { ...kept[i], ele: undefined };
  }
  return { points: kept, dropped: points.length - kept.length };
}

/** The line is kept within this many metres of the recording */
export const TOLERANCE_M = 10;
/** A day keeps at most this many points; the tolerance grows until it fits */
export const MAX_DAY_POINTS = 250;
/** Heights are kept within this many metres of the smoothed profile */
export const ELE_TOLERANCE_M = 8;

/** Which points to keep so the line stays within `tolM` metres of the original (Douglas-Peucker on the ground) */
function keepLine(points: TrackPoint[], tolM: number): number[] {
  const n = points.length;
  if (n <= 2) return points.map((_, i) => i);
  // Flat metres around the middle of the track: exact enough for a day's walk or drive
  const lat0 = points[Math.floor(n / 2)].lat;
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110_574;
  const x = points.map((p) => p.lng * kx);
  const y = points.map((p) => p.lat * ky);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  const tol2 = tolM * tolM;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    const len2 = dx * dx + dy * dy;
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      let t = len2 ? ((x[i] - x[a]) * dx + (y[i] - y[a]) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = x[a] + t * dx - x[i];
      const ey = y[a] + t * dy - y[i];
      const off = ex * ex + ey * ey;
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at >= 0 && worst > tol2) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
}

/** Side-to-side GPS wobble under this many metres is taken out before distance is measured */
export const JITTER_M = 3;

/**
 * Metres along a recording. A phone's GPS wobbles a metre or two at every point, and adding up
 * every wobble makes a walk 3 to 6 % longer than it was. So the distance is measured along the line
 * with wobbles under JITTER_M removed; real bends (a switchback is far wider) stay in.
 */
export function measuredMetres(points: TrackPoint[]): number {
  const kept = keepLine(points, JITTER_M).map((i) => points[i]);
  const d = distances(kept);
  return d[d.length - 1] ?? 0;
}

export interface Thinned {
  /** Indexes into the points given, rising */
  keep: number[];
  /** The tolerance that was needed, in metres on the ground */
  toleranceM: number;
}

/**
 * Thins a track to at most `maxPoints`. A point is kept when dropping it would move the line more
 * than the tolerance on the ground, or (given heights) move the height profile more than the
 * height tolerance, so a pass on a straight trail is not flattened. Both tolerances grow together
 * until the day fits.
 */
export function thin(points: TrackPoint[], heights: number[] | null, toleranceM = TOLERANCE_M, maxPoints = MAX_DAY_POINTS): Thinned {
  const d = heights ? distances(points) : null;
  let tol = toleranceM;
  let grow = 1;
  for (;;) {
    const set = new Set(keepLine(points, tol));
    if (heights && d) for (const i of keepShape(d, heights, ELE_TOLERANCE_M * grow)) set.add(i);
    if (set.size <= Math.max(2, maxPoints) || tol > 5000) return { keep: [...set].sort((a, b) => a - b), toleranceM: Math.round(tol) };
    tol *= 1.4;
    grow *= 1.4;
  }
}
