import { fmtDistance, getDistanceUnit, type DistanceUnit } from "../units";

/**
 * Walking time from a straight-line distance. It is an estimate and is always shown as one.
 *
 *   minutes = metres x WALK_FACTOR / GROUP_M_PER_MIN, rounded up
 *
 * WALK_FACTOR 1.3: streets and paths are rarely straight (the same factor lib/geo.ts uses for roads).
 * GROUP_M_PER_MIN 67: 4 km an hour, a tour group's pace rather than one brisk walker's.
 * So 250 m in a straight line reads "about 5 min". Hills, crowds and a closed gate are not in it.
 */
export const WALK_FACTOR = 1.3;
export const GROUP_M_PER_MIN = 4000 / 60;
/** Past this many minutes a walk is shown as a distance: nobody plans a 40-minute walk to a cash machine by the minute */
export const WALK_SHOWN_UP_TO_MIN = 20;

export function walkMinutes(metres: number): number {
  return Math.max(1, Math.ceil((metres * WALK_FACTOR) / GROUP_M_PER_MIN));
}

/** "about 5 min" or, when it is far, "about 2.4 km" or "about 1.5 mi" (the distance to walk, with the factor in) */
export function walkText(metres: number, unit: DistanceUnit = getDistanceUnit()): string {
  const min = walkMinutes(metres);
  if (min <= WALK_SHOWN_UP_TO_MIN) return `about ${min} min`;
  return `about ${fmtDistance((metres * WALK_FACTOR) / 1000, false, unit)}`;
}
