/**
 * Zooming into one photo. The photo sits in the middle of its box; `s` is how much bigger it is drawn and
 * x, y how far it has been moved from the middle, in px. Pure, so the sums can be tested without a finger.
 */
export interface Zoom {
  s: number;
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}

export const ZOOM_MAX = 5;
/** What a double tap goes to */
export const ZOOM_TAP = 2.5;
export const NO_ZOOM: Zoom = { s: 1, x: 0, y: 0 };

/** Keeps the photo's edges from coming inside the box; a side that is smaller than the box stays in the middle. */
export function heldIn(z: Zoom, box: Size, photo: Size): Zoom {
  const s = Math.min(ZOOM_MAX, Math.max(1, z.s));
  const mx = Math.max(0, (photo.w * s - box.w) / 2);
  const my = Math.max(0, (photo.h * s - box.h) / 2);
  const hold = (v: number, m: number) => Math.min(m, Math.max(-m, v)) || 0;
  return { s, x: hold(z.x, mx), y: hold(z.y, my) };
}

/** Zooms to `s` with the point under the finger staying where it is. `at` is measured from the middle of the box. */
export function zoomAt(z: Zoom, s: number, at: { x: number; y: number }, box: Size, photo: Size): Zoom {
  const to = Math.min(ZOOM_MAX, Math.max(1, s));
  const k = to / z.s;
  return heldIn({ s: to, x: at.x - (at.x - z.x) * k, y: at.y - (at.y - z.y) * k }, box, photo);
}
