import { getPrefs, setPrefs } from "./storage";

/**
 * Kilometres or miles, per device. Distances are always stored and worked out in km; only the words on
 * screen change. The choice is kept with the device's other preferences (storage.ts, like Light/Dark).
 * Until someone chooses, it follows the phone's region: the United States, the United Kingdom, Myanmar
 * and Liberia use miles.
 */
export type DistanceUnit = "km" | "mi";

export const KM_PER_MILE = 1.609344;

const MILE_REGIONS = new Set(["US", "GB", "MM", "LR"]);
/** Phones in India are often left on US or UK English: there the clock's zone wins, and it is km. */
const KM_ZONES = new Set(["Asia/Kolkata", "Asia/Calcutta"]);

function regionOf(tag: string): string | null {
  try {
    return new Intl.Locale(tag).region ?? null;
  } catch {
    return /[-_]([A-Za-z]{2})\b/.exec(tag)?.[1].toUpperCase() ?? null;
  }
}

/** Miles or km for a browser's languages (most wanted first) and, when known, its time zone. */
export function unitForRegion(languages: readonly string[], timeZone?: string | null): DistanceUnit {
  if (timeZone && KM_ZONES.has(timeZone)) return "km";
  const region = languages.map(regionOf).find(Boolean);
  return region && MILE_REGIONS.has(region) ? "mi" : "km";
}

/** What this browser's region uses. Outside a browser (tests, the build) it is km. */
export function defaultDistanceUnit(): DistanceUnit {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "km";
  let zone: string | null = null;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    zone = null;
  }
  return unitForRegion(navigator.languages?.length ? navigator.languages : [navigator.language ?? ""], zone);
}

export function getDistanceUnit(): DistanceUnit {
  const saved = getPrefs().distanceUnit;
  return saved === "km" || saved === "mi" ? saved : defaultDistanceUnit();
}

export function setDistanceUnit(unit: DistanceUnit): void {
  setPrefs({ distanceUnit: unit });
}

/** A distance kept in km, as a number in the unit: whole from 10 up, one decimal below. */
export function inUnit(km: number, unit: DistanceUnit): number {
  const v = unit === "mi" ? km / KM_PER_MILE : km;
  return v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
}

/** A distance kept in km, always whole: "1,234 km" or "767 mi". For the big numbers of the trip video, which count up. */
export function fmtWhole(km: number, unit: DistanceUnit = getDistanceUnit(), locale?: string): string {
  return `${Math.round(unit === "mi" ? km / KM_PER_MILE : km).toLocaleString(locale)} ${unitWord(unit)}`;
}

/** A number typed in the unit, as km for saving: to the metre, so that 2 miles come back as 2 and not as 1.9. */
export function toKm(value: number, unit: DistanceUnit): number {
  return Math.round((unit === "mi" ? value * KM_PER_MILE : value) * 1000) / 1000;
}

export const unitWord = (unit: DistanceUnit, long = false): string => (unit === "mi" ? (long ? "miles" : "mi") : "km");

/**
 * "345 km" or "214 mi"; "≈ " in front of a straight-line guess; and "under 1 km" (or "under 1 mi") for stops
 * that are next to each other, never "0 km".
 */
export function fmtDistance(km: number, estimated = false, unit: DistanceUnit = getDistanceUnit()): string {
  if (km < 1) return `under 1 ${unitWord(unit)}`;
  return `${estimated ? "≈ " : ""}${inUnit(km, unit).toLocaleString()} ${unitWord(unit)}`;
}
