import { deviceRegion } from "./phone";
import { pinsOfDay, zonesAround } from "./tripClock";
import type { LatLng, Trip } from "./types";

/** A number to ring in an emergency, and what it is sure to reach. */
export interface Emergency {
  number: string;
  what: string;
}

const ALL = "Police, ambulance, fire";
/** Where one of the services answers on another number too, the sheet does not promise that this one reaches all three */
const PLAIN = "Emergency number";

/**
 * Only countries we are sure of: a wrong emergency number is worse than none, so anywhere else the sheet shows the
 * numbers the agency saved and asks for the local one. The first is the one to ring when there is time for only one.
 */
const NUMBERS: Record<string, Emergency[]> = {
  IN: [
    { number: "112", what: PLAIN },
    { number: "108", what: "Ambulance" },
  ],
  DE: [
    { number: "112", what: "Ambulance, fire" },
    { number: "110", what: "Police" },
  ],
  CH: [
    { number: "144", what: "Ambulance" },
    { number: "117", what: "Police" },
    { number: "118", what: "Fire" },
  ],
  IT: [{ number: "112", what: PLAIN }],
  GB: [{ number: "112", what: ALL }],
  IE: [{ number: "112", what: ALL }],
  FR: [{ number: "112", what: ALL }],
  ES: [{ number: "112", what: ALL }],
  NL: [{ number: "112", what: ALL }],
  TR: [{ number: "112", what: ALL }],
};

/** Neighbours of those countries where 112 is answered as well: near such a border 112 is right on either side */
const ALSO_112 = new Set(
  ["Andorra", "Athens", "Brussels", "Budapest", "Copenhagen", "Lisbon", "Ljubljana", "Luxembourg", "Monaco", "Prague", "San_Marino", "Sofia", "Vaduz", "Vatican", "Vienna", "Warsaw", "Zagreb"].map((x) => `Europe/${x}`),
);

/** The table of zones is coarse. It puts Benapole, in Bangladesh, 17 km inside India: closer to a border than this, the country is not sure. */
const UNSURE_KM = 18;

/** Places abroad that the table has in India further in than that: south, west, north, east */
const NOT_INDIA = [
  [21.9, 91.85, 23.7, 92.35], // Bangladesh: Khagrachhari, Sajek
  [26.75, 91.35, 27, 91.65], // Bhutan: Samdrup Jongkhar
  [23.28, 93.34, 23.42, 93.5], // Myanmar: Rikhawdar
];
const astray = (c: LatLng) => NOT_INDIA.some(([s, w, n, e]) => c.lat >= s && c.lat <= n && c.lng >= w && c.lng <= e);

/**
 * The numbers to ring where the trip is on this day, from the places on its plan, never from the phone (the desk may
 * be in another country). None when the country is not known or not sure: a day that crosses a border, or a place so
 * close to one that the numbers of the wrong side might show.
 */
export function emergencyNumbers(trip: Pick<Trip, "days">, dayIdx: number): Emergency[] {
  const pins = pinsOfDay(trip.days, dayIdx);
  if (!pins.length || pins.some(astray)) return [];
  const zones = [...new Set(pins.flatMap((c) => zonesAround(c, UNSURE_KM)))];
  // "und": no language to fall back on
  const lists = zones.map((zone): Emergency[] | "112" | null => NUMBERS[deviceRegion(zone, "und") ?? ""] ?? (ALSO_112.has(zone) ? "112" : null));
  const own = lists[0];
  if (!own || own === "112") return [];
  if (lists.every((x) => x === own)) return own;
  // Near a border: only a number that is right on both sides. Swiss phones take 112 too, though it is not the first one there.
  const both = lists.every((x) => x === "112" || x === NUMBERS.CH || (x !== NUMBERS.IN && x?.some((n) => n.number === "112")));
  return both ? [{ number: "112", what: PLAIN }] : [];
}
