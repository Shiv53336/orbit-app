import { legBetween } from "./geo";
import type { LatLng, Stop } from "./types";

import { DEFAULT_VISIT_MIN } from "./dayTimes";

export { clock, DEFAULT_VISIT_MIN, distinctSlots, fitDay } from "./dayTimes";

const LATEST = 23 * 60 + 45;
const DAY = 24 * 60;

/** A time for a new stop: kept within the day, and early enough to be seen as part of it */
export function hhmm(total: number): string {
  const m = Math.max(0, Math.min(LATEST, total));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export interface SuggestedTime {
  /** "HH:mm" */
  time: string;
  /** Why this time, for the hint under the field */
  why: string;
  /** Drive from the day's last stop to the new place, when both are on the map */
  driveMin: number | null;
}

/**
 * When a new stop probably happens: after the day's last stop (about an hour there,
 * plus the drive when both places are on the map), rounded up to 15 minutes.
 * An empty day starts at 09:00. Today, never earlier than the next quarter hour.
 */
export function suggestTime(dayStops: Stop[], newCoords: LatLng | null = null, nowMin: number | null = null): SuggestedTime {
  const sorted = [...dayStops].sort((a, b) => toMin(a.time) - toMin(b.time));
  const last = sorted[sorted.length - 1];
  let at: number;
  let why: string;
  let driveMin: number | null = null;
  if (!last) {
    at = 9 * 60;
    why = "Start of the day";
  } else {
    at = toMin(last.time) + DEFAULT_VISIT_MIN;
    if (newCoords && last.coords) {
      const leg = legBetween(last, { id: "new", time: "00:00", place: "", note: "", coords: newCoords });
      if (leg) driveMin = leg.minutes;
    }
    at += driveMin ?? 0;
    why = driveMin ? `After ${last.place} (about 1 h) and the drive` : `After ${last.place} (about 1 h)`;
  }
  at = Math.ceil(at / 15) * 15;
  if (nowMin !== null && nowMin > at) {
    at = Math.ceil((nowMin + 1) / 15) * 15;
    why = "Next quarter hour from now";
  }
  // After a last stop near midnight there is no later quarter hour: the same time then, never one before it
  const time = hhmm(at);
  return { time: last && toMin(time) < toMin(last.time) ? last.time : time, why, driveMin };
}

/**
 * "10:00" ± minutes, or null when that would be on another day: a stop at 11:50 PM can't be 15 minutes later. It
 * used to be pulled back to 11:45 PM, five minutes earlier than it was.
 */
export function nudgeTime(time: string, by: number): string | null {
  const at = toMin(time) + by;
  if (at < 0 || at >= DAY) return null;
  return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
}

/** What to say then, on the stop's sheet and on Add and Edit stop */
export const edgeOfDay = (by: number): string => (by > 0 ? "A stop can't go past midnight. Put it on the next day instead." : "The day starts at midnight. Put it on the day before instead.");
