import type { LatLng } from "../types";
import type { ProfilePoint } from "./types";

/**
 * The sums that need no server: straight-line distance, climb from a height profile, and how long
 * a trek takes. Everything here is an estimate and is labelled so by whoever shows it.
 */

/** Straight-line metres between two points. */
export function metresBetween(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Metres along a line, point by point: sums[i] is the distance from the start to point i. */
export function alongLine(line: LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + metresBetween(line[i - 1], line[i]));
  return out;
}

/**
 * Metres climbed and descended along a profile. Height data wobbles by a few metres from sample
 * to sample, so a change only counts once it passes `noise` metres; without that a flat lakeside
 * path "climbs" hundreds of metres.
 */
export function climbOf(profile: ProfilePoint[], noise = 5): { climb: number; descent: number } {
  let climb = 0;
  let descent = 0;
  let ref = profile[0]?.height ?? 0;
  for (const p of profile) {
    const d = p.height - ref;
    if (d >= noise) climb += d;
    else if (-d >= noise) descent += -d;
    else continue;
    ref = p.height;
  }
  return { climb: Math.round(climb), descent: Math.round(descent) };
}

/**
 * The walking rule Orbit uses for a trek: Naismith's rule with Langmuir's corrections for going down.
 *  - 4 km an hour on the flat. Naismith's own figure is 5; 4 is a group carrying day packs.
 *  - plus 1 hour for every 600 m climbed (Naismith).
 *  - going down a gentle slope (5° to 12°) is quicker: take off 10 minutes for every 300 m descended.
 *  - going down a steep slope (over 12°) is slower: add 10 minutes for every 300 m descended.
 * It knows nothing of rests, altitude, snow or the group's fitness, which is why the organiser's
 * own time (Stop.legTime) always wins.
 */
export const HIKE_RULE = { flatKmh: 4, climbPerHour: 600, descentStep: 300, descentMinutes: 10, gentleDeg: 5, steepDeg: 12 } as const;

export interface HikeInput {
  metres: number;
  /** Heights along the way: the climb and the slope of each descent are read from it */
  profile?: ProfilePoint[];
  /** Without a profile: totals, with every descent taken at the leg's average slope */
  climb?: number;
  descent?: number;
}

const slopeDeg = (drop: number, run: number) => (run > 0 ? (Math.atan(drop / run) * 180) / Math.PI : 90);

export function hikeSeconds({ metres, profile, climb, descent }: HikeInput): number {
  const r = HIKE_RULE;
  const flat = (metres / 1000 / r.flatKmh) * 3600;
  let up = climb ?? 0;
  let gentle = 0;
  let steep = 0;
  if (profile && profile.length >= 2) {
    up = climbOf(profile).climb;
    // Each stretch that goes down, taken as a whole so sample noise does not change its slope
    let i = 0;
    while (i < profile.length - 1) {
      let j = i;
      while (j < profile.length - 1 && profile[j + 1].height < profile[j].height) j++;
      if (j > i) {
        const drop = profile[i].height - profile[j].height;
        const deg = slopeDeg(drop, profile[j].at - profile[i].at);
        if (deg > r.steepDeg) steep += drop;
        else if (deg >= r.gentleDeg) gentle += drop;
        i = j;
      } else i++;
    }
  } else if (descent) {
    const deg = slopeDeg(descent, metres);
    if (deg > r.steepDeg) steep = descent;
    else if (deg >= r.gentleDeg) gentle = descent;
  }
  const perStep = r.descentMinutes * 60;
  const total = flat + (up / r.climbPerHour) * 3600 + (steep / r.descentStep) * perStep - (gentle / r.descentStep) * perStep;
  // Downhill never makes a walk quicker than two thirds of its time on the flat
  return Math.round(Math.max(total, flat * (2 / 3)));
}

/**
 * The altitude an organiser wrote next to a place: "Namche Bazaar (3,440m)", "Lukla (2,860 m)",
 * "Base camp, altitude 5364 m", "Kedarnath (11,755 ft)". Metres, or null. Plain distances
 * ("500 m from the gate") are not altitudes: the number must be in brackets or follow a word
 * such as altitude or elevation.
 */
export function altitudeFromText(text: string | null | undefined): number | null {
  const t = text ?? "";
  const num = String.raw`(\d{1,2},\d{3}|\d{3,5})\s*(m|mt|mtr|mtrs|meters?|metres?|ft|feet)\b`;
  const bracketed = new RegExp(String.raw`\(\s*(?:alt(?:itude)?\.?|elev(?:ation)?\.?)?\s*${num}\s*(?:asl|above sea level)?\s*\)`, "i");
  const named = new RegExp(String.raw`\b(?:altitude|elevation|alt\.|elev\.)\s*(?:of|is|:)?\s*${num}`, "i");
  const m = bracketed.exec(t) ?? named.exec(t);
  if (!m) return null;
  const n = Number(m[1].replace(",", ""));
  const metres = /^f/i.test(m[2]) ? n * 0.3048 : n;
  return metres >= 0 && metres <= 9000 ? Math.round(metres) : null;
}

/** At most `max` samples, evenly picked, always with the first and the last. */
export function thinProfile(profile: ProfilePoint[], max = 48): ProfilePoint[] {
  if (profile.length <= max) return profile;
  const out: ProfilePoint[] = [];
  for (let i = 0; i < max; i++) out.push(profile[Math.round((i * (profile.length - 1)) / (max - 1))]);
  return out;
}

/** A profile as short text for saving with the trip: "0,2610;350,2640;…" (whole metres). */
export function packProfile(profile: ProfilePoint[], max = 48): string {
  return thinProfile(profile, max)
    .map((p) => `${Math.round(p.at)},${Math.round(p.height)}`)
    .join(";");
}

export function unpackProfile(packed: string | null | undefined): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  for (const part of (packed ?? "").split(";")) {
    const [at, height] = part.split(",").map(Number);
    if (Number.isFinite(at) && Number.isFinite(height) && part.includes(",")) out.push({ at, height });
  }
  return out;
}
