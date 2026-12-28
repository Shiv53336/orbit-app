import { legBetween } from "./geo";
import type { LatLng, Stop } from "./types";

export { clock, distinctSlots, fitDay } from "./dayTimes";

/** How long Orbit assumes a stop lasts when nothing says otherwise. */
export const DEFAULT_VISIT_MIN = 60;
const LATEST = 23 * 60 + 45;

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
  return { time: hhmm(at), why, driveMin };
}

/** "10:00" ± minutes, kept within the day. */
export function nudgeTime(time: string, by: number): string {
  return hhmm(toMin(time) + by);
}
