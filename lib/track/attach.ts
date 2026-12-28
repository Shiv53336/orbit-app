import type { Day } from "../types";
import type { DayTrack } from "./types";

/**
 * Tracks live on the days of the trip (Day.track), so they are saved, merged and synced with the
 * plan and need nothing else to work offline. That only holds while they stay small: Firestore
 * refuses a trip record over 1 MB (1,048,576 bytes).
 *
 * Measured in track.test.ts, on made-up recordings (no real file was available here):
 *   a smooth 14-day trek, 25,600 points recorded every 5 seconds: 330 points kept, 3.2 KB, 0.3 % of the limit
 *   the ceiling, 14 days each so twisty it needs nearly all 250 points: 15.6 KB, 1.5 % of the limit
 * So about 1.1 KB a day at worst: 34 KB for a 30-day trip. Real trails should land between the two.
 */

/** Firestore's limit for one document */
export const TRIP_RECORD_LIMIT = 1_048_576;
/** Tracks are refused when the trip record would pass this with them: the rest is headroom for the plan to grow */
export const TRIP_RECORD_SAFE = 800_000;

const bytes = (v: unknown): number => {
  const s = JSON.stringify(v) ?? "";
  // UTF-8 length without needing TextEncoder: these strings are almost all ASCII
  let n = s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c > 0x7f) n += c > 0x7ff ? 2 : 1;
  }
  return n;
};

/** About how many bytes the tracks on these days take in the trip record */
export function trackBytes(days: Pick<Day, "track">[]): number {
  return days.reduce((sum, d) => sum + (d.track ? bytes(d.track) + 8 : 0), 0);
}

/** About how many bytes a trip record takes (its JSON; Firestore's own count runs a little lower for numbers) */
export function tripBytes(trip: unknown): number {
  return bytes(trip);
}

/**
 * The days with these tracks set. Keys are 0-based day indexes; a DayTrack replaces what the day
 * had, null takes the day's track away, a day not named is left as it is.
 */
export function withTracks(days: Day[], tracks: Record<number, DayTrack | null | undefined>): Day[] {
  return days.map((d, i) => {
    const t = tracks[i];
    if (t === undefined) return d;
    if (t === null) {
      if (!d.track) return d;
      const { track: _gone, ...rest } = d;
      return rest;
    }
    return { ...d, track: t };
  });
}

/** Would the trip still be a safe size with these tracks on it? */
export function tracksFit(trip: { days: Day[] }, tracks: Record<number, DayTrack | null | undefined>): boolean {
  return tripBytes({ ...trip, days: withTracks(trip.days, tracks) }) <= TRIP_RECORD_SAFE;
}

/** Does any day carry a track? */
export function hasTracks(days: Pick<Day, "track">[]): boolean {
  return days.some((d) => !!d.track);
}
