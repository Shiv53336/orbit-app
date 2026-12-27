import { sortStops } from "../dates";
import type { Day, LatLng } from "../types";
import { metresBetween } from "./stats";
import type { TrackFile, TrackPoint } from "./types";

/**
 * Which part of a recording belongs to which day of the trip.
 *
 *   dates   the file has times over more than one calendar day: one day of the recording per day
 *           of the trip (a rest day with no points stays empty)
 *   parts   the file has several tracks and no usable dates: one track per day, in order
 *   stops   one long line: cut where it passes each day's last pinned stop
 *   one     none of these: the whole track goes on one day
 */
export type SplitHow = "dates" | "parts" | "stops" | "one";

export interface Split {
  how: SplitHow;
  /** One entry per day of the trip (index 0 is Day 1); null where the recording has nothing */
  days: (TrackPoint[] | null)[];
  /** Plain sentences about what could not be worked out */
  notes: string[];
}

/** The track "passes" a stop when it comes within this many metres of its pin */
export const PASS_M = 400;

/**
 * Calendar day at the place itself, from the sun: 15 degrees of longitude is one hour. Trek and
 * tour days start and end far from midnight, so this splits them the same on every phone, whatever
 * time zone the phone is set to.
 */
export function localDayNumber(p: TrackPoint): number {
  const offsetMin = Math.round(p.lng / 7.5) * 30;
  return Math.floor((p.time! + offsetMin * 60_000) / 86_400_000);
}

/** The recording cut at each change of calendar day; a day with no points is an empty slot. */
export function splitByDates(points: TrackPoint[]): TrackPoint[][] {
  const timed = points.filter((p) => p.time !== undefined);
  if (timed.length < 2) return [];
  const first = localDayNumber(timed[0]);
  const out: TrackPoint[][] = [];
  for (const p of timed) {
    const i = localDayNumber(p) - first;
    if (i < 0) continue;
    (out[i] ??= []).push(p);
  }
  for (let i = 0; i < out.length; i++) out[i] ??= [];
  return out;
}

/** The pin the group ends each day at: the day's last pinned stop */
export function nightPins(days: Day[]): (LatLng | null)[] {
  return days.map((d) => {
    const pinned = sortStops(d.stops).filter((s) => s.coords);
    return pinned.length ? pinned[pinned.length - 1].coords! : null;
  });
}

/**
 * Cuts one long line where it passes each day's last pinned stop, walking forward only, so a
 * trek that comes back the same way is cut at the first pass and again on the way down. Two
 * nights at the same place (a rest or acclimatisation day): the line has to leave and come back
 * for the second day to get a track; if it never leaves, that day has none.
 * `cuts[i]` is the index where day i ends, or null when the line never passes that day's stop.
 */
export function cutAtStops(points: TrackPoint[], pins: (LatLng | null)[], passM = PASS_M): (number | null)[] {
  const cuts: (number | null)[] = [];
  let from = 0;
  let lastPin: LatLng | null = null;
  for (let day = 0; day < pins.length - 1; day++) {
    const pin = pins[day];
    if (!pin) {
      cuts.push(null);
      continue;
    }
    let i = from;
    // Still standing at this pin from the night before: walk until the line has left it
    if (lastPin && metresBetween(lastPin, pin) <= passM) {
      while (i < points.length && metresBetween(points[i], pin) <= passM * 2) i++;
      if (i >= points.length) {
        cuts.push(from); // never left: nothing walked that day
        continue;
      }
    }
    while (i < points.length && metresBetween(points[i], pin) > passM) i++;
    if (i >= points.length) {
      cuts.push(null);
      continue;
    }
    // Inside the circle: the closest point of this pass is the cut
    let best = i;
    let bestD = metresBetween(points[i], pin);
    for (let j = i + 1; j < points.length; j++) {
      const d = metresBetween(points[j], pin);
      if (d > passM) break;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    cuts.push(best);
    from = best;
    lastPin = pin;
  }
  return cuts;
}

const flat = (file: TrackFile): TrackPoint[] => file.parts.flatMap((p) => p.points);

/**
 * Splits a file across the days of a trip. `startDay` (1-based, default 1) is the day the
 * recording starts on, used when the file is laid out day by day from there; `onlyDay` puts
 * everything on one day.
 */
export function splitTrack(file: TrackFile, days: Day[], opts: { startDay?: number; onlyDay?: number } = {}): Split {
  const n = days.length;
  const empty = (): (TrackPoint[] | null)[] => Array.from({ length: n }, () => null);
  const all = flat(file);
  const start = Math.min(Math.max(1, opts.startDay ?? 1), Math.max(1, n)) - 1;
  const notes: string[] = [];

  if (opts.onlyDay || n <= 1) {
    const out = empty();
    out[Math.min(Math.max(1, opts.onlyDay ?? 1), Math.max(1, n)) - 1] = all;
    return { how: "one", days: out, notes };
  }

  const lay = (chunks: TrackPoint[][], how: SplitHow, what: string): Split => {
    const out = empty();
    let lost = 0;
    chunks.forEach((c, i) => {
      if (c.length < 2) return;
      if (start + i < n) out[start + i] = c;
      else lost++;
    });
    if (lost) notes.push(`The file has ${lost} more ${what}${lost === 1 ? "" : "s"} than the trip has days left. ${lost === 1 ? "It was" : "They were"} left out.`);
    return { how, days: out, notes };
  };

  const byDate = splitByDates(all);
  if (byDate.filter((c) => c.length > 1).length > 1) return lay(byDate, "dates", "day");

  if (file.parts.length > 1) return lay(file.parts.map((p) => p.points), "parts", "track");

  const pins = nightPins(days);
  const cuts = cutAtStops(all, pins);
  if (cuts.some((c) => c !== null)) {
    const out = empty();
    let from = 0;
    let holder = 0; // the day the walking since the last cut belongs to
    const missed: number[] = [];
    for (let day = 0; day < n; day++) {
      const cut = day < n - 1 ? cuts[day] : all.length - 1;
      if (cut === null) {
        missed.push(day + 1);
        continue;
      }
      const piece = all.slice(from, cut + 1);
      if (piece.length > 1) out[holder] = piece;
      from = cut;
      holder = day + 1;
    }
    for (const m of missed) notes.push(`Orbit couldn't tell where Day ${m} ends: the track doesn't pass its last pinned stop. Day ${m} also holds the next day's walking.`);
    return { how: "stops", days: out, notes };
  }

  const out = empty();
  out[start] = all;
  notes.push("The file has no dates and the track doesn't pass your pinned stops, so it is all on one day.");
  return { how: "one", days: out, notes };
}
