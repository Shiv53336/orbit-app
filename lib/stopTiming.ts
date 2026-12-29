import { asciiDigits } from "./digits";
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

/** What a box for a distance keeps while someone types: figures of any script, with a decimal mark ("6.3", "6,3", "1,234"). */
export const distanceChars = (typed: string): string => asciiDigits(typed).replace(/٫/g, ".").replace(/٬/g, ",").replace(/[^\d.,]/g, "").slice(0, 8);

/**
 * A distance as typed, to a tenth; null when the box has no number in it. A comma is the decimal mark too ("6,3"),
 * unless three figures follow it where the region writes 1,234 for a thousand and more. `decimal` is the region's own mark.
 */
export function readDistance(typed: string, decimal: "." | "," = "."): number | null {
  const s = distanceChars(typed);
  const marks = s.match(/[.,]/g) ?? [];
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const thousands = marks.length > 1 ? new Set(marks).size === 1 : marks.length === 1 && marks[0] !== decimal && s.length - last === 4;
  const plain = marks.length && !thousands ? `${s.slice(0, last).replace(/[.,]/g, "")}.${s.slice(last + 1)}` : s.replace(/[.,]/g, "");
  return /\d/.test(plain) ? Math.round(Number(`0${plain}`) * 10) / 10 : null;
}

/** A saved distance back into its box, with the region's decimal mark: 6.3, or 6,3 */
export const distanceText = (value: number, decimal: "." | "," = "."): string => String(Math.round(value * 10) / 10).replace(".", decimal);

/**
 * What is saved for the way to the next stop. Km replace Orbit's own km (legOverride), with the time typed beside them,
 * or 0 minutes when none was: then Orbit works the time out from these km (lib/geo.ts). A time alone keeps the map's km
 * and only replaces the time (legTime). Both are for this next stop only.
 */
export function legFromForm(km: number | null, minutes: number | null, nextId: string | null | undefined): Pick<Stop, "legOverride" | "legTime"> {
  if (!nextId) return { legOverride: null, legTime: null };
  if (km !== null && (km > 0 || (km === 0 && minutes))) return { legOverride: { km, minutes: minutes ?? 0, toStopId: nextId }, legTime: null };
  return { legOverride: null, legTime: minutes ? { minutes, toStopId: nextId } : null };
}
