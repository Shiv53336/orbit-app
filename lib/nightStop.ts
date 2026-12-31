import { sortStops } from "./dates";
import { besideMourning } from "./mourning";
import { going } from "./skipped";
import type { Day, Stop } from "./types";

/** Where one sleeps, in the words plans use */
const STAY = /\b(?:hotel|hostel|motel|resort|lodge|inn|guest\s?house|home\s?stay|airbnb|villa|apartment|dharamshala|dharmashala|choultry|ashram|bhavan|bhawan|niwas|sadan|ryokan|riad|cabin|camp(?:site|ground)?|tents?|check[\s-]?in|(?:night|overnight)\s+(?:stay|halt)|stay)\b/i;
/** Leaving it is not sleeping there, and a meal at a hotel isn't either */
const NOT_STAY = /\b(?:check[\s-]?out|leave|leaving|depart\w*|vacate|breakfast|brunch|lunch|dinner|supper)\b/i;
/** Nobody spends the night at these */
const MEAL = /^(?:(?:early|late|quick)\s+)?(?:breakfast|brunch|lunch|dinner|supper|tea|coffee|snacks?|sleep|rest|relax|free|shopping)\b/i;
/** Words of a stay's name that say nothing about which one it is */
const COMMON = /^(?:hotel|hostel|resort|lodge|stay|night|guest|house|home|room|check|inn|the|and|near)$/;

const nameOf = (s: Stop): string => s.placeEn || s.place;
const words = (t: string): string[] => (t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !COMMON.test(w));

/**
 * The pinned stop where the group spends the night: its hotel, also when dinner comes after the check-in; without one
 * the day's last stop that is not a meal. Null when the day has no pin.
 */
export function nightStop(day: Pick<Day, "stops"> & Partial<Pick<Day, "stay" | "stayEn">>): Stop | null {
  const pinned = sortStops(going(day.stops)).filter((s) => s.coords);
  // A concentration camp or a refugee camp is no place where the group sleeps
  const stays = pinned.filter((s) => STAY.test(besideMourning(nameOf(s)) ?? nameOf(s)) && !NOT_STAY.test(nameOf(s)));
  const named = words(day.stayEn || day.stay || "");
  const isIt = (s: Stop) => named.length > 0 && words(nameOf(s)).some((w) => named.includes(w));
  const last = (list: Stop[]): Stop | undefined => list[list.length - 1];
  return last(stays.filter(isIt)) ?? last(stays) ?? last(pinned.filter((s) => !MEAL.test(nameOf(s).trim()))) ?? last(pinned) ?? null;
}

/** "Hotel", "Check-in", "Dinner": says nothing about where the group sleeps, so the plan's own words for the stay are better */
export const saysNoPlace = (name: string): boolean => MEAL.test(name.trim()) || /^(?:(?:the|our|your)\s+)?(?:hotel|room|stay|night\s+stay|check[\s-]?in|lodge|resort|homestay|camp)$/i.test(name.trim());
