import { decodePolyline, encodePolyline } from "../roads";
import { dropWild, measuredMetres, thin, MAX_DAY_POINTS, TOLERANCE_M } from "./clean";
import { distances, metresBetween, smoothHeights, trackStats } from "./stats";
import type { DayTrack, HeightProfile, TrackPoint } from "./types";

/**
 * A day's track to and from the small form saved on the day. The line is the same encoded
 * polyline the road routes use; heights are whole metres, each stored as its difference from the
 * one before (one character for most trail points).
 */

/** Whole numbers as differences, in the polyline's own signed 5-bit alphabet */
export function encodeHeights(heights: number[]): string {
  let out = "";
  let prev = 0;
  for (const h of heights) {
    const v = Math.round(h);
    const delta = v - prev;
    prev = v;
    let n = delta < 0 ? ~(delta << 1) : delta << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    out += String.fromCharCode(n + 63);
  }
  return out;
}

export function decodeHeights(s: string): number[] {
  const out: number[] = [];
  let i = 0;
  let value = 0;
  while (i < s.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < s.length);
    value += result & 1 ? ~(result >> 1) : result >> 1;
    out.push(value);
  }
  return out;
}

export interface Packed {
  track: DayTrack;
  /** Wild points left out */
  dropped: number;
  /** How close the saved line stays to the recording, in metres */
  toleranceM: number;
  /** Points in the recording and in the saved copy */
  from: number;
  to: number;
}

const short = (name: string) => name.replace(/^.*[\\/]/, "").trim().slice(0, 40);

/**
 * One day's recorded points to what is saved on the day: wild points dropped, distance and climb
 * measured on the full recording (distance with GPS wobble taken out), then thinned. null when fewer than two good points are left.
 */
export function packDay(points: TrackPoint[], opts: { src?: string; toleranceM?: number; maxPoints?: number } = {}): Packed | null {
  const { points: good, dropped } = dropWild(points);
  if (good.length < 2) return null;
  const stats = trackStats(good);
  const metres = measuredMetres(good);
  if (metres < 1) return null;
  const heights = smoothHeights(good, distances(good));
  const { keep, toleranceM } = thin(good, heights, opts.toleranceM ?? TOLERANCE_M, opts.maxPoints ?? MAX_DAY_POINTS);
  const km = metres / 1000;
  const track: DayTrack = {
    line: encodePolyline(keep.map((i) => good[i])),
    km: km >= 100 ? Math.round(km) : Math.round(km * 10) / 10,
  };
  if (heights) {
    track.ele = encodeHeights(keep.map((i) => heights[i]));
    track.up = stats.up ?? 0;
    track.down = stats.down ?? 0;
  }
  if (stats.minutes) track.minutes = stats.minutes;
  if (opts.src && short(opts.src)) track.src = short(opts.src);
  return { track, dropped, toleranceM, from: points.length, to: keep.length };
}

/** The saved day back as points (with heights when it has them) */
export function pointsOf(track: Pick<DayTrack, "line" | "ele">): TrackPoint[] {
  const line = decodePolyline(track.line);
  const ele = track.ele ? decodeHeights(track.ele) : null;
  return line.map((p, i) => (ele && ele[i] !== undefined ? { lat: p.lat, lng: p.lng, ele: ele[i] } : { lat: p.lat, lng: p.lng }));
}

/** The saved day's height profile for the graph; null when it has no heights */
export function profileOfTrack(track: Pick<DayTrack, "line" | "ele">): HeightProfile | null {
  if (!track.ele) return null;
  const pts = pointsOf(track);
  if (pts.length < 2) return null;
  // Already smoothed and thinned when it was saved: use it as it is
  return { d: distances(pts).map(Math.round), h: pts.map((p) => p.ele ?? 0) };
}

/** Where `metres` along the saved track is on the map (for a marker that follows the graph) */
export function pointAlong(points: { lat: number; lng: number }[], metres: number): { lat: number; lng: number } | null {
  if (!points.length) return null;
  const d = distances(points);
  if (metres <= 0) return points[0];
  for (let i = 1; i < points.length; i++)
    if (metres <= d[i]) {
      const span = d[i] - d[i - 1];
      const t = span > 0 ? (metres - d[i - 1]) / span : 0;
      return { lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * t, lng: points[i - 1].lng + (points[i].lng - points[i - 1].lng) * t };
    }
  return points[points.length - 1];
}

/**
 * Where named places sit along a track, in metres from its start: each place takes the first
 * point of the track that comes within `withinM` of it. Places the track never passes are left out.
 * Feed the result to the height graph (its `places`) or use it for "next: Monjo, 2.4 km".
 */
export function placesAlong(points: { lat: number; lng: number }[], places: { name: string; lat: number; lng: number }[], withinM = 400): { d: number; name: string }[] {
  const d = distances(points);
  const out: { d: number; name: string }[] = [];
  let from = 0;
  for (const place of places) {
    let best = -1;
    let bestD = withinM;
    for (let i = from; i < points.length; i++) {
      const m = metresBetween(points[i], place);
      if (m <= bestD) {
        bestD = m;
        best = i;
      } else if (best >= 0 && m > withinM) break; // this pass is over
    }
    if (best < 0) continue;
    out.push({ d: Math.round(d[best]), name: place.name });
    from = best;
  }
  return out;
}
