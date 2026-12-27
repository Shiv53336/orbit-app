import type { HeightProfile, TrackPoint } from "./types";

/**
 * Distance, climb and the height profile of a track.
 *
 * Climb is where apps disagree most. Recorded heights wobble by a few metres from point to point,
 * and adding up every wobble turns a flat lakeside walk into hundreds of metres of "climb". So
 * heights are first averaged over a stretch of trail (SMOOTH_M), and then a rise or fall counts
 * only once it passes CLIMB_STEP_M from the last turning point. Slow drift in a phone's GPS height
 * (tens of metres over a kilometre) still gets through: nothing in the file can tell it from a hill.
 */

/** Heights are averaged over this many metres of trail, centred on the point */
export const SMOOTH_M = 150;
/** A rise or fall smaller than this, measured from the last turning point, is not counted */
export const CLIMB_STEP_M = 5;

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Metres between two points along the ground (great circle; height is not included) */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Metres from the start at each point */
export function distances(points: { lat: number; lng: number }[]): number[] {
  const out = new Array<number>(points.length);
  let d = 0;
  for (let i = 0; i < points.length; i++) {
    if (i) d += metresBetween(points[i - 1], points[i]);
    out[i] = d;
  }
  return out;
}

/**
 * A height for every point: gaps are filled along the trail from the points on either side,
 * then everything is averaged over SMOOTH_M. null when fewer than two points carry a height.
 */
export function smoothHeights(points: TrackPoint[], d = distances(points), windowM = SMOOTH_M): number[] | null {
  const known: number[] = [];
  points.forEach((p, i) => {
    if (typeof p.ele === "number" && Number.isFinite(p.ele)) known.push(i);
  });
  if (known.length < 2) return null;
  const raw = new Array<number>(points.length);
  let k = 0;
  for (let i = 0; i < points.length; i++) {
    while (k < known.length - 1 && known[k + 1] <= i) k++;
    const a = known[k];
    const b = known[Math.min(k + 1, known.length - 1)];
    if (i <= a || a === b) raw[i] = points[i <= a ? a : b].ele!;
    else {
      const span = d[b] - d[a];
      const t = span > 0 ? (d[i] - d[a]) / span : 0;
      raw[i] = points[a].ele! + (points[b].ele! - points[a].ele!) * t;
    }
  }
  if (windowM <= 0) return raw;
  // Mean height over the stretch of trail within half a window either side, weighted by the
  // length of trail each point stands for (so a pause with fifty points in one spot counts once)
  const half = windowM / 2;
  const w = raw.map((_, i) => ((d[Math.min(i + 1, d.length - 1)] - d[Math.max(i - 1, 0)]) / 2) || 0.5);
  const out = new Array<number>(points.length);
  let lo = 0;
  let hi = 0;
  let sum = 0;
  let weight = 0;
  for (let i = 0; i < points.length; i++) {
    while (hi < points.length && d[hi] <= d[i] + half) {
      sum += raw[hi] * w[hi];
      weight += w[hi];
      hi++;
    }
    while (d[lo] < d[i] - half) {
      sum -= raw[lo] * w[lo];
      weight -= w[lo];
      lo++;
    }
    out[i] = weight > 0 ? sum / weight : raw[i];
  }
  return out;
}

/** Metres climbed and descended along a list of heights, ignoring wobbles under `step`. */
export function climbOf(h: number[], step = CLIMB_STEP_M): { up: number; down: number } {
  let up = 0;
  let down = 0;
  if (!h.length) return { up, down };
  let pivot = h[0];
  let dir = 0;
  let extreme = h[0];
  for (let i = 1; i < h.length; i++) {
    const v = h[i];
    if (dir >= 0 && v > extreme) extreme = v;
    else if (dir <= 0 && v < extreme) extreme = v;
    if (dir === 0) {
      if (Math.abs(v - pivot) >= step) {
        dir = v > pivot ? 1 : -1;
        extreme = v;
      }
    } else if (dir === 1 && extreme - v >= step) {
      up += extreme - pivot;
      pivot = extreme;
      dir = -1;
      extreme = v;
    } else if (dir === -1 && v - extreme >= step) {
      down += pivot - extreme;
      pivot = extreme;
      dir = 1;
      extreme = v;
    }
  }
  if (dir === 1) up += extreme - pivot;
  else if (dir === -1) down += pivot - extreme;
  return { up, down };
}

/** Speed under this (about 1 km/h) is standing still; a gap over this many minutes is a break */
const MOVING_MS = 0.3;
const BREAK_MIN = 5;

/** Minutes on the move, from the file's own times; undefined when it has none */
export function movingMinutes(points: TrackPoint[], d = distances(points)): number | undefined {
  let ms = 0;
  let timed = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1].time;
    const b = points[i].time;
    if (a === undefined || b === undefined || b <= a) continue;
    timed++;
    const dt = b - a;
    if (dt > BREAK_MIN * 60_000) continue;
    if ((d[i] - d[i - 1]) / (dt / 1000) >= MOVING_MS) ms += dt;
  }
  return timed ? Math.round(ms / 60_000) : undefined;
}

export interface TrackStats {
  /** Metres along the track */
  metres: number;
  /** Metres climbed and descended; undefined when the track has no heights */
  up?: number;
  down?: number;
  /** Highest and lowest smoothed height */
  high?: number;
  low?: number;
  minutes?: number;
}

export function trackStats(points: TrackPoint[]): TrackStats {
  const d = distances(points);
  const out: TrackStats = { metres: d[d.length - 1] ?? 0 };
  const h = smoothHeights(points, d);
  if (h) {
    const c = climbOf(h);
    out.up = Math.round(c.up);
    out.down = Math.round(c.down);
    out.high = Math.round(Math.max(...sample(h)));
    out.low = Math.round(Math.min(...sample(h)));
  }
  const minutes = movingMinutes(points, d);
  if (minutes !== undefined) out.minutes = minutes;
  return out;
}

/** Math.max(...) of a very long list overflows the call stack: reduce it first */
function sample(h: number[]): number[] {
  if (h.length < 5000) return h;
  let hi = -Infinity;
  let lo = Infinity;
  for (const v of h) {
    if (v > hi) hi = v;
    if (v < lo) lo = v;
  }
  return [hi, lo];
}

/** Keeps the points of a line (x, y) that matter to its shape: Douglas-Peucker, y within `tol`. */
export function keepShape(x: number[], y: number[], tol: number): number[] {
  const n = x.length;
  if (n <= 2) return Array.from({ length: n }, (_, i) => i);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const span = x[b] - x[a];
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = span > 0 ? (x[i] - x[a]) / span : 0;
      const off = Math.abs(y[i] - (y[a] + (y[b] - y[a]) * t));
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at >= 0 && worst > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
}

/**
 * The height profile of a track for the graph: smoothed heights against distance, thinned to
 * at most `maxPoints` (the tolerance grows until it fits). null when the track has no heights.
 */
export function profileOf(points: TrackPoint[], maxPoints = 160): HeightProfile | null {
  const d = distances(points);
  const h = smoothHeights(points, d);
  if (!h || d[d.length - 1] <= 0) return null;
  let tol = 2;
  let idx = keepShape(d, h, tol);
  while (idx.length > maxPoints) {
    tol *= 1.6;
    idx = keepShape(d, h, tol);
  }
  return { d: idx.map((i) => Math.round(d[i])), h: idx.map((i) => Math.round(h[i])) };
}

/** Height at `at` metres from the start, read off the profile */
export function heightAt(profile: HeightProfile, at: number): number {
  const { d, h } = profile;
  if (!d.length) return 0;
  if (at <= d[0]) return h[0];
  for (let i = 1; i < d.length; i++)
    if (at <= d[i]) {
      const span = d[i] - d[i - 1];
      return span > 0 ? h[i - 1] + ((h[i] - h[i - 1]) * (at - d[i - 1])) / span : h[i];
    }
  return h[h.length - 1];
}

/** Climb, descent, highest and lowest of a profile (a router's, or one read back from a saved day) */
export function profileStats(profile: HeightProfile): { metres: number; up: number; down: number; high: number; low: number; highAt: number } {
  const { d, h } = profile;
  const c = climbOf(h);
  let hi = 0;
  let lo = 0;
  h.forEach((v, i) => {
    if (v > h[hi]) hi = i;
    if (v < h[lo]) lo = i;
  });
  return { metres: d.length ? d[d.length - 1] - d[0] : 0, up: Math.round(c.up), down: Math.round(c.down), high: h[hi] ?? 0, low: h[lo] ?? 0, highAt: d[hi] ?? 0 };
}
