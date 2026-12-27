import { sortStops } from "../dates";
import { haversineKm } from "../geo";
import { decodePolyline, roadFor } from "../roads";
import { legMode } from "../travel";
import type { Day, Destination, LatLng, Stop } from "../types";
import type { Box } from "./types";

/**
 * Which part of the world a trip's saved map must cover, how deep it may zoom, and about how big the
 * file will be. All of it is plain arithmetic on the plan: nothing here touches the network or the phone.
 *
 * The area is a list of boxes:
 *  - every stop with a map location, plus a margin (the streets around the hotel, the temple, the gate),
 *  - a trek leg ("Trek to Phakding", a Walk chip): the corridor between the two stops, wide, because a
 *    trail wanders off the straight line,
 *  - a drive with a saved road: a narrow corridor along that road.
 * Flights, trains, boats and drives without a saved road add nothing: only their two ends are kept.
 */
export const STOP_MARGIN_KM = 5;
export const PLACE_MARGIN_KM = 8;
export const ROAD_MARGIN_KM = 1.5;
/** A trek corridor is a quarter of the leg wide on each side, within these limits */
export const TREK_MARGIN_KM = { min: 2, max: 6, share: 0.25 };
/** A corridor is cut into boxes about this long, so a diagonal leg doesn't become one huge square */
const CORRIDOR_STEP_KM = 6;
/** Boxes are rounded outwards to this many degrees (about 1 km): a pin nudged a few metres asks for the same map */
const GRID = 0.01;
/** The pack server refuses more boxes than this; neighbours are joined to stay under it */
export const MAX_BOXES = 120;

const KM_PER_DEG = 111.32;

export function boxAround(p: LatLng, km: number): Box {
  const dLat = km / KM_PER_DEG;
  const dLng = km / (KM_PER_DEG * Math.max(0.1, Math.cos((p.lat * Math.PI) / 180)));
  return [p.lng - dLng, p.lat - dLat, p.lng + dLng, p.lat + dLat];
}

const join = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const holds = (outer: Box, inner: Box) => outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
const snap = (b: Box): Box => {
  const r = (n: number) => +n.toFixed(2);
  return [r(Math.floor(b[0] / GRID) * GRID), r(Math.max(-85, Math.floor(b[1] / GRID) * GRID)), r(Math.ceil(b[2] / GRID) * GRID), r(Math.min(85, Math.ceil(b[3] / GRID) * GRID))];
};

/** Boxes along a line: one per stretch of about CORRIDOR_STEP_KM, each widened by `marginKm`. */
export function corridor(line: LatLng[], marginKm: number): Box[] {
  const out: Box[] = [];
  let box: Box | null = null;
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    const here = boxAround(p, marginKm);
    box = box ? join(box, here) : here;
    if (i > 0) run += haversineKm(line[i - 1], p);
    if (run >= CORRIDOR_STEP_KM || i === line.length - 1) {
      out.push(box);
      box = i === line.length - 1 ? null : here;
      run = 0;
    }
  }
  return out;
}

/** Points every `stepKm` on the straight line from a to b, ends included. */
function between(a: LatLng, b: LatLng, stepKm: number): LatLng[] {
  const n = Math.max(1, Math.ceil(haversineKm(a, b) / stepKm));
  return Array.from({ length: n + 1 }, (_, i) => ({ lat: a.lat + ((b.lat - a.lat) * i) / n, lng: a.lng + ((b.lng - a.lng) * i) / n }));
}

/** Drops boxes that lie inside another, then joins the closest neighbours until at most `max` are left. */
export function tidy(boxes: Box[], max = MAX_BOXES): Box[] {
  let out: Box[] = [];
  for (const b of boxes.map(snap)) {
    if (out.some((o) => holds(o, b))) continue;
    out = out.filter((o) => !holds(b, o));
    out.push(b);
  }
  while (out.length > max) {
    // Join the pair whose union wastes the least area. Boxes come in route order, so neighbours are close.
    let best = 0;
    let waste = Infinity;
    for (let i = 0; i < out.length - 1; i++) {
      const u = join(out[i], out[i + 1]);
      const w = area(u) - area(out[i]) - area(out[i + 1]);
      if (w < waste) [waste, best] = [w, i];
    }
    out.splice(best, 2, join(out[best], out[best + 1]));
  }
  return out;
}

const area = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);

/** Every stop that has a map location, in the order the trip visits them. */
export function locatedStops(days: Pick<Day, "stops">[]): Stop[] {
  return days.flatMap((d) => sortStops(d.stops).filter((s) => s.coords));
}

/** The boxes a trip's saved map must cover. Empty when nothing in the plan has a map location. */
export function tripBoxes(trip: { days: Pick<Day, "stops">[]; destinations?: Pick<Destination, "coords">[] }): Box[] {
  const boxes: Box[] = [];
  for (const d of trip.destinations ?? []) if (d.coords) boxes.push(boxAround(d.coords, PLACE_MARGIN_KM));
  const stops = locatedStops(trip.days);
  stops.forEach((s, i) => {
    boxes.push(boxAround(s.coords!, STOP_MARGIN_KM));
    const next = stops[i + 1];
    if (!next) return;
    const mode = legMode(s, next);
    if (mode === "walk") {
      const km = haversineKm(s.coords!, next.coords!);
      const margin = Math.min(TREK_MARGIN_KM.max, Math.max(TREK_MARGIN_KM.min, km * TREK_MARGIN_KM.share));
      boxes.push(...corridor(between(s.coords!, next.coords!, 2), margin));
    } else if (mode == null || mode === "drive") {
      const road = roadFor(s, next);
      if (road?.line) boxes.push(...corridor(decodePolyline(road.line), ROAD_MARGIN_KM));
    }
  });
  return tidy(boxes);
}

/** True when every located stop lies inside one of the boxes: the saved map still fits the plan. */
export function covers(boxes: Box[], points: LatLng[]): boolean {
  return points.every((p) => boxes.some((b) => p.lng >= b[0] && p.lng <= b[2] && p.lat >= b[1] && p.lat <= b[3]));
}

// ---------- tiles and size ----------

const tileX = (lng: number, z: number) => Math.min(2 ** z - 1, Math.max(0, Math.floor(((lng + 180) / 360) * 2 ** z)));
const tileY = (lat: number, z: number) => {
  const r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return Math.min(2 ** z - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)));
};

/** Above this many tiles the count is taken a few zooms up and multiplied, instead of listing every tile */
const COUNT_LIMIT = 60_000;

/** How many map tiles the boxes touch at one zoom level. A tile under two boxes counts once. */
export function tileCount(boxes: Box[], z: number): number {
  const rough = (zz: number) => boxes.reduce((n, b) => n + (tileX(b[2], zz) - tileX(b[0], zz) + 1) * (tileY(b[1], zz) - tileY(b[3], zz) + 1), 0);
  let at = z;
  while (at > 0 && rough(at) > COUNT_LIMIT) at--;
  const seen = new Set<number>();
  for (const b of boxes) {
    const [x0, x1, y0, y1] = [tileX(b[0], at), tileX(b[2], at), tileY(b[3], at), tileY(b[1], at)];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) seen.add(x * 2 ** at + y);
  }
  return seen.size * 4 ** (z - at);
}

/**
 * About how many KB one tile of the Protomaps planet weighs at each zoom, for the estimate shown before
 * the pack server has answered. THESE ARE GUESSES, not measurements (the planet file could not be reached
 * when this was written): a busy city is several times heavier and empty country several times lighter.
 * The pack server answers with the real size before anything is downloaded, and caps the file there.
 * Replace this table after the first real `pmtiles extract --dry-run` runs (docs/TRIP_PACK.md).
 */
export const TILE_KB = [150, 150, 150, 150, 150, 150, 120, 120, 90, 70, 50, 35, 22, 14, 9, 12];

export function estimateBytes(boxes: Box[], maxZoom: number): number {
  let kb = 0;
  for (let z = 0; z <= maxZoom; z++) kb += tileCount(boxes, z) * TILE_KB[Math.min(z, TILE_KB.length - 1)];
  return Math.round(kb * 1024);
}

export const MB = 1024 * 1024;
/** A trip's map should land between these: deep enough to be useful, small enough for a phone on hotel Wi-Fi */
export const SIZE_GOAL = { min: 10 * MB, max: 40 * MB };
/** Zoom 14 shows footpaths and lanes, and MapLibre keeps drawing it sharply when zoomed further in */
export const ZOOM = { usual: 14, deepest: 15, shallowest: 10 };

export interface ZoomPlan {
  maxZoom: number;
  /** Estimated bytes at that zoom */
  bytes: number;
  /** Even the shallowest zoom is over the limit: the trip covers too much ground for one detailed map */
  tooBig: boolean;
}

/**
 * The deepest zoom that keeps the estimate under the limit. A small area (under the lower goal at the
 * usual zoom) gets one level more when that still fits.
 */
export function planZoom(boxes: Box[], goal = SIZE_GOAL): ZoomPlan {
  const at = (z: number) => estimateBytes(boxes, z);
  if (at(ZOOM.usual) < goal.min && at(ZOOM.deepest) <= goal.max) return { maxZoom: ZOOM.deepest, bytes: at(ZOOM.deepest), tooBig: false };
  for (let z = ZOOM.usual; z >= ZOOM.shallowest; z--) if (at(z) <= goal.max) return { maxZoom: z, bytes: at(z), tooBig: false };
  return { maxZoom: ZOOM.shallowest, bytes: at(ZOOM.shallowest), tooBig: true };
}

/** What the pack server is asked for. */
export interface MapRequest {
  boxes: Box[];
  maxZoom: number;
  /** Estimated bytes, shown until the server says the real size */
  estimate: number;
  tooBig: boolean;
}

/** Null when nothing in the plan has a map location: there is no map to save. */
export function mapRequest(trip: Parameters<typeof tripBoxes>[0]): MapRequest | null {
  const boxes = tripBoxes(trip);
  if (!boxes.length) return null;
  const zoom = planZoom(boxes);
  return { boxes, maxZoom: zoom.maxZoom, estimate: zoom.bytes, tooBig: zoom.tooBig };
}
