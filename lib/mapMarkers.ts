import { haversineKm } from "./geo";
import type { PlacePhoto } from "./placePhoto";
import type { LatLng } from "./types";

/** What the route map draws: one numbered pin per night stay, small dots for the stops in between. */

export interface MapDay {
  day: number;
  color: string;
  /** photo: a picture of the place, shown as its marker on the live map */
  points: { name: string; coords: LatLng; photo?: PlacePhoto }[];
  /** The drive along real roads where known (roads.ts), else straight hops */
  line?: LatLng[];
}

export interface Pin {
  num: number;
  name: string;
  coords: LatLng;
  days: number[];
  color: string;
  photo?: PlacePhoto;
}

export interface StopDot {
  name: string;
  coords: LatLng;
  day: number;
  color: string;
  photo?: PlacePhoto;
}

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
 * One numbered pin per day, at that night's stay (the day's last stop), so pin 7 is Day 7 and matches the
 * day chips. The stops in between are small dots in the day's colour. Two nights in one place share a pin.
 */
export function buildMarkers(days: MapDay[]): { pins: Pin[]; dots: StopDot[] } {
  const pins: Pin[] = [];
  const dots: StopDot[] = [];
  for (const d of days) {
    if (!d.points.length) continue;
    const last = d.points[d.points.length - 1];
    const same = pins.find((x) => haversineKm(x.coords, last.coords) < 1);
    if (same) {
      same.days.push(d.day);
      same.photo ??= last.photo;
    } else pins.push({ num: d.day, name: last.name, coords: last.coords, days: [d.day], color: d.color, photo: last.photo });
  }
  for (const d of days) {
    d.points.slice(0, -1).forEach((p) => {
      if (pins.some((x) => haversineKm(x.coords, p.coords) < 1)) return; // the morning after a night stay
      if (dots.some((x) => haversineKm(x.coords, p.coords) < 1)) return;
      dots.push({ name: p.name, coords: p.coords, day: d.day, color: d.color, photo: p.photo });
    });
  }
  return { pins, dots };
}
