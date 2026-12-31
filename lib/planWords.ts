import { dayDate, dayWithoutDate, fmtSpan, fmtTime, toISODate } from "./dates";
import { onTheWay, shortPlace } from "../components/trip/placeName";
import { besideMourning } from "./mourning";
import type { IconName } from "../components/ui/Icon";
import type { Stop, Trip } from "./types";

/** Short words for the Plan: a day in full, a stop as people say it, and the picture that stands for it. */

/** "Mon 28 December": the weekday, then the day and month in the order the phone uses (lib/dates.ts fmtSpan) */
export function sayDay(d: Date): string {
  const iso = toISODate(d);
  if (dayWithoutDate(d)) return fmtSpan(iso, iso);
  return `${weekdayOf(d)} ${fmtSpan(iso, iso)}`;
}

/** After a place's name, for a screen reader: a line through the old time is not read out */
export const nowAndWas = (now: string, was: string): string => `, now ${now}, was ${was}`;

/** "Mon", or "Monday". On a trip without dates "Day" (dateOf has its number), or "Day 2" */
export function weekdayOf(d: Date, form: "short" | "long" = "short"): string {
  const day = dayWithoutDate(d);
  if (day) return form === "short" ? "Day" : `Day ${day}`;
  return d.toLocaleDateString("en-US", { weekday: form });
}
/** The number under it: the day of the month, or of the trip while it has no dates */
export const dateOf = (d: Date): number => dayWithoutDate(d) || d.getDate();

/**
 * Whether what someone typed means this day of the trip, in any order and with long or short names: "Mar 13",
 * "13 march", "sat 13", "day 2". Every word has to fit, a word by how it starts and a number in full. `query` in small letters.
 */
export function saysDay(query: string, n: number, date: Date | null): boolean {
  const words = query.match(/[\p{L}]+|\d+/gu) ?? [];
  if (!words.length) return false;
  if (words[0] === "day") return words.length === 1 || (words.length === 2 && words[1] === String(n));
  if (!date) return false;
  const names = [date.toLocaleDateString("en-US", { weekday: "long" }), date.toLocaleDateString("en-US", { month: "long" })].map((w) => w.toLowerCase());
  return words.every((w) => (/\d/.test(w) ? w === String(date.getDate()) || w === String(date.getFullYear()) : /^(?:st|nd|rd|th)$/.test(w) || (w.length > 2 && names.some((x) => x.startsWith(w)))));
}

const MEAL = /\b(breakfast|brunch|lunch|dinner)\b/i;

/**
 * A stop as it is said in a sentence: "lunch" for "Lunch at Kashi Chat Bhandar", "Sarnath" for "Sarnath, Dhamek
 * Stupa", "BrijRama Palace" for "Check in at BrijRama Palace". A plain name that is not too long stays whole.
 */
export function sayStop(place: string): string {
  const meal = MEAL.exec(place);
  if (meal) return meal[1].toLowerCase();
  const base = place.split(/\s[—–-]\s|,|\(/)[0].trim();
  const short = shortPlace(place);
  return base.length <= 34 && base.toLowerCase().startsWith(short.toLowerCase()) ? base : short;
}

/** A stop that sets off for somewhere: "Leave for Asifabad", not "Tea stop on the way" */
const setsOff = (place: string): boolean => onTheWay(place) && !/\bon the way\b/i.test(place);

/** The same after "after", "before" and "close to": setting off for a place is not being there, so "leaving for Asifabad" */
export const sayWhen = (place: string): string => (setsOff(place) ? `leaving for ${shortPlace(place)}` : sayStop(place));

/** Which part of the day a free time is in: "After lunch", "On the way to Asifabad", "Before dinner", "Free all day" */
export function sayGap(after: string | null, before: string | null): string {
  if (after !== null) return setsOff(after) ? `On the way to ${shortPlace(after)}` : `After ${sayStop(after)}`;
  return before !== null ? `Before ${sayWhen(before)}` : "Free all day";
}

/**
 * A day in a sentence or on a button: "Saturday", and "Sat 13 March" on a trip that has two of them. `dated` always
 * gives the date, where the day is far from the one on screen.
 */
export function sayTripDay(trip: Pick<Trip, "startDate" | "days">, n: number, dated = false): string {
  const d = dayDate(trip, n);
  return dated || trip.days.length > 7 ? sayDay(d) : weekdayOf(d, "long");
}

/** What a stop that leaves for somewhere else is: "train" for "Train home". Null for any other stop. */
/** What may stand after "train" or "flight" when it is the ride: nothing, a number, "to Agra", "home" */
const RIDE_END = "(?=$|[\\s,:(–—-]*(?:$|\\p{N}|to\\b|home\\b|back\\b|from\\b|for\\b|at\\b|no\\b|number\\b|leaves\\b|departs\\b|\\p{Lu}{2,}|[-–—→(,]))";
const LEAVES: [RegExp, string][] = [
  // "Train home", "Morning train", "Rajdhani train 12301"; "Hanoi Train Street" and "The Flight Club" are places
  [new RegExp(`^(?:[\\p{L}'’]+\\s+){0,2}(?:[Ff]light|[Ff]ly|FLIGHT|FLY)${RIDE_END}`, "u"), "flight"],
  [new RegExp(`^(?:[\\p{L}'’]+\\s+){0,2}(?:[Tt]rain|TRAIN)${RIDE_END}`, "u"), "train"],
  [new RegExp(`^(?:[\\p{L}'’]+\\s+){0,2}(?:[Bb]us|BUS)${RIDE_END}`, "u"), "bus"],
  // "Flight Mumbai Goa", "Train Vande Bharat": it starts with the ride itself
  [/^(?:flight|fly)\s+\p{L}/iu, "flight"],
  [/^train\s+\p{L}/iu, "train"],
  [/^bus\s+\p{L}/iu, "bus"],
  [/^(?:[\p{L}'’]+\s+){0,2}(?:ferry|boat)\s+(?:to|home|back)\b/iu, "boat"],
  [/^(?:vuelo|vol|flug|volo|voo|vlucht)(?:\s|$)/iu, "flight"],
  [/^(?:tren|zug|treno|trem|comboio|trein)(?:\s|$)/iu, "train"],
];
/** "Train museum", "Bus stand tea", "Train Street", "Flight Club": places, not departures */
const NO_RIDE = /\b(?:museum|stand|station|stop|ride|street|club|cafe|café|bar|market|yard|graveyard|park|hall|world|village|house|school|simulator|spotting|view|viewpoint|restaurant|hotel|shop|depot|terminal)\b/i;
export function leavingBy(stop: Pick<Stop, "place" | "placeEn" | "leg">): string | null {
  if (stop.leg?.at === "from") return stop.leg.mode;
  const name = (stop.placeEn || stop.place).trim();
  // Where it goes may be a station or a market: only the words before that say what the stop is
  if (NO_RIDE.test(name.split(/\s(?:to|from|for)\s/i)[0])) return null;
  return LEAVES.find(([re]) => re.test(name))?.[1] ?? null;
}

/**
 * The stop is setting off, not a place to be at: "Leave Nagpur", "Leave for Asifabad", "Depart from the hotel". Once
 * its time has come the group is on the road, whether anyone ticked it or not.
 */
export const isSettingOff = (stop: Pick<Stop, "place" | "placeEn">): boolean =>
  /^(?:(?:early|late)\s+)?(?:leave|leaving|depart|departing|departure|set(?:ting)?\s+off|set(?:ting)?\s+out|start(?:ing)?\s+(?:from|for)|check[\s-]?out\s+and\s+(?:leave|drive)|salida\s+(?:de|a|para)|salir\s+(?:de|a|para)|départ|abfahrt|partenza)\b/iu.test((stop.placeEn || stop.place).trim()) && !/\b(?:lounge|gate|terminal|hall)\b/i.test(stop.placeEn || stop.place);

/** "train at 11:15 AM" for the last day of a trip that ends with a journey, else null. `stops` in time order. */
export function lastRide(stops: Stop[]): string | null {
  const last = stops[stops.length - 1];
  const by = last && leavingBy(last);
  return by ? `${by} at ${fmtTime(last.time)}` : null;
}

/** The plain drawing for a stop with no photo, from what its name says it is. */
const ICONS: [RegExp, IconName][] = [
  [/\b(hotel|resort|lodge|homestay|hostel|inn|guest ?house|check[\s-]?in|check[\s-]?out|night stay|camp|tent)\b/i, "bed"],
  [/\b(breakfast|brunch|lunch|dinner|restaurant|dhaba|food|snacks?|street food|thali|bhandar)\b/i, "utensils"],
  [/\b(coffee|caf[eé]|tea|chai|lassi|juice|bar|pub)\b/i, "coffee"],
  [/\b(trek|hike|walk|climb|summit|peak|trail|pass)\b/i, "flag"],
  [/\b(petrol|diesel|fuel|gas station|charging)\b/i, "fuel"],
  [/\b(car|cab|taxi|bus|drive|drop|pick[\s-]?up|toll|parking|jeep|scooter|bike)\b/i, "car"],
  [/\b(flight|fly|train|airport|station|ferry|depart|departure|arrive|arrival)\b/i, "navigate"],
  [/\b(shop|shops|shopping|market|bazaar|mall|souvenirs?)\b/i, "bag"],
  [/\b(sunrise|sunset|beach)\b/i, "sun"],
  [/\b(museum|show|concert|park|zoo|gallery)\b/i, "ticket"],
  [/\b(view ?point|photo|lookout)\b/i, "camera"],
];
export function stopIcon(stop: Pick<Stop, "place" | "placeEn">): IconName {
  const given = stop.placeEn || stop.place;
  const name = besideMourning(given) ?? given;
  return ICONS.find(([re]) => re.test(name))?.[1] ?? "pin";
}
