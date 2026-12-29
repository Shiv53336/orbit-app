import { getPrefs, setPrefs } from "./storage";

/**
 * Kilometres or miles, per device. Distances are always stored and worked out in km; only the words on
 * screen change. The choice is kept with the device's other preferences (storage.ts, like Light/Dark).
 * Until someone chooses, it follows the phone's region and where its clock is: the United States, the United
 * Kingdom, Myanmar and Liberia use miles.
 */
export type DistanceUnit = "km" | "mi";

/** Times, dates and amounts are written with 0 to 9 on every phone, so distances are too; the commas stay the phone's own */
const FIGURES: Intl.NumberFormatOptions = { numberingSystem: "latn" };

export const KM_PER_MILE = 1.609344;

const MILE_REGIONS = new Set(["US", "GB", "MM", "LR"]);
/**
 * Where people measure in miles, by the phone's clock. English (US) and (UK) are set on phones in Berlin, Dubai and Pune
 * alike, and everyone there uses kilometres: miles need both the language and the place.
 */
const MILE_ZONES = /^(?:America\/(?:New_York|Detroit|Kentucky\/.+|Louisville|Indiana\/.+|Indianapolis|Fort_Wayne|Chicago|Menominee|North_Dakota\/.+|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak)|US\/.+|Pacific\/(?:Honolulu|Guam|Saipan|Pago_Pago)|Europe\/(?:London|Belfast|Jersey|Guernsey|Isle_of_Man)|GB|Asia\/(?:Yangon|Rangoon)|Africa\/Monrovia)$/;
/** A clock that says nothing about where the phone is */
const NO_PLACE = /^(?:UTC|GMT|Etc\/.*|[A-Z]{3}\d?(?:[A-Z]{3})?)$/;

function regionOf(tag: string): string | null {
  try {
    return new Intl.Locale(tag).region ?? null;
  } catch {
    return /[-_]([A-Za-z]{2})\b/.exec(tag)?.[1].toUpperCase() ?? null;
  }
}

/** Miles or km for a browser's languages (most wanted first) and, when known, its time zone. */
export function unitForRegion(languages: readonly string[], timeZone?: string | null): DistanceUnit {
  if (timeZone && !NO_PLACE.test(timeZone) && !MILE_ZONES.test(timeZone)) return "km";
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
  return `${Math.round(unit === "mi" ? km / KM_PER_MILE : km).toLocaleString(locale, FIGURES)} ${unitWord(unit)}`;
}

/** A number typed in the unit, as km for saving: to the metre, so that 2 miles come back as 2 and not as 1.9. */
export function toKm(value: number, unit: DistanceUnit): number {
  return Math.round((unit === "mi" ? value * KM_PER_MILE : value) * 1000) / 1000;
}

export const unitWord = (unit: DistanceUnit, long = false): string => (unit === "mi" ? (long ? "miles" : "mi") : "km");

/**
 * "345 km" or "214 mi"; "≈ " in front of a straight-line guess; and "under 1 km" (or "under 0.5 mi") for stops
 * that are next to each other, never "0 km".
 */
export function fmtDistance(km: number, estimated = false, unit: DistanceUnit = getDistanceUnit()): string {
  // Below the shortest length told in figures. In miles that is half of one: 0.9 km read "under 1 mi" and 1 km "0.6 mi"
  if (unit === "mi" ? inUnit(km, unit) < 0.5 : km < 1) return `under ${unit === "mi" ? "0.5" : "1"}\u00a0${unitWord(unit)}`;
  // The sign, the number and its unit stay on one line
  return `${estimated ? "≈\u00a0" : ""}${inUnit(km, unit).toLocaleString(undefined, FIGURES)}\u00a0${unitWord(unit)}`;
}
