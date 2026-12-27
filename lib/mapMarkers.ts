import { haversineKm } from "./geo";
import type { PlacePhoto } from "./placePhoto";
import type { LatLng } from "./types";
import { KM_PER_MILE, type DistanceUnit } from "./units";

/**
 * What the route map draws. The whole trip: one numbered pin per night stay and small dots for the stops in
 * between. One picked day: every stop of that day numbered in visit order and named, the other days dimmed.
 */

export interface MapPoint {
  /** The stop's id: a tap on its marker opens that stop's card */
  id: string;
  name: string;
  coords: LatLng;
  /** A picture of the place, shown as its marker on the live map */
  photo?: PlacePhoto;
}

export interface MapDay {
  day: number;
  color: string;
  points: MapPoint[];
  /** The whole day's way as one line: road shapes where known (roads.ts), else straight hops */
  line?: LatLng[];
  /** The same way leg by leg, so a flight, train, boat or walk can be drawn dashed (roads.ts dayLegs) */
  legs?: { line: LatLng[]; dashed: boolean }[];
}

export interface Pin {
  num: number;
  /** The night-stay stop of the first day that sleeps here */
  id: string;
  name: string;
  coords: LatLng;
  days: number[];
  color: string;
  photo?: PlacePhoto;
}

export interface StopDot {
  id: string;
  name: string;
  coords: LatLng;
  day: number;
  color: string;
  photo?: PlacePhoto;
}

/** A stop of the picked day: its place in the day's order (two visits to one spot share a marker). */
export interface DayStop {
  nums: number[];
  /** What the marker says: "3", or "1·5" for a place visited twice */
  label: string;
  /** The stops here, in visit order; the first one's card opens on a tap */
  ids: string[];
  name: string;
  coords: LatLng;
  day: number;
  color: string;
  photo?: PlacePhoto;
}

/** Two stops of one day closer than this are one marker (the hotel in the morning and again at night) */
export const SAME_SPOT_KM = 0.05;

/** Width of a night-stay photo marker (see .orbit-pin-photo in globals.css) */
export const PIN_PHOTO_PX = 44;
/** Photo markers closer than this on screen would sit on top of each other */
export const PHOTO_GAP_PX = 46;

/**
 * Which markers may show their photo, given where they are on screen, in order of
 * importance. A marker too close to one already showing keeps its plain dot, so
 * no stop ever disappears; zooming in spreads them out and brings the photos back.
 */
export function pickPhotoMarkers(points: { x: number; y: number }[], gap = PHOTO_GAP_PX): boolean[] {
  const shown: { x: number; y: number }[] = [];
  return points.map((p) => {
    if (shown.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < gap)) return false;
    shown.push(p);
    return true;
  });
}

/**
 * The whole trip (focus null): one numbered pin per day, at that night's stay (the day's last stop), so pin 7
 * is Day 7 and matches the day chips; the stops in between are small dots in the day's colour; two nights in
 * one place share a pin.
 *
 * One picked day: `stops` holds every pinned stop of that day, numbered 1, 2, 3 in visit order. The other
 * days keep their pins and dots (the map dims them), except where one would sit under a numbered stop.
 */
export function buildMarkers(days: MapDay[], focus: number | null = null): { pins: Pin[]; dots: StopDot[]; stops: DayStop[] } {
  const pins: Pin[] = [];
  const dots: StopDot[] = [];
  for (const d of days) {
    if (!d.points.length) continue;
    const last = d.points[d.points.length - 1];
    const same = pins.find((x) => haversineKm(x.coords, last.coords) < 1);
    if (same) {
      same.days.push(d.day);
      same.photo ??= last.photo;
    } else pins.push({ num: d.day, id: last.id, name: last.name, coords: last.coords, days: [d.day], color: d.color, photo: last.photo });
  }
  for (const d of days) {
    d.points.slice(0, -1).forEach((p) => {
      if (pins.some((x) => haversineKm(x.coords, p.coords) < 1)) return; // the morning after a night stay
      if (dots.some((x) => haversineKm(x.coords, p.coords) < 1)) return;
      dots.push({ id: p.id, name: p.name, coords: p.coords, day: d.day, color: d.color, photo: p.photo });
    });
  }
  const picked = focus === null ? undefined : days.find((d) => d.day === focus);
  if (!picked?.points.length) return { pins, dots, stops: [] };

  const stops: DayStop[] = [];
  picked.points.forEach((p, i) => {
    const here = stops.find((x) => haversineKm(x.coords, p.coords) < SAME_SPOT_KM);
    if (here) {
      here.nums.push(i + 1);
      here.ids.push(p.id);
      here.photo ??= p.photo;
    } else stops.push({ nums: [i + 1], label: "", ids: [p.id], name: p.name, coords: p.coords, day: picked.day, color: picked.color, photo: p.photo });
  });
  for (const x of stops) x.label = x.nums.length > 2 ? `${x.nums[0]}·${x.nums[1]}+` : x.nums.join("·");
  const clear = (c: LatLng) => !stops.some((x) => haversineKm(x.coords, c) < 1);
  return { pins: pins.filter((p) => !p.days.includes(picked.day) && clear(p.coords)), dots: dots.filter((d) => d.day !== picked.day && clear(d.coords)), stops };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Which name labels may show, given where they'd sit on screen. The day's first and last stop are placed
 * first, then the rest in order; a label that would cover one already placed, or another stop's marker
 * (`blocked`), stays hidden. The stop itself never disappears: its number stays, and a tap gives its name.
 */
export function pickLabels(labels: Box[], blocked: Box[] = []): boolean[] {
  const shown: Box[] = [];
  const out = labels.map(() => false);
  const order = labels.map((_, i) => i);
  if (order.length > 2) order.splice(1, 0, order.pop()!);
  for (const i of order) {
    const b = labels[i];
    if (shown.some((s) => overlaps(s, b)) || blocked.some((m, j) => j !== i && overlaps(m, b))) continue;
    shown.push(b);
    out[i] = true;
  }
  return out;
}

/**
 * A distance scale for a drawn map: the longest round length (1, 2 or 5 times a power of ten) that fits in
 * `maxPx`, in km and m, or miles and feet.
 */
export function scaleBar(kmPerPx: number, maxPx: number, unit: DistanceUnit): { px: number; label: string } | null {
  if (!(kmPerPx > 0) || !(maxPx > 0)) return null;
  const big = unit === "mi" ? KM_PER_MILE : 1;
  const small = unit === "mi" ? 0.0003048 : 0.001;
  const fit = (perUnitKm: number, word: string) => {
    const most = (kmPerPx * maxPx) / perUnitKm;
    if (most < 1) return null;
    const pow = 10 ** Math.floor(Math.log10(most));
    const n = [5, 2, 1].map((k) => k * pow).find((v) => v <= most)!;
    return { px: (n * perUnitKm) / kmPerPx, label: `${n.toLocaleString()} ${word}` };
  };
  return fit(big, unit === "mi" ? "mi" : "km") ?? fit(small, unit === "mi" ? "ft" : "m");
}
