import { dateStyle, dayDate, dayForTimestamp, diffDays, fmtTime, fmtWeekdayMonthDay, hasDates, minutesOf, sortStops, tripEndISO } from "./dates";
import { haversineKm } from "./geo";
import { tripClock } from "./tripClock";
import type { PhotoTurn } from "./album";
import type { LatLng, Photo, Trip } from "./types";
import { going } from "./skipped";

/**
 * When and where on the trip a photo belongs. A camera writes the time on the wall where the photo was taken,
 * with no time zone. That wall time is kept with the photo (takenLocal), so it reads the same in every country:
 * read off the viewer's own clock, a sunrise in India was "7:04 PM" the day before in New York.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-28T05:34:10", the clock's own numbers */
export const wallText = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

function readWall(s: string | undefined): Date | null {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

type Taken = Pick<Photo, "takenAt" | "takenLocal">;
type TripDays = Pick<Trip, "startDate" | "days">;

/**
 * The clock where the photo was taken, as a Date whose own fields read it. A photo from before the wall time was
 * kept has only a moment: that is read on the trip's own clock. Null when the photo has no date.
 */
export function takenWall(p: Taken, trip: TripDays): Date | null {
  if (p.takenAt === null || p.takenAt === undefined) return null;
  return readWall(p.takenLocal) ?? tripClock(trip, new Date(p.takenAt));
}

/** The time of day on a clock, as this phone writes it */
export const clockTime = (d: Date): string => fmtTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`);

/** "Mon 28 Dec", with its year when the photo is from another year than the trip */
export function takenDay(wall: Date, trip: TripDays): string {
  const day = fmtWeekdayMonthDay(wall);
  const years = hasDates(trip) ? [trip.startDate.slice(0, 4), tripEndISO(trip).slice(0, 4)] : [String(new Date().getFullYear())];
  const year = String(wall.getFullYear());
  if (years.includes(year)) return day;
  return dateStyle().locale === "en-US" ? `${day}, ${year}` : `${day} ${year}`;
}

/** "Mon 28 Dec, 5:34 AM" */
export const takenWords = (wall: Date, trip: TripDays): string => `${takenDay(wall, trip)}, ${clockTime(wall)}`;

/** Its number in a row of photos without a day, and the date and time that are in it (lib/album.ts photoSays) */
export function turnOf(p: Taken, i: number, of: number, trip: TripDays): PhotoTurn {
  const wall = takenWall(p, trip);
  return { n: i + 1, of, time: wall ? takenWords(wall, trip) : undefined };
}

/** Before this hour a photo belongs to the evening before it (dayForTimestamp) */
const NIGHT_HOURS = 4;

/**
 * Where a photo stands in the album, as a moment on the trip's clock: when it was taken, if that is on the day it is
 * filed under. One without a date, or moved there by hand, stands with its stop; with no stop it closes the day.
 */
export function placedAt(p: Pick<Photo, "day" | "stopId" | "uploadedAt"> & Taken, trip: TripDays): number {
  const wall = takenWall(p, trip);
  if (p.day === null) return wall?.getTime() ?? p.uploadedAt;
  const date = dayDate(trip, p.day);
  const off = wall ? diffDays(wall, date) : NaN;
  if (wall && (off === 0 || (off === 1 && wall.getHours() < NIGHT_HOURS))) return wall.getTime();
  const stop = p.stopId ? trip.days[p.day - 1]?.stops.find((s) => s.id === p.stopId) : undefined;
  return date.getTime() + (stop ? minutesOf(stop.time) : 24 * 60 - 1) * 60_000;
}

/** GPS within this distance of a stop counts as "taken there". */
const NEAR_KM = 30;
/** This near, it was taken at that stop whatever the clock says */
const AT_KM = 1.5;

/**
 * Which stop a photo belongs to. The clock first: the latest stop that had started when it was taken (or the
 * day's first). A camera's location then corrects it:
 *  - right at a pinned stop, it is that stop
 *  - away from all of them, the nearest within 30 km, unless the stop the clock gives has no pin: how far that one
 *    is can't be known, and a hotel that is the day's only pin used to take every photo of the day
 */
export function stopForPhoto(trip: Pick<Trip, "days"> & { startDate?: string }, day: number, taken: number | Date | null, gps: LatLng | null): string | null {
  const stops = sortStops(going(trip.days[day - 1]?.stops ?? []));
  if (!stops.length) return null;
  const d = taken === null ? null : new Date(taken);
  // Past midnight on the page of the evening before: after its last stop
  const late = d && trip.startDate && diffDays(d, dayDate({ startDate: trip.startDate }, day)) === 1 ? 24 * 60 : 0;
  const min = d ? d.getHours() * 60 + d.getMinutes() + late : -1;
  /** Of these stops, the one the clock points at */
  const byClock = (list: typeof stops) => list.reduce((pick, s) => (minutesOf(s.time) <= min ? s : pick), list[0]);
  const then = byClock(stops);
  if (!gps) return then.id;
  const away = stops.flatMap((s) => (s.coords ? [{ s, km: haversineKm(gps, s.coords) }] : []));
  if (!away.length) return then.id;
  const km = Math.min(...away.map((x) => x.km));
  if (km > NEAR_KM || (km > AT_KM && !then.coords)) return then.id;
  // Two visits to one place in a day: the clock says which
  return byClock(away.filter((x) => x.km <= Math.max(km + 0.3, km * 1.05)).map((x) => x.s)).id;
}

/**
 * New dates for a trip: the photos that stood on the day they were taken go to the day that has that date now, and
 * those now outside the trip need a day again. One that somebody put on a day by hand stays on it.
 */
export function photosForNewDates(before: Pick<Trip, "startDate" | "days">, after: Pick<Trip, "startDate" | "days">, photos: Photo[]): { id: string; day: number | null; stopId: string | null }[] {
  if (before.startDate === after.startDate) return [];
  return photos.flatMap((p) => {
    const wall = takenWall(p, before);
    if (!wall || dayForTimestamp(before, wall) !== p.day) return [];
    const day = dayForTimestamp(after, wall);
    return day === p.day ? [] : [{ id: p.id, day, stopId: day === null ? null : stopForPhoto(after, day, wall, p.gps ?? null) }];
  });
}
