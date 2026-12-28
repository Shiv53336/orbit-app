import { parseISODate } from "../dates";
import type { Day } from "../types";
import { packDay } from "./codec";
import { localDayNumber, splitTrack, type SplitHow } from "./split";
import type { DayTrack, TrackFile } from "./types";

/**
 * The organiser's own track: read a GPX or KML file, clean it, split it across the trip's days,
 * and save a light copy on each day. How to use it:
 *
 *   const file = await readTrackFile(pickedFile);            // parse.ts; throws TrackError
 *   const plan = importTrack(file, trip);                    // nothing is saved yet: show plan.days
 *   if (tracksFit(trip, plan.tracks))
 *     await repo().updateTrip(trip.id, { days: withTracks(fresh.days, plan.tracks) }, fresh);
 *
 *   day.track                       -> km, up, down, minutes
 *   pointsOf(day.track)             -> the line for the map ({ lat, lng, ele }[])
 *   profileOfTrack(day.track)       -> the height graph's profile
 *   toGpx(trip) / toGpx(trip, 2)    -> a GPX file of the whole trip, or of Day 2
 *
 * components/trip/TrackSheet.tsx is the screen that does all of this.
 */
export * from "./types";
export { isTrackFile, parseTrack, readTrackFile, MAX_TRACK_FILE_BYTES } from "./parse";
export { dropWild, measuredMetres, thin, JITTER_M, TOLERANCE_M, MAX_DAY_POINTS, ELE_TOLERANCE_M } from "./clean";
export { climbOf, distances, heightAt, metresBetween, profileOf, profileStats, smoothHeights, trackStats, CLIMB_STEP_M, SMOOTH_M } from "./stats";
export { cutAtStops, nightPins, splitByDates, splitTrack, PASS_M, type Split, type SplitHow } from "./split";
export { decodeHeights, encodeHeights, packDay, placesAlong, pointAlong, pointsOf, profileOfTrack } from "./codec";
export { hasTracks, trackBytes, tracksFit, tripBytes, withTracks, TRIP_RECORD_LIMIT, TRIP_RECORD_SAFE } from "./attach";
export { gpxFileName, toGpx } from "./gpx";
export { fmtClimbTime, fmtDistance, fmtHeight, profileSummary, FEET_PER_METRE, type ProfilePlace, type Units } from "./words";

export interface TrackImport {
  how: SplitHow;
  /** What to pass to withTracks: 0-based day index to that day's track. Only days the file covers. */
  tracks: Record<number, DayTrack>;
  /** The same, one entry per day of the trip (null: nothing for that day), for showing */
  days: (DayTrack | null)[];
  /** The day (1-based) the recording was laid out from */
  startDay: number;
  /** Can the organiser move the start day? (true unless the line was cut at the trip's own stops) */
  canShift: boolean;
  notes: string[];
  /** Wild points left out, and the loosest tolerance any day needed (metres) */
  dropped: number;
  toleranceM: number;
  /** Points in the file and points kept */
  from: number;
  to: number;
}

/** The trip day a recording made during the trip starts on; 1 when it was recorded some other time */
function startDayOf(file: TrackFile, trip: { startDate: string; days: Day[] }): number {
  const first = file.parts.flatMap((p) => p.points).find((p) => p.time !== undefined);
  if (!first) return 1;
  const start = parseISODate(trip.startDate);
  const tripDay0 = Math.floor(Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()) / 86_400_000);
  const day = localDayNumber(first) - tripDay0 + 1;
  return day >= 1 && day <= trip.days.length ? day : 1;
}

/**
 * importTrack for a file picked from one day ("add a track to Day 2"): a recording of a single day goes on that
 * day; one that covers several days is laid out as usual. `startDay` is the organiser's own choice and wins.
 */
export function importTrackFor(file: TrackFile, trip: { startDate: string; days: Day[] }, day: number | null, startDay: number | null = null): TrackImport {
  if (startDay) return importTrack(file, trip, { startDay });
  const plan = importTrack(file, trip);
  if (!day || Object.keys(plan.tracks).length !== 1 || plan.tracks[day - 1]) return plan;
  return importTrack(file, trip, { onlyDay: day });
}

/**
 * Works out what would be saved, without saving. `startDay` moves a day-by-day recording to
 * start on another day; `onlyDay` puts the whole file on one day.
 */
export function importTrack(file: TrackFile, trip: { startDate: string; days: Day[] }, opts: { startDay?: number; onlyDay?: number } = {}): TrackImport {
  const startDay = opts.onlyDay ?? opts.startDay ?? startDayOf(file, trip);
  const split = splitTrack(file, trip.days, { startDay, onlyDay: opts.onlyDay });
  const out: TrackImport = { how: split.how, tracks: {}, days: [], startDay, canShift: split.how !== "stops", notes: [...split.notes], dropped: 0, toleranceM: 0, from: 0, to: 0 };
  split.days.forEach((points, i) => {
    const packed = points ? packDay(points, { src: file.fileName || file.name }) : null;
    out.days.push(packed?.track ?? null);
    if (!packed) return;
    out.tracks[i] = packed.track;
    out.dropped += packed.dropped;
    out.toleranceM = Math.max(out.toleranceM, packed.toleranceM);
    out.from += packed.from;
    out.to += packed.to;
  });
  if (file.planned) out.notes.push("This file holds a planned route, not a recording, so it has no times.");
  return out;
}
