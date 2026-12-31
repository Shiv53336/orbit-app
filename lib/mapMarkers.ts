import { haversineKm } from "./geo";
import { nearLng } from "./travel";
import type { LatLng } from "./types";
import { KM_PER_MILE, type DistanceUnit } from "./units";

/**
 * What the route map draws. The whole trip: one numbered pin per night stay and small ones for the stops in
 * between. One picked day: every stop of that day numbered in visit order and named, the other days dimmed.
 * Nothing is left out because it is close to something else: marks that would lie on each other on the screen are
 * shown as one with all its numbers (groupMarks), and come apart when the map is zoomed in.
 */

export interface MapPoint {
  /** The stop's id: a tap on its marker opens that stop's card */
  id: string;
  name: string;
  coords: LatLng;
  /** Orbit's drawing of the stop, shown as its marker; missing for a stop no drawing fits */
  art?: string;
  /** Ticked off */
  done?: boolean;
  /** The pin can't be right, or stands on the town only: it wears a question mark */
  check?: boolean;
}

export interface MapLeg {
  line: LatLng[];
  /** Not a drive: a flight, train, boat or walk */
  dashed: boolean;
  /** A straight line for a road that isn't known */
  guess?: boolean;
  /** The group has been over it */
  done?: boolean;
  /** "62 km", written on the line of the picked day */
  far?: string;
}

export interface MapDay {
  day: number;
  color: string;
  points: MapPoint[];
  /** Where the group sleeps, when the plan says; else the day's last stop stands for the night */
  night?: MapPoint;
  /** The whole day's way as one line: road shapes where known (roads.ts), else straight hops */
  line?: LatLng[];
  /** The same way leg by leg (roads.ts dayLegs), with the way from last night's place first */
  legs?: MapLeg[];
}

export interface Pin {
  num: number;
  /** "3", or "1–3" for three nights in one place */
  label: string;
  /** The night-stay stop of the first day that sleeps here */
  id: string;
  name: string;
  coords: LatLng;
  days: number[];
  color: string;
  art?: string;
  done?: boolean;
}

export interface StopDot {
  id: string;
  name: string;
  coords: LatLng;
  day: number;
  color: string;
  art?: string;
  done?: boolean;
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
  art?: string;
  done?: boolean;
  check?: boolean;
}

/** Two stops of one day closer than this are one marker (the hotel in the morning and again at night) */
export const SAME_SPOT_KM = 0.05;
/** Two nights this close are one place: the hotel's pin is rarely on the same metre twice */
const SAME_NIGHT_KM = 0.3;

/** Numbers as a marker says them: "3", "1·5", "3–6", "1·3–5". A long mix is cut to its first and last. */
export function numbersLabel(nums: number[]): string {
  const list = [...new Set(nums)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const n of list) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  const say = runs.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}·${b}` : `${a}–${b}`));
  return say.length <= 2 ? say.join("·") : `${list[0]}…${list[list.length - 1]}`;
}

/** The days with longitudes that run on across the Pacific, so a line and its pins stay on one side of the world. */
export function unwrapDays(days: MapDay[]): MapDay[] {
  let ref: number | null = null;
  const at = (c: LatLng): LatLng => {
    const lng = ref === null ? c.lng : nearLng(c.lng, ref);
    ref = lng;
    return lng === c.lng ? c : { lat: c.lat, lng };
  };
  return days.map((d) => {
    const start = ref;
    const points = d.points.map((p) => ({ ...p, coords: at(p.coords) }));
    const end = ref;
    // The lines start where the points did, and follow each other
    ref = start ?? points[0]?.coords.lng ?? null;
    const legs = d.legs?.map((l) => ({ ...l, line: l.line.map(at) }));
    ref = start ?? points[0]?.coords.lng ?? null;
    const line = d.line?.map(at);
    ref = end;
    const night = d.night && (points.find((p) => p.id === d.night!.id) ? { ...d.night, coords: points.find((p) => p.id === d.night!.id)!.coords } : { ...d.night, coords: at(d.night.coords) });
    ref = end;
    return { ...d, points, ...(legs ? { legs } : {}), ...(line ? { line } : {}), ...(night ? { night } : {}) };
  });
}

/**
 * The whole trip (focus null): one numbered pin per day, at that night's stay, so pin 7 is Day 7 and matches the day
 * chips; the stops in between are smaller, in the day's colour; nights in one place share a pin that says which.
 *
 * One picked day: `stops` holds every pinned stop of that day, numbered 1, 2, 3 in visit order. The other
 * days keep their pins and dots (the map dims them), except where one would sit under a numbered stop.
 */
export function buildMarkers(days: MapDay[], focus: number | null = null): { pins: Pin[]; dots: StopDot[]; stops: DayStop[] } {
  const pins: Pin[] = [];
  const dots: StopDot[] = [];
  for (const d of days) {
    if (!d.points.length) continue;
    const last = d.night ?? d.points[d.points.length - 1];
    const same = pins.find((x) => haversineKm(x.coords, last.coords) < SAME_NIGHT_KM);
    if (same) {
      same.days.push(d.day);
      same.art ??= last.art;
      same.done &&= !!last.done;
    } else pins.push({ num: d.day, label: "", id: last.id, name: last.name, coords: last.coords, days: [d.day], color: d.color, art: last.art, done: last.done });
  }
  for (const p of pins) p.label = numbersLabel(p.days);
  for (const d of days) {
    for (const p of d.points) {
      // The night itself, and the same spot again: one mark
      if (pins.some((x) => x.id === p.id || haversineKm(x.coords, p.coords) < SAME_SPOT_KM)) continue;
      if (dots.some((x) => haversineKm(x.coords, p.coords) < SAME_SPOT_KM)) continue;
      dots.push({ id: p.id, name: p.name, coords: p.coords, day: d.day, color: d.color, art: p.art, done: p.done });
    }
  }
  const picked = focus === null ? undefined : days.find((d) => d.day === focus);
  if (!picked?.points.length) return { pins, dots, stops: [] };

  const stops: DayStop[] = [];
  picked.points.forEach((p, i) => {
    const here = stops.find((x) => haversineKm(x.coords, p.coords) < SAME_SPOT_KM);
    if (here) {
      here.nums.push(i + 1);
      here.ids.push(p.id);
      here.art ??= p.art;
      here.done &&= !!p.done;
      here.check ||= p.check;
    } else stops.push({ nums: [i + 1], label: "", ids: [p.id], name: p.name, coords: p.coords, day: picked.day, color: picked.color, art: p.art, done: p.done, check: p.check });
  });
  for (const x of stops) x.label = numbersLabel(x.nums);
  const clear = (c: LatLng) => !stops.some((x) => haversineKm(x.coords, c) < 1);
  return { pins: pins.filter((p) => !p.days.includes(picked.day) && clear(p.coords)), dots: dots.filter((d) => d.day !== picked.day && clear(d.coords)), stops };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A round mark on the screen */
export interface Mark {
  x: number;
  y: number;
  r: number;
}

/**
 * Where a stop's number lies on the screen (map.css .om-num) when the phone's text is large, `tz` over 1: it then stands
 * well over its picture. `w` and `h`: its size; `grown`: how much bigger the chosen mark is drawn, with its number.
 */
export function numberBox(m: Mark, w: number, h: number, tz: number, grown = 1): Box {
  return { x: m.x + (m.r + 7 * tz - w) * grown, y: m.y + (17 - m.r - h) * grown, w: w * grown, h: h * grown };
}

/** Two marks may lie on each other by this share of their size before they become one */
const LAP = 0.22;

/**
 * Which marks are shown as one, given where they are on the screen, most important first: for each mark the index of
 * the one that stands for it (its own index when it stands for itself). Zooming in spreads them out again.
 */
export function groupMarks(marks: Mark[]): number[] {
  const out: number[] = [];
  marks.forEach((m, i) => {
    let best = i;
    let near = Infinity;
    for (let j = 0; j < i; j++) {
      if (out[j] !== j) continue;
      const d = Math.hypot(marks[j].x - m.x, marks[j].y - m.y);
      if (d < (marks[j].r + m.r) * (1 - LAP) && d < near) {
        best = j;
        near = d;
      }
    }
    out.push(best);
  });
  return out;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const around = (m: Mark): Box => ({ x: m.x - m.r, y: m.y - m.r, w: m.r * 2, h: m.r * 2 });

/**
 * Where each mark's name goes: under it, else over it, beside it or off to one side, wherever it covers no other name, no mark, none of
 * `blocked` (buttons, the scale, the stop's card) and stays inside the map. The first and the last are placed first. A name
 * with no room is null; the mark never disappears, and a tap gives its name. `num`: a number that stands well out of its
 * mark (numberBox): no name goes over one, and its own can stand higher, or beside the mark below it.
 */
export function placeNames(marks: (Mark & { w: number; h: number; num?: Box })[], map: { w: number; h: number }, blocked: Box[] = [], gap = 4): (Box | null)[] {
  const edge = 5;
  const shown: Box[] = [];
  const out: (Box | null)[] = marks.map(() => null);
  const nums = marks.flatMap((m) => m.num ?? []);
  const order = marks.map((_, i) => i);
  if (order.length > 2) order.splice(1, 0, order.pop()!);
  for (const i of order) {
    const m = marks[i];
    if (!m.w || m.x < 0 || m.y < 0 || m.x > map.w || m.y > map.h) continue;
    // Under and over the mark a name may slide sideways to stay inside, as long as it still touches the mark's middle
    const slide = Math.min(Math.max(m.x - m.w / 2, edge), map.w - edge - m.w);
    const x = Math.abs(slide + m.w / 2 - m.x) <= Math.max(0, m.w / 2 - 6) ? slide : m.x - m.w / 2;
    const [under, over] = [m.y + m.r + gap, m.y - m.r - gap - m.h];
    const spots: Box[] = [
      { x, y: under, w: m.w, h: m.h },
      { x, y: over, w: m.w, h: m.h },
      { x: m.x + m.r + gap, y: m.y - m.h / 2, w: m.w, h: m.h },
      { x: m.x - m.r - gap - m.w, y: m.y - m.h / 2, w: m.w, h: m.h },
      // Under or over it again, from one side of the mark
      ...[under, over].flatMap((y) => [m.x + m.r - m.w, m.x - m.r].map((x) => ({ x, y, w: m.w, h: m.h }))),
      ...(m.num
        ? [
            { x: m.x + m.r + gap, y: m.num.y + m.num.h + 2, w: m.w, h: m.h },
            { x, y: m.num.y - 2 - m.h, w: m.w, h: m.h },
            { x: m.num.x - 2 - m.w, y: over, w: m.w, h: m.h },
          ]
        : []),
    ];
    const free = spots.find((b) => b.x >= edge - 1 && b.y >= edge - 1 && b.x + b.w <= map.w - edge + 1 && b.y + b.h <= map.h - edge + 1 && !shown.some((s) => overlaps(s, b)) && !blocked.some((s) => overlaps(s, b)) && !nums.some((s) => overlaps(s, b)) && !marks.some((o, j) => j !== i && overlaps(around(o), b)));
    if (!free) continue;
    shown.push(free);
    out[i] = free;
  }
  return out;
}

/** The point half way along a line on the screen, and how long the line is there */
export function middleOf(line: { x: number; y: number }[]): { x: number; y: number; length: number } | null {
  if (line.length < 2) return null;
  const parts = line.slice(1).map((p, i) => Math.hypot(p.x - line[i].x, p.y - line[i].y));
  const length = parts.reduce((a, b) => a + b, 0);
  let left = length / 2;
  for (let i = 0; i < parts.length; i++) {
    if (left <= parts[i] && parts[i] > 0) {
      const t = left / parts[i];
      return { x: line[i].x + (line[i + 1].x - line[i].x) * t, y: line[i].y + (line[i + 1].y - line[i].y) * t, length };
    }
    left -= parts[i];
  }
  return { ...line[line.length - 1], length };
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
