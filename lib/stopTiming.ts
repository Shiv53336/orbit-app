import type { Stop } from "./types";

/** The stop form's own times: how the travel to the next stop, and the stay, are read from the boxes and saved. */

/** "1" and "30" as minutes; null when both boxes are empty or add up to nothing */
export function minutesFrom(hours: string, minutes: string): number | null {
  const total = (Number(hours) || 0) * 60 + (Number(minutes) || 0);
  return total > 0 ? total : null;
}

/** Minutes back into the two boxes */
export function hoursAndMinutes(total: number | null | undefined): { h: string; m: string } {
  if (!total) return { h: "", m: "" };
  return { h: total >= 60 ? String(Math.floor(total / 60)) : "", m: total % 60 ? String(total % 60) : "" };
}

/**
 * What is saved for the way to the next stop. Km and a time replace Orbit's own km and time (legOverride);
 * a time alone keeps the map's km and only replaces the time (legTime). Both are for this next stop only.
 */
export function legFromForm(km: number | null, minutes: number | null, nextId: string | null | undefined): Pick<Stop, "legOverride" | "legTime"> {
  if (!nextId || !minutes) return { legOverride: null, legTime: null };
  if (km !== null && km >= 0) return { legOverride: { km: Math.round(km), minutes, toStopId: nextId }, legTime: null };
  return { legOverride: null, legTime: { minutes, toStopId: nextId } };
}
