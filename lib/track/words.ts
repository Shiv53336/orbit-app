import { inUnit, unitWord, type DistanceUnit } from "../units";
import { profileStats } from "./stats";
import type { HeightProfile } from "./types";

/**
 * Words for distances and heights on a track. They follow the device's km or miles choice
 * (lib/units.ts): with km, heights are in metres; with miles, in feet.
 */
export type Units = DistanceUnit;

export const FEET_PER_METRE = 3.28084;

/** "3,440 m" or "11,286 ft" */
export function fmtHeight(metres: number, unit: Units = "km"): string {
  return unit === "mi" ? `${Math.round(metres * FEET_PER_METRE).toLocaleString("en-US")} ft` : `${Math.round(metres).toLocaleString("en-US")} m`;
}

/** Metres along a trail: "11 km", "2.4 km", "800 m"; with miles "6.8 mi", "0.5 mi" */
export function fmtDistance(metres: number, unit: Units = "km"): string {
  if (unit === "km" && metres < 950) return `${Math.max(0, Math.round(metres / 10) * 10)} m`;
  // A tenth of a mile is 161 m: below that the length is told in feet
  if (unit === "mi" && metres < 160) return `${Math.max(0, Math.round((metres * FEET_PER_METRE) / 10) * 10)} ft`;
  const v = inUnit(metres / 1000, unit);
  return `${v.toLocaleString("en-US")} ${unitWord(unit)}`;
}

/** "6 h", "1 h 10 min", "45 min" */
export function fmtClimbTime(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** A named point along the profile, for "highest point at Namche Bazaar" */
export interface ProfilePlace {
  /** Metres from the start */
  d: number;
  name: string;
}

/**
 * The graph in one or two sentences, for screen readers and for anyone who wants the numbers:
 * "Climbs 830 m and drops 40 m over 11 km. Highest point 3,440 m at Namche Bazaar."
 */
export function profileSummary(profile: HeightProfile, opts: { unit?: Units; startName?: string; endName?: string; places?: ProfilePlace[] } = {}): string {
  const unit = opts.unit ?? "km";
  if (profile.d.length < 2) return "No height data for this stretch.";
  const s = profileStats(profile);
  const over = `over ${fmtDistance(s.metres, unit)}`;
  const first =
    s.up >= 1 && s.down >= 1
      ? `Climbs ${fmtHeight(s.up, unit)} and drops ${fmtHeight(s.down, unit)} ${over}.`
      : s.up >= 1
        ? `Climbs ${fmtHeight(s.up, unit)} ${over}.`
        : s.down >= 1
          ? `Drops ${fmtHeight(s.down, unit)} ${over}.`
          : `Level ${over}.`;
  // The highest point takes the name of a place within 3% of the way (at least 150 m) of it
  const reach = Math.max(150, s.metres * 0.03);
  const named: ProfilePlace[] = [...(opts.places ?? [])];
  if (opts.startName) named.push({ d: profile.d[0], name: opts.startName });
  if (opts.endName) named.push({ d: profile.d[profile.d.length - 1], name: opts.endName });
  const near = named.filter((p) => Math.abs(p.d - s.highAt) <= reach).sort((a, b) => Math.abs(a.d - s.highAt) - Math.abs(b.d - s.highAt))[0];
  const where = near ? ` at ${near.name}` : `, ${fmtDistance(s.highAt - profile.d[0], unit)} from the start`;
  return `${first} Highest point ${fmtHeight(s.high, unit)}${where}.`;
}
