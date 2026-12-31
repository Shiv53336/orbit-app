import type { Box } from "./mapMarkers";
import type { LatLng } from "./types";

/**
 * Where the map looks: the same sums MapLibre does for a flat map (web mercator, a world of 512 px at zoom 0). With
 * them the marks, their names and the distance scale are placed by one piece of code, over the real map and over the
 * drawn route that stands in for it, and a drawn route can be moved and zoomed too.
 */
export interface Camera {
  center: LatLng;
  zoom: number;
}
export interface Size {
  w: number;
  h: number;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface XY {
  x: number;
  y: number;
}

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 19;
const TILE = 512;
const MAX_LAT = 85;

/** A point of the world as a share of its width and height (0 to 1; past the date line, over 1 or under 0) */
export function world(c: LatLng): XY {
  const lat = (Math.max(-MAX_LAT, Math.min(MAX_LAT, c.lat)) * Math.PI) / 180;
  return { x: (c.lng + 180) / 360, y: (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 };
}
export function unworld(p: XY): LatLng {
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y))) * 180) / Math.PI, lng: p.x * 360 - 180 };
}
export const worldPx = (zoom: number): number => TILE * 2 ** zoom;

/** Where a place is on the screen */
export function project(c: LatLng, cam: Camera, size: Size): XY {
  const [p, o, px] = [world(c), world(cam.center), worldPx(cam.zoom)];
  return { x: (p.x - o.x) * px + size.w / 2, y: (p.y - o.y) * px + size.h / 2 };
}
/** What place is at a spot on the screen */
export function unproject(at: XY, cam: Camera, size: Size): LatLng {
  const [o, px] = [world(cam.center), worldPx(cam.zoom)];
  return unworld({ x: o.x + (at.x - size.w / 2) / px, y: o.y + (at.y - size.h / 2) / px });
}

export const kmPerPx = (cam: Camera): number => (40_075.017 * Math.cos((cam.center.lat * Math.PI) / 180)) / worldPx(cam.zoom);

const clampZoom = (z: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));

/** The insets, cut down in step when the map is too small to keep them all */
export function fitInsets(i: Insets, size: Size, least = 90): Insets {
  const share = (a: number, b: number, room: number) => (a + b > room - least ? Math.max(0, room - least) / (a + b || 1) : 1);
  const x = share(i.left, i.right, size.w);
  const y = share(i.top, i.bottom, size.h);
  return { left: i.left * x, right: i.right * x, top: i.top * y, bottom: i.bottom * y };
}

/** The map's buttons (map.css .om-tools): how far from the edge, a button with the line over it, and the credit under them */
const TOOLS = { top: 10, each: 47, credit: 30 };
/** On a short map a column of buttons would go on under the stop's card: then they stand two by two. `free`: the map's height over the card */
export const toolsInPairs = (count: number, free: number): boolean => count > 2 && free > 0 && TOOLS.top + count * TOOLS.each + TOOLS.credit > free;

/** A stop's number stands out of its picture, up and to the right, and grows with the phone's text (map.css .om-num): what it needs more than at the usual size, `tz` 1 */
export const numberRoom = (tz: number): { up: number; out: number } => ({ up: 23 * (tz - 1), out: 8 * (tz - 1) });
/** How far from the right edge a stop's middle stays: the buttons (one or two of 48, 10 from the edge), then half a chosen stop's picture with its number */
export const besideTools = (pairs: boolean, tz = 1): number => (pairs ? 106 : 58) + 40 + numberRoom(tz).out;

/** The camera that shows all of `points` inside the insets, not closer than `maxZoom`. Null for no points. */
export function fit(points: LatLng[], size: Size, insets: Insets, maxZoom: number): Camera | null {
  if (!points.length || !size.w || !size.h) return null;
  const inside = fitInsets(insets, size);
  const all = points.map(world);
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [xs, ys].flatMap((v) => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
  const w = size.w - inside.left - inside.right;
  const h = size.h - inside.top - inside.bottom;
  const need = Math.max((maxX - minX) / w, (maxY - minY) / h) * TILE;
  const zoom = clampZoom(Math.min(maxZoom, need > 0 ? -Math.log2(need) : maxZoom));
  const px = worldPx(zoom);
  // The middle of the points goes to the middle of the free part of the map
  return { center: unworld({ x: (minX + maxX) / 2 - (inside.left - inside.right) / 2 / px, y: (minY + maxY) / 2 - (inside.top - inside.bottom) / 2 / px }), zoom };
}

/** Zoomed by `by` steps with the place at `at` staying under the finger */
export function zoomAt(cam: Camera, by: number, at: XY, size: Size): Camera {
  const zoom = clampZoom(cam.zoom + by);
  const held = world(unproject(at, cam, size));
  const px = worldPx(zoom);
  return { zoom, center: unworld({ x: held.x - (at.x - size.w / 2) / px, y: held.y - (at.y - size.h / 2) / px }) };
}

export function pan(cam: Camera, dx: number, dy: number): Camera {
  const [o, px] = [world(cam.center), worldPx(cam.zoom)];
  return { ...cam, center: unworld({ x: o.x - dx / px, y: Math.max(0, Math.min(1, o.y - dy / px)) }) };
}

/** Between two cameras, for a short glide */
export function between(a: Camera, b: Camera, t: number): Camera {
  const [p, q] = [world(a.center), world(b.center)];
  const zoom = a.zoom + (b.zoom - a.zoom) * t;
  // The place moves at the pace the zoom gives it, so a glide in ends where it aims without a swerve
  const s = Math.abs(b.zoom - a.zoom) < 0.01 ? t : (1 - 2 ** (a.zoom - zoom)) / (1 - 2 ** (a.zoom - b.zoom));
  return { zoom, center: unworld({ x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s }) };
}

/** Is this spot clear of the map's edges and of what lies on them? */
export function isClear(p: XY, size: Size, insets: Insets, blocked: Box[] = [], r = 24): boolean {
  if (p.x < insets.left || p.y < insets.top || p.x > size.w - insets.right || p.y > size.h - insets.bottom) return false;
  return !blocked.some((b) => p.x > b.x - r && p.x < b.x + b.w + r && p.y > b.y - r && p.y < b.y + b.h + r);
}
