import { dayDate, fmtDateRange, toISODate, sortStops } from "../dates";
import { dayClimb, dayHeights, dayLines, morningLeg, tripTotals } from "../dayNumbers";
import { fmtHeight } from "../track";
import { haversineKm } from "../geo";
import { dayColor } from "../theme";
import { legKind } from "../routing/kinds";
import { nearLng } from "../travel";
import type { Day, LatLng, Stop, Trip } from "../types";
import { fmtDistance, type DistanceUnit } from "../units";
import { going } from "../skipped";

/**
 * A finished trip as one picture: its route, day by day in the days' colours, the places it slept at or ended
 * the day, and what it added up to. It is drawn on the phone from the plan and shared only when the person
 * shares it. It never holds a photo, a traveller's name, a time or a shared position; tested.
 */

export interface JourneyPlace {
  name: string;
  at: LatLng;
  day: number;
}

export interface Journey {
  title: string;
  /** "12 – 25 Mar 2027 · 14 days" */
  when: string;
  /** "With Sunrise Tours", on a client trip */
  by: string | null;
  days: { day: number; color: string; lines: { line: LatLng[]; dashed: boolean }[] }[];
  places: JourneyPlace[];
  stats: { value: string; label: string }[];
  /** The line follows roads or paths from OpenStreetMap, so the picture has to say so */
  osm: boolean;
}

/**
 * The flight there and the flight home are left off: with them the days on the ground would be a dot at the end
 * of a long line. That is a flight on the first day with at most two stops before it (a hotel, the airport), and
 * the same on the last day. Any other flight stays, because it joins two parts of the trip.
 */
function groundOnly(days: Day[]): Day[] {
  const flies = (a?: Stop, b?: Stop) => !!a && !!b && legKind(a, b) === "flight";
  const out = days.map((d) => ({ ...d }));
  const first = out[0];
  const last = out[out.length - 1];
  if (!first) return out;
  const ground = out.some((d) => !!d.track || d.stops.some((s, i) => i > 0 && !flies(d.stops[i - 1], s)));
  if (!ground) return out;
  for (const at of [2, 1]) if (flies(first.stops[at - 1], first.stops[at])) first.stops = first.stops.slice(at);
  const n = last.stops.length;
  for (const after of [2, 1]) if (flies(last.stops[n - after - 1], last.stops[n - after])) last.stops = last.stops.slice(0, n - after);
  return out;
}

/** The same name this near is one place; the check-in at two hotels in two cities is two */
const SAME_PLACE_KM = 20;

export function journeyOf(trip: Trip, name: (s: Stop) => string, unit: DistanceUnit): Journey | null {
  const sorted = groundOnly(trip.days.map((d) => ({ ...d, stops: sortStops(going(d.stops)) })));
  const days = sorted.map((d, i) => ({ day: i + 1, color: dayColor(i + 1), lines: [...(i ? [morningLeg(sorted, i)?.line] : []), ...dayLines(d)].flatMap((l) => (l && l.line.length > 1 ? [{ ...l }] : [])) }));
  // A trip over the Pacific stays on one side of the picture
  let ref: number | null = null;
  const onSide = (c: LatLng): LatLng => ((ref = ref === null ? c.lng : nearLng(c.lng, ref)), { lat: c.lat, lng: ref });
  const side = days.map((d) => {
    for (const l of d.lines) l.line = l.line.map(onSide);
    return ref;
  });
  const places: JourneyPlace[] = [];
  const add = (s: Stop | undefined, day: number) => {
    const label = s ? name(s).trim() : "";
    if (!s?.coords || !label || places.some((p) => p.name.toLowerCase() === label.toLowerCase() && haversineKm(p.at, s.coords!) < SAME_PLACE_KM)) return;
    const by = side[day - 1] ?? ref;
    places.push({ name: label, at: by === null ? s.coords : { lat: s.coords.lat, lng: nearLng(s.coords.lng, by) }, day });
  };
  sorted.forEach((d, i) => {
    const pinned = d.stops.filter((s) => s.coords);
    if (i === 0 || !places.length) add(pinned[0], i + 1);
    add(pinned[pinned.length - 1], i + 1);
  });
  if (!days.some((d) => d.lines.length) || places.length < 2) return null;

  const total = tripTotals({ days: sorted });
  const stops = trip.days.reduce((n, d) => n + going(d.stops).length, 0);
  const highest = Math.max(-Infinity, ...sorted.map((d) => dayHeights(d, name)?.profile).flatMap((p) => p?.h ?? []));
  const climbs = sorted.map((d) => dayClimb(d)?.up ?? 0).reduce((a, b) => a + b, 0);
  const stats = [
    ...(total.known ? [{ value: fmtDistance(total.km, total.estimated, unit), label: "distance" }] : []),
    ...(Number.isFinite(highest) && climbs >= 300 ? [{ value: fmtHeight(highest, unit), label: "highest point" }] : []),
    { value: String(trip.days.length), label: trip.days.length === 1 ? "day" : "days" },
    { value: String(stops), label: stops === 1 ? "stop" : "stops" },
  ].slice(0, 3);
  const end = toISODate(dayDate(trip, trip.days.length));
  return {
    title: trip.name,
    when: `${fmtDateRange(trip.startDate, end, true)} · ${trip.days.length} ${trip.days.length === 1 ? "day" : "days"}`,
    by: trip.agency?.name ? `With ${trip.agency.name}` : null,
    days,
    places,
    stats,
    osm: sorted.some((d) => d.stops.some((s) => !!s.road)),
  };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Fits every point into the box, north up, the same scale both ways (a picture of one country is small enough for that). */
export function projector(points: LatLng[], box: Box): (c: LatLng) => [number, number] {
  const lat0 = points.reduce((a, p) => a + p.lat, 0) / points.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = points.map((p) => p.lng * kx);
  const ys = points.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // One place, or a line due north: never a division by nothing
  const s = Math.min(box.w / Math.max(x1 - x0, 1e-4), box.h / Math.max(y1 - y0, 1e-4));
  const ox = box.x + (box.w - (x1 - x0) * s) / 2;
  const oy = box.y + (box.h - (y1 - y0) * s) / 2;
  return (c) => [ox + (c.lng * kx - x0) * s, oy + (-c.lat - y0) * s];
}

export interface PlacedLabel {
  name: string;
  x: number;
  y: number;
  align: "left" | "right" | "center";
}

/**
 * Where each name goes: beside its dot, never over another name or dot and never off the picture. The first and
 * last places are placed first; a name with no room is left out (its dot stays). Of the spots with room it takes
 * the one that covers least of the route (`route`, points along it).
 */
export function placeLabels(dots: { name: string; x: number; y: number }[], width: (s: string) => number, size: number, box: Box, route: [number, number][] = []): PlacedLabel[] {
  const taken: Box[] = dots.map((d) => ({ x: d.x - size / 2, y: d.y - size / 2, w: size, h: size }));
  const out: PlacedLabel[] = [];
  const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const order = dots.length > 2 ? [dots[0], dots[dots.length - 1], ...dots.slice(1, -1)] : dots;
  for (const d of order) {
    const w = width(d.name);
    const gap = size * 0.8;
    const spots: PlacedLabel[] = [
      { name: d.name, x: d.x + gap, y: d.y, align: "left" },
      { name: d.name, x: d.x - gap, y: d.y, align: "right" },
      { name: d.name, x: d.x, y: d.y + gap * 1.5, align: "center" },
      { name: d.name, x: d.x, y: d.y - gap * 1.5, align: "center" },
    ];
    let best: { spot: PlacedLabel; b: Box; over: number } | null = null;
    for (const s of spots) {
      const b: Box = { x: s.align === "left" ? s.x : s.align === "right" ? s.x - w : s.x - w / 2, y: s.y - size * 0.6, w, h: size * 1.2 };
      if (b.x < box.x || b.x + b.w > box.x + box.w || b.y < box.y || b.y + b.h > box.y + box.h || taken.some((t) => hit(b, t))) continue;
      const over = route.filter(([x, y]) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h).length;
      if (!best || over < best.over) best = { spot: s, b, over };
    }
    if (best) {
      taken.push(best.b);
      out.push(best.spot);
    }
  }
  return out;
}
