import type { LatLng } from "../types";
import { getDistanceUnit, KM_PER_MILE, type DistanceUnit } from "../units";
import { distanceM, isRough } from "./fixes";
import type { Fix } from "./types";

/** The pace walking times are worked out at: an easy 4 km an hour, a group with older travellers. */
export const WALK_KMH = 4;
/** Streets are not straight lines: the straight distance is stretched by this much. */
export const WALK_DETOUR = 1.3;
/** Past this many minutes nobody thinks of it as a walk, so no walking time is shown. */
export const MAX_WALK_MIN = 60;
/** Within this of a place (metres), with a sure reading, you are there. */
export const HERE_M = 50;
/** A reading must be at least this sure (metres) to say someone is there. */
export const HERE_ACCURACY_M = 50;

/** Minutes on foot, always an estimate: say "about". */
export function walkMinutes(meters: number): number {
  return Math.max(1, Math.ceil((meters * WALK_DETOUR) / ((WALK_KMH * 1000) / 60)));
}

/** "450 m", "1.1 km", "12 km"; in miles "400 ft", "0.7 mi". Short distances are rounded: a phone can't tell 453 m from 450. */
export function fmtMeters(meters: number, unit: DistanceUnit = getDistanceUnit()): string {
  const m = Math.max(0, meters);
  if (unit === "mi") {
    const mi = m / 1000 / KM_PER_MILE;
    if (mi < 0.1) return `${Math.max(50, Math.round((m * 3.28084) / 50) * 50)} ft`;
    return `${mi >= 10 ? Math.round(mi) : Math.round(mi * 10) / 10} mi`;
  }
  // From 995 m on it rounds to a whole kilometre
  if (m < 995) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  const km = m / 1000;
  return `${km >= 10 ? Math.round(km) : Math.round(km * 10) / 10} km`;
}

/** "Just now", "4 min ago", "2 h ago" */
export function fmtAge(ageMs: number): string {
  const min = Math.floor(Math.max(0, ageMs) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  return `${Math.round(min / 60)} h ago`;
}

export interface HowFar {
  meters: number;
  /** Missing when the reading is rough or the place is too far to walk */
  walkMin?: number;
  /** A sure reading, at the place */
  here: boolean;
  /** The reading is an area, not a point */
  rough: boolean;
  /** "450 m away, about 8 min walk" */
  line: string;
}

/**
 * Use a: how far I am from a stop or the meeting point, on my own phone. Works from the reading alone;
 * nothing is sent anywhere. null with no reading.
 */
export function howFar(fix: Fix | null, target: LatLng, now: number, unit: DistanceUnit = getDistanceUnit()): HowFar | null {
  if (!fix) return null;
  const meters = distanceM(fix, target);
  const rough = isRough(fix);
  const old = now - fix.at > 60_000 ? ` Position from ${fmtAge(now - fix.at)}.` : "";
  if (rough) return { meters, here: false, rough, line: `About ${fmtMeters(meters, unit)} away. Your phone only knows where you are to within ${fmtMeters(fix.accuracy, unit)}.${old}` };
  if (meters <= HERE_M && fix.accuracy <= HERE_ACCURACY_M) return { meters, here: true, rough, line: `You're here.${old}` };
  const walkMin = walkMinutes(meters);
  if (walkMin > MAX_WALK_MIN) return { meters, here: false, rough, line: `${fmtMeters(meters, unit)} away.${old}` };
  return { meters, walkMin, here: false, rough, line: `${fmtMeters(meters, unit)} away, about ${walkMin} min walk.${old}` };
}
