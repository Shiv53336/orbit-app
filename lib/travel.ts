import { haversineKm } from "./haversine";
import type { LatLng, Stop, StopChip } from "./types";

/**
 * How the group gets from one stop to the next. The plan has no field for it: it is read from
 * the words already there, so old trips need no change.
 *
 * 1. The next stop says how you get to it: "Fly to Lukla", "Trek to Phakding", "Train to Agra".
 * 2. Otherwise a travel chip on the stop you leave ("Car", "Walk", "✈️ Flight") says it, as the
 *    Days list shows it on the line between the two. A chip that only repeats how the stop itself
 *    was reached ("Fly to Lukla" + Flight) is not used for the way onward.
 * 3. Two airports in a row are a flight.
 * 4. Otherwise nothing is known and the leg is taken as a drive.
 *
 * An imported flight, train or boat leg says it outright (Stop.leg, set by lib/import/apply.ts): the AI pins
 * such a stop where it leaves from, while its name ("Flight to Varanasi") reads as if it stood at the far end.
 * Read by name alone, the cab before it became the flight and the flight a 1,500 km drive.
 */
export type TravelMode = "drive" | "walk" | "train" | "flight" | "boat";

const CHIP_WORDS: [TravelMode, RegExp][] = [
  ["drive", /^(?:car|cab|taxi|bus|coach|van|jeep|jeepney|auto|auto[\s-]?rickshaw|rickshaw|tuk[\s-]?tuk|bike|motorbike|scooter|uber|ola|lyft|grab|bolt|careem|gojek|didi|rapido|coche|autob[uú]s|voiture|auto|macchina|carro|ônibus|autocarro)s?$/iu],
  ["walk", /^(?:walk|walking|on foot|trek|trekking|hike|hiking|a pie|caminando|à pied|zu fuß|a piedi|a pé)s?$/iu],
  ["train", /^(?:train|metro|subway|underground|tube|tram|tramway|streetcar|trolley|light rail|monorail|mrt|lrt|bts|s-bahn|u-bahn|straßenbahn|cable car|gondola|funicular|ropeway|tren|zug|treno|trem|comboio|trein|métro|tranvía)s?$/iu],
  ["flight", /^(?:flight|plane|vuelo|vol|avion|avión|flug|volo|voo|vlucht)s?$/iu],
  ["boat", /^(?:ferry|boat|water taxi|vaporetto|barco|bateau|fähre|schiff|traghetto)s?$/iu],
];

/** Up to two words may come first ("Morning flight to Leh") and up to three before "to" ("Fly from Kathmandu to Lukla"). */
const arrival = (verbs: string) => new RegExp(`^(?:[\\p{L}'’]+\\s+){0,2}(?:${verbs})(?:\\s+[\\p{L}\\d'’-]+){0,3}\\s+to\\s`, "iu");
const ARRIVAL_WORDS: [TravelMode, RegExp][] = [
  ["flight", arrival("fly|flying|flight")],
  ["walk", arrival("trek|trekking|hike|hiking|walk|walking")],
  ["train", arrival("train|rail")],
  ["boat", arrival("ferry|boat|cruise|sail|sailing")],
  ["drive", arrival("drive|driving|bus|coach|cab|taxi|jeep")],
];
/** The same in other languages: "Vuelo a Palma", "Train à Lyon", "Zug nach Lyon", "Volo per Roma" */
const abroad = (words: string, to: string) => new RegExp(`^(?:[\\p{L}'’]+\\s+)?(?:${words})(?:\\s+[\\p{L}\\d'’-]+){0,3}\\s+(?:${to})\\s`, "iu");
const ABROAD: [TravelMode, RegExp][] = [
  ["flight", abroad("vuelo|volar|voo", "a|para|hacia|até")],
  ["flight", abroad("vol|avion", "à|a|au|aux|pour|vers")],
  ["flight", abroad("flug|fliegen|abflug|vlucht", "nach|naar")],
  ["flight", abroad("volo|aereo", "a|ad|per")],
  ["train", abroad("tren|trem|comboio", "a|para|hacia|até")],
  ["train", abroad("train|tgv|eurostar", "à|au|aux|pour|vers")],
  ["train", abroad("zug|bahn|ice|zugfahrt|trein", "nach|naar")],
  ["train", abroad("treno", "a|ad|per")],
  ["boat", abroad("ferry|ferri|barco", "a|para|hacia")],
  ["boat", abroad("ferry|bateau|traversier", "à|au|aux|pour|vers")],
  ["boat", abroad("fähre|schiff|überfahrt|veerboot", "nach|naar")],
  ["boat", abroad("traghetto|nave|aliscafo", "a|ad|per")],
  ["drive", abroad("autobús|autobus|coche|carro", "a|para|hacia")],
  ["drive", abroad("bus|autocar|voiture|route", "à|au|aux|pour|vers")],
  ["drive", abroad("bus|autofahrt|fahrt", "nach|naar")],
];

export interface TravelChip {
  chip: StopChip;
  /** The chip's own words, for the screen: "Car", "By cab", "Walk" */
  word: string;
  mode: TravelMode;
}

/** The chip that only says how the group travels ("Car", "🚗 By cab", "Trek"), if the stop has one. */
export function travelChip(chips: StopChip[] | undefined): TravelChip | null {
  for (const chip of chips ?? []) {
    const label = chip.text.replace(/^[^\p{L}]+/u, "").trim();
    const bare = label.replace(/^by\s+/i, "");
    const hit = CHIP_WORDS.find(([, re]) => re.test(bare));
    if (hit) return { chip, word: label.charAt(0).toUpperCase() + label.slice(1), mode: hit[0] };
  }
  return null;
}

/** "Fly to Lukla" is reached by flight, "Trek to Phakding" on foot. Null when the name doesn't say. */
export function arrivalMode(stop: Pick<Stop, "place" | "placeEn">): TravelMode | null {
  const name = (stop.placeEn || stop.place || "").trim();
  return ARRIVAL_WORDS.find(([, re]) => re.test(name))?.[0] ?? ABROAD.find(([, re]) => re.test(name))?.[0] ?? null;
}

const AIRPORT = /\b(?:airports?|aerodrome|airfield|airstrip|flughafen|luchthaven|lufthavn|lentokenttä|bandara)\b|a[eé]roport|aeropuerto|lotnisko|havaliman|空港|机场|機場|공항|हवाई अड्डा|विमानतळ|مطار|аэропорт/iu;
/** "Airport hotel", "Cafe near the airport", "Airport Road": beside one, not one */
const BESIDE = /\b(?:near|by|beside|opposite|hotel|inn|lodge|resort|road|rd|street|metro|market|restaurant|caf[eé]|parking|mall)\b/iu;
/** The stop is an airport, by its name. A note that mentions one says nothing about where the stop is. */
export function isAirport(stop: Pick<Stop, "place"> & Partial<Pick<Stop, "placeEn">>): boolean {
  const name = stop.placeEn || stop.place || "";
  return AIRPORT.test(name) && !BESIDE.test(name);
}
/** The stop is where trains leave from, or a train */
export const isStation = (stop: Pick<Stop, "place"> & Partial<Pick<Stop, "placeEn">>): boolean => /\b(?:railway|railroad|train|central|junction|rail)\b.*\b(?:station|junction)\b|\bjunction\b|\bexpress\b|\btrain\b|bahnhof|\bgare\b|estaci[oó]n|stazione|駅|火车站/iu.test(stop.placeEn || stop.place || "");

/** Two airports closer than this are a transfer by road (Gatwick and Heathrow) */
const HOP_KM = 100;
/** From an airport to a place this far off nobody drives in the time a plan gives it */
const FAR_KM = 600;
const ROAD_KMH = 100;
/** Two airports in a row are a flight, and so is an airport and a place too far off to be reached by road in time */
function flown(a: Leaver, b: Reached): boolean {
  const both = isAirport(a) && isAirport(b);
  if (!both && !isAirport(a) && !isAirport(b)) return false;
  if (!a.coords || !b.coords) return both && (a.placeEn || a.place).trim().toLowerCase() !== (b.placeEn || b.place).trim().toLowerCase();
  const km = haversineKm(a.coords, b.coords);
  if (both) return km > HOP_KM;
  const at = (t: string | undefined) => (t ? Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60 : NaN);
  const hours = at(b.time) - at(a.time);
  return km > FAR_KM && (!(hours > 0) || (km * 1.3) / hours > ROAD_KMH);
}
type Leaver = Pick<Stop, "place" | "placeEn" | "chips" | "leg"> & Partial<Pick<Stop, "coords" | "time">>;
type Reached = Pick<Stop, "place" | "placeEn" | "leg"> & Partial<Pick<Stop, "coords" | "time">>;

export interface LegWay {
  mode: TravelMode;
  /** Set when the mode comes from a chip on the stop the leg starts from */
  chip?: StopChip;
  /** What to call it on screen */
  word: string;
}

const MODE_WORD: Record<TravelMode, string> = { drive: "Drive", walk: "Walk", train: "Train", flight: "Flight", boat: "Boat" };

/** How the group gets from a to the next stop b, or null when the plan doesn't say (taken as a drive). */
export function legWay(a: Leaver, b: Reached): LegWay | null {
  // An imported flight, train or boat that stands where it leaves from: the way on from it is the leg itself…
  if (a.leg?.at === "from") {
    const own = travelChip(a.chips);
    return { mode: a.leg.mode, word: MODE_WORD[a.leg.mode], ...(own?.mode === a.leg.mode ? { chip: own.chip } : {}) };
  }
  // …and the way to it is not what its name says: "Flight to Varanasi" at Pune airport is reached by the cab before it
  const into = b.leg ? (b.leg.at === "to" ? b.leg.mode : null) : arrivalMode(b);
  if (into) return { mode: into, word: MODE_WORD[into] };
  const chip = travelChip(a.chips);
  // A chip that only repeats how the stop itself was reached says nothing about the way onward
  const reached = a.leg?.at === "to" ? a.leg.mode : arrivalMode(a);
  if (chip && reached !== chip.mode) return { mode: chip.mode, chip: chip.chip, word: chip.word };
  if (!b.leg && flown(a, b)) return { mode: "flight", word: MODE_WORD.flight };
  return null;
}

export function legMode(a: Leaver, b: Reached): TravelMode | null {
  return legWay(a, b)?.mode ?? null;
}

/** Only drives follow the road and go to the road router. A leg nobody described is taken as a drive. */
export function isRoadMode(mode: TravelMode | null | undefined): boolean {
  return !mode || mode === "drive";
}

/**
 * A guess for a leg that is not a drive, from the straight line between the two pins: how much longer
 * the real way is, and how fast it goes. Always shown as "≈", and only the distance is shown.
 */
export const OFF_ROAD: Record<Exclude<TravelMode, "drive">, { factor: number; kmh: number }> = {
  walk: { factor: 1.3, kmh: 4 },
  train: { factor: 1.2, kmh: 60 },
  boat: { factor: 1.1, kmh: 25 },
  flight: { factor: 1, kmh: 600 },
};

/** A longitude written so that it is on the near side of `ref`: Honolulu is at 202 for a flight from Auckland, not at -158. */
export const nearLng = (lng: number, ref: number): number => lng + Math.round((ref - lng) / 360) * 360;

/**
 * A gentle curve from a to b (a flight on the map), as points. Over the Pacific it goes the short way: the longitudes
 * then run on past 180.
 */
export function arcLine(a: LatLng, to: LatLng, steps = 24): LatLng[] {
  const b = { lat: to.lat, lng: nearLng(to.lng, a.lng) };
  const kx = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180) || 1;
  const dx = (b.lng - a.lng) * kx;
  const dy = b.lat - a.lat;
  // The control point sits off the middle of the straight line, a fifth of its length to one side
  const cx = (a.lng * kx + b.lng * kx) / 2 - dy * 0.2;
  const cy = (a.lat + b.lat) / 2 + dx * 0.2;
  const out: LatLng[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ lat: u * u * a.lat + 2 * u * t * cy + t * t * b.lat, lng: (u * u * a.lng * kx + 2 * u * t * cx + t * t * b.lng * kx) / kx });
  }
  out[0] = a;
  out[steps] = b;
  return out;
}
