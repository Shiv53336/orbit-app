import { roadFor } from "./roads";
import { altitudeFromText, hikeSeconds } from "./routing/estimate";
import { legKind } from "./routing/kinds";
import { OFF_ROAD, isRoadMode, legMode, type TravelMode } from "./travel";
import type { Day, LatLng, Leg, Stop, Trip } from "./types";
import { fmtDistance, getDistanceUnit, type DistanceUnit } from "./units";
import { haversineKm } from "./haversine";
import { going } from "./skipped";

export { haversineKm };

/**
 * Route maths for the itinerary. Legs the group typed in win; then the road
 * route fetched for the pair (roads.ts); otherwise a stop pair with coordinates
 * gets a straight-line estimate scaled for Indian highways. Estimates are always
 * labelled "≈" in the UI. A leg that is not a drive (a flight, a train, a boat, a walk: see
 * travel.ts) never uses the road route: it gets its own straight-line guess.
 */

export const ROAD_FACTOR = 1.3;
export const AVG_KMH = 45;


export interface LegInfo extends Leg {
  estimated: boolean;
  /** Measured along the real road (router) */
  road?: boolean;
  /**
   * The distance can't be right for the time between the two stops (a pin is
   * probably on the wrong place). The UI asks to check the pin instead of
   * showing the number, and the day's total leaves it out.
   */
  suspect?: boolean;
  /** How the group travels this leg, when the plan says (travel.ts). Not set: taken as a drive. */
  mode?: TravelMode;
  /** The minutes are the organiser's own (Stop.legTime): they can be shown whatever the km is */
  timeTyped?: boolean;
  /** The minutes come from the walking rule (lib/routing/estimate.ts): a trek's hours, always shown as "about" */
  rule?: boolean;
  /** Metres climbed and descended on a walk or trek routed on foot */
  up?: number;
  down?: number;
}

/** Fastest believable average by road, stop time included. */
export const MAX_ROAD_KMH = 140;
/** With no times to go by, a longer hop within one day is taken as a wrong pin. */
export const MAX_UNTIMED_KM = 700;

const hm = (t: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const FLIES = /\b(fl(y|ight|ights)|airport|airline|train|rail|railway|express)\b/i;
const flies = (s: Stop) => FLIES.test(`${s.place} ${s.note} ${(s.chips ?? []).map((c) => c.text).join(" ")}`);

/**
 * The import marks a time the plan didn't give ("⏱️ Time estimated", "⏱️ No time in the plan": lib/import/apply.ts).
 * Such a time only keeps the stop's place in the day: the AI spaces them an hour apart, whatever the distance.
 */
const GUESSED_TIME = /time estimated|no time in the plan/i;
export const timeIsGuessed = (s: Pick<Stop, "chips" | "said">): boolean => !!s.said || (s.chips ?? []).some((c) => GUESSED_TIME.test(c.text));

/**
 * True when km between a and b can't be covered in the time between them by road.
 * Only times the plan really gave are held against the km. With a guessed time on either stop the speed
 * says nothing (Hyderabad 09:00 to Srisailam "10:00", 197 km, is a real drive, and was hidden from the day's
 * km as a wrong pin), so the leg is judged as if it had no times: by distance alone.
 */
export function legLooksWrong(a: Stop, b: Stop, km: number): boolean {
  if (km <= 0 || flies(a) || flies(b)) return false;
  const from = hm(a.time);
  const to = hm(b.time);
  if (from !== null && to !== null && to > from && !timeIsGuessed(a) && !timeIsGuessed(b)) return km / ((to - from) / 60) > MAX_ROAD_KMH;
  return km > MAX_UNTIMED_KM;
}

/** The organiser's own time for the leg from a to b ("6 h" for a trek day), while b is still the next stop. */
export function typedLegMinutes(a: Pick<Stop, "legTime">, b: Pick<Stop, "id">): number | null {
  const t = a.legTime;
  return t && t.minutes > 0 && (!t.toStopId || t.toStopId === b.id) ? Math.round(t.minutes) : null;
}

/**
 * The way from stop a to the next stop b: a drive unless the plan says otherwise. The organiser's own
 * time for the leg (Stop.legTime) replaces whatever time Orbit worked out, so every total uses it.
 */
export function legBetween(a: Stop, b: Stop): LegInfo | null {
  const leg = computedLeg(a, b);
  const own = typedLegMinutes(a, b);
  return leg && own !== null ? { ...leg, minutes: own, timeTyped: true, rule: undefined } : leg;
}

/** Minutes for a distance typed without a time */
const minutesFor = (km: number, mode: TravelMode | undefined): number => Math.max(5, Math.round(((km / (mode && mode !== "drive" ? OFF_ROAD[mode].kmh : AVG_KMH)) * 60) / 5) * 5);

function computedLeg(a: Stop, b: Stop): LegInfo | null {
  const mode = legMode(a, b) ?? undefined;
  const typed = a.legOverride;
  if (typed && (!typed.toStopId || typed.toStopId === b.id)) return { km: typed.km, minutes: typed.minutes || minutesFor(typed.km, mode), estimated: false, mode };
  if (!a.coords || !b.coords) return null;
  if (mode && mode !== "drive") {
    // A walk or trek the route server worked out on foot: the real path, with its climb
    const path = mode === "walk" ? roadFor(a, b) : null;
    if (path) return withCheck(a, b, { km: path.km, minutes: path.minutes, estimated: false, road: true, mode, ...(legKind(a, b) === "hike" ? { rule: true } : {}), ...(path.up !== undefined ? { up: path.up, down: path.down ?? 0 } : {}) });
    // Not a drive: the road route would be wrong, so it is a straight-line guess for that way of travelling
    const { factor, kmh } = OFF_ROAD[mode];
    const far = haversineKm(a.coords, b.coords) * factor;
    const km = far >= 10 ? Math.round(far) : Math.round(far * 10) / 10;
    if (km < 1 && mode !== "walk") return { km: 0, minutes: 5, estimated: true, mode };
    let minutes = (far / kmh) * 60;
    const hike = legKind(a, b) === "hike";
    let climb: { up: number; down: number } | null = null;
    if (hike) {
      // A trek: the walking rule, with the climb when both places give their altitude ("Namche Bazaar (3,440m)")
      const from = altitudeFromText(a.placeEn || a.place);
      const to = altitudeFromText(b.placeEn || b.place);
      const rise = from !== null && to !== null ? to - from : 0;
      if (from !== null && to !== null) climb = { up: Math.max(0, rise), down: Math.max(0, -rise) };
      minutes = hikeSeconds({ metres: far * 1000, climb: Math.max(0, rise), descent: Math.max(0, -rise) }) / 60;
    }
    const leg: LegInfo = { km, minutes: Math.max(5, Math.round(minutes / 5) * 5), estimated: true, mode, ...(hike ? { rule: true } : {}), ...(climb ?? {}) };
    return mode === "walk" ? withCheck(a, b, leg) : leg;
  }
  const road = roadFor(a, b);
  if (road) return withCheck(a, b, { km: road.km, minutes: road.minutes, estimated: false, road: true, mode });
  const km = Math.round(haversineKm(a.coords, b.coords) * ROAD_FACTOR);
  if (km < 1) return { km: 0, minutes: 5, estimated: true, mode };
  return withCheck(a, b, { km, minutes: Math.max(5, Math.round((km / AVG_KMH) * 60 / 5) * 5), estimated: true, mode });
}

/**
 * True when the leg's time can be shown: a drive (measured, typed or guessed), or any leg whose time the
 * organiser typed. The guessed time of a flight, train, boat or walk is kept for "running late" only.
 */
export function legTimeKnown(leg: LegInfo): boolean {
  return !leg.suspect && leg.minutes > 0 && (isRoadMode(leg.mode) || !leg.estimated || !!leg.timeTyped);
}

/** A leg whose time is on screen: known (above), or a trek's hours from the walking rule, which are shown as "about". */
const legTimeShown = (leg: LegInfo): boolean => legTimeKnown(leg) || (!!leg.rule && !leg.suspect && leg.minutes > 0);

/** "212 km · 4h 30m", "≈ 9 km · about 3h 40m" (a trek, by the walking rule), "≈ 9 km" (no time for a guessed walk or flight), "under 1 km". */
export function fmtLeg(leg: LegInfo, unit: DistanceUnit = getDistanceUnit()): string {
  const far = fmtKm(leg.km, leg.estimated, unit);
  return legTimeShown(leg) && leg.km >= 1 ? `${far} · ${leg.rule ? "about " : ""}${fmtDrive(leg.minutes)}` : far;
}

function withCheck(a: Stop, b: Stop, leg: LegInfo): LegInfo {
  return legLooksWrong(a, b, leg.km) ? { ...leg, suspect: true } : leg;
}

export interface DayRoute {
  /** legs[i] = stop i -> stop i+1 */
  legs: (LegInfo | null)[];
  km: number;
  minutes: number;
  /**
   * Time on the way, when it can be shown for every leg that has a distance: drives, and other legs whose time
   * was typed (legTimeKnown). 0 when one leg's time is only a guess (a flight, a walk): a total that leaves
   * part of the day out would read as the time for all of its km.
   */
  travelMinutes: number;
  /** The same with a trek's hours by the walking rule counted in. Only set when there are some: show it as "about". */
  aboutMinutes?: number;
  estimated: boolean;
  known: boolean;
  /** Legs left out of km because a pin looks wrong */
  suspect: number;
  /** The plan's own drives with stops on the way, from stop `from` to stop `to`: each counts once, in place of the legs in it */
  drives: { from: number; to: number; km: number; minutes: number }[];
}

/** The plan's drives that run past one stop or more, while the stop each ends at still comes later that day. */
export function planDrives(stops: Pick<Stop, "id" | "drive">[]): DayRoute["drives"] {
  const out: DayRoute["drives"] = [];
  let done = 0;
  stops.forEach((s, i) => {
    if (!s.drive || i < done) return;
    const to = stops.findIndex((x) => x.id === s.drive!.toStopId);
    if (to <= i) return;
    out.push({ from: i, to, km: s.drive.km, minutes: s.drive.minutes });
    done = to;
  });
  return out;
}

export function dayRoute(stops: Stop[]): DayRoute {
  const drives = planDrives(stops);
  const inDrive = (i: number) => drives.some((d) => i >= d.from && i < d.to);
  const legs: (LegInfo | null)[] = [];
  let km = 0;
  let minutes = 0;
  let travelMinutes = 0;
  let timeUnknown = false;
  let about = 0;
  let ruled = false;
  let aboutUnknown = false;
  let estimated = false;
  let known = false;
  let suspect = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const leg = legBetween(stops[i], stops[i + 1]);
    legs.push(leg);
    if (inDrive(i)) continue;
    if (leg?.suspect) suspect++;
    else if (leg) {
      km += leg.km;
      minutes += leg.minutes;
      if (legTimeKnown(leg)) travelMinutes += leg.minutes;
      else if (leg.km >= 1) timeUnknown = true;
      if (legTimeShown(leg)) about += leg.minutes;
      else if (leg.km >= 1) aboutUnknown = true;
      ruled ||= !!leg.rule;
      estimated ||= leg.estimated;
      known = true;
    }
  }
  // A stop with no pin has no leg to it or from it, and the day lost both: a 200 km day with one unpinned stop
  // in the middle showed about 5 km. The distance is still there between the pinned stops on either side of it,
  // so that hop is counted once, as an estimate with no time (the stop in between is somewhere along it).
  let from = -1;
  stops.forEach((s, i) => {
    if (!s.coords) return;
    if (from >= 0 && i - from > 1 && !Array.from({ length: i - from }, (_, k) => from + k).some(inDrive) && legs.slice(from, i).every((l) => l === null)) {
      const across = legBetween(stops[from], s);
      if (across && !across.suspect) {
        km += across.km;
        minutes += across.minutes;
        if (across.km >= 1) timeUnknown = aboutUnknown = true;
        estimated = true;
        known = true;
      }
    }
    from = i;
  });
  for (const d of drives) {
    km += d.km;
    minutes += d.minutes;
    if (d.minutes) {
      travelMinutes += d.minutes;
      about += d.minutes;
    } else timeUnknown = aboutUnknown = true;
    known = true;
  }
  // To a tenth, so a day with one 2 mile way says 2 miles too; a guessed distance stays whole
  return { legs, drives, km: estimated ? Math.round(km) : Math.round(km * 10) / 10, minutes, travelMinutes: timeUnknown ? 0 : travelMinutes, ...(ruled && !aboutUnknown && about > 0 ? { aboutMinutes: about } : {}), estimated, known, suspect };
}

/** "212 km · 4h 30m" for a day or the trip, "about 5h" with a trek in it; the time is left out when none is known. */
export function fmtRoute(r: { km: number; travelMinutes: number; aboutMinutes?: number; estimated: boolean }, unit: DistanceUnit = getDistanceUnit()): string {
  const far = fmtKm(r.km, r.estimated, unit);
  if (r.aboutMinutes && r.km >= 1) return `${far} · about ${fmtDrive(r.aboutMinutes)}`;
  return r.travelMinutes > 0 && r.km >= 1 ? `${far} · ${fmtDrive(r.travelMinutes)}` : far;
}

export function tripRoute(trip: Pick<Trip, "days">, sort: (s: Stop[]) => Stop[]): { km: number; minutes: number; travelMinutes: number; aboutMinutes?: number; stops: number; estimated: boolean; known: boolean } {
  let km = 0;
  let minutes = 0;
  let travelMinutes = 0;
  let stops = 0;
  let estimated = false;
  let known = false;
  let timeUnknown = false;
  let about = 0;
  let ruled = false;
  let aboutUnknown = false;
  for (const d of trip.days) {
    const day = going(d.stops);
    const r = dayRoute(sort(day));
    km += r.km;
    minutes += r.minutes;
    travelMinutes += r.travelMinutes;
    // A day with km but no time to show (a guessed walk or flight in it): then the trip has none either
    if (r.km >= 1 && !r.travelMinutes) timeUnknown = true;
    about += r.aboutMinutes ?? r.travelMinutes;
    ruled ||= !!r.aboutMinutes;
    if (r.km >= 1 && !(r.aboutMinutes ?? r.travelMinutes)) aboutUnknown = true;
    stops += day.length;
    estimated ||= r.estimated;
    known ||= r.known;
  }
  return { km: Math.round(km), minutes, travelMinutes: timeUnknown ? 0 : travelMinutes, ...(ruled && !aboutUnknown && about > 0 ? { aboutMinutes: about } : {}), stops, estimated, known };
}

/**
 * "345 km", "≈ 345 km" for a straight-line guess, and "under 1 km" for stops that are next to each other
 * (never "0 km"). In miles on a device set to miles (units.ts): distances are always stored in km.
 */
export function fmtKm(km: number, estimated = false, unit: DistanceUnit = getDistanceUnit()): string {
  return fmtDistance(km, estimated, unit);
}

export function fmtDrive(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${String(m).padStart(2, "0")}m` : `${h}h`;
}

/** "17.385, 78.4867" or "17.385,78.4867" (as copied from Google Maps). */
export function parseLatLng(input: string): LatLng | null {
  const m = input.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function where(s: Pick<Stop, "place" | "coords">): string {
  return s.coords ? `${s.coords.lat},${s.coords.lng}` : s.place;
}

export function mapsPlaceUrl(s: Pick<Stop, "place" | "coords">): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where(s))}`;
}

/** Google Maps' word for a way of travelling. It has none for a flight: Google then picks for itself. */
export function mapsTravelMode(mode: TravelMode | null | undefined): "driving" | "walking" | "transit" | null {
  if (isRoadMode(mode)) return "driving";
  if (mode === "walk") return "walking";
  return mode === "flight" ? null : "transit";
}

const travelParam = (mode: TravelMode | null | undefined) => {
  const t = mapsTravelMode(mode);
  return t ? `&travelmode=${t}` : "";
};

/** Directions from one stop to the next, by the way the group travels that leg (a drive when the plan doesn't say). */
export function mapsDirectionsUrl(from: Pick<Stop, "place" | "coords">, to: Pick<Stop, "place" | "coords">, mode?: TravelMode | null): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(where(from))}&destination=${encodeURIComponent(where(to))}${travelParam(mode)}`;
}

/** Google Maps takes at most this many stops between the first and the last. */
export const MAX_WAYPOINTS = 9;

/** A day's Google Maps link: the address, and whether it covers the whole day or only the part Google can draw. */
export interface DayLink {
  url: string;
  whole: boolean;
}

/**
 * One Google Maps link for a day: from its first pinned stop to its last, through the ones between, in order.
 * It starts at the first stop, not at the phone: Orbit never reads the phone's location. Stops with no pin are
 * left out (a name alone could land anywhere). Google can't draw a flight, so a day with one links its longest
 * stretch on the ground (the later one when two tie) and says it is not the whole day. Null when no stretch
 * has two pinned stops. A day with more stops than Google takes keeps the first, the last and an even pick of
 * the rest.
 */
export function mapsDayLink(dayStops: Stop[]): DayLink | null {
  const stops = going(dayStops);
  const runs: Stop[][] = [[]];
  stops.forEach((s, i) => {
    if (i > 0 && legMode(stops[i - 1], s) === "flight") runs.push([]);
    if (s.coords) runs[runs.length - 1].push(s);
  });
  const pinned = runs.reduce((best, r) => (r.length >= best.length ? r : best));
  if (pinned.length < 2) return null;
  let between = pinned.slice(1, -1);
  if (between.length > MAX_WAYPOINTS) between = Array.from({ length: MAX_WAYPOINTS }, (_, i) => between[Math.round((i * (between.length - 1)) / (MAX_WAYPOINTS - 1))]);
  const travel = dayMapsTravel(pinned);
  const via = between.length ? `&waypoints=${encodeURIComponent(between.map(where).join("|"))}` : "";
  const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(where(pinned[0]))}&destination=${encodeURIComponent(where(pinned[pinned.length - 1]))}${via}${travel ? `&travelmode=${travel}` : ""}`;
  return { url, whole: runs.length === 1 };
}

export const mapsDayUrl = (stops: Stop[]): string | null => mapsDayLink(stops)?.url ?? null;

/** Google's word for a day's link: the one every leg shares, else driving if any leg is a drive, else Google's own pick (null). */
export function dayMapsTravel(stops: Stop[]): "driving" | "walking" | "transit" | null {
  const modes = stops.slice(0, -1).map((s, i) => legMode(s, stops[i + 1]));
  const asked = modes.map(mapsTravelMode);
  if (asked.every((m) => m === asked[0])) return asked[0] ?? null;
  return modes.some(isRoadMode) ? "driving" : null;
}

export interface PlaceHit {
  label: string;
  detail: string;
  coords: LatLng;
  /** OpenStreetMap class, e.g. "place:town" or "amenity:place_of_worship" */
  kind?: string;
}

/** How town-like a result is, for a trip's places: towns and cities first, then villages, regions, the rest. */
const TOWN_RANK: Record<string, number> = { city: 0, town: 0, municipality: 0, village: 1, state: 2, region: 2, province: 2, county: 2, district: 2, island: 2, archipelago: 2, suburb: 3, quarter: 3, neighbourhood: 4, hamlet: 4 };

function townRank(h: PlaceHit): number {
  const [key, value] = (h.kind ?? "").split(":");
  if (key === "place") return TOWN_RANK[value] ?? 3;
  if (key === "boundary") return 2;
  return 5;
}

/** Answers already fetched this session, so retyping or going back to a word is instant */
const searchCache = new Map<string, PlaceHit[]>();
const MAX_CACHED = 80;

function cacheKey(q: string, near: LatLng | null | undefined, towns: boolean): string {
  return `${towns ? "t" : "a"}|${q.trim().toLowerCase()}|${near ? `${near.lat.toFixed(1)},${near.lng.toFixed(1)}` : ""}`;
}

/** Results for this text that were already fetched (no network), or undefined. */
export function cachedPlaces(query: string, near?: LatLng | null, opts: { towns?: boolean } = {}): PlaceHit[] | undefined {
  const direct = parseLatLng(query);
  if (direct) return [{ label: `${direct.lat.toFixed(5)}, ${direct.lng.toFixed(5)}`, detail: "Coordinates", coords: direct }];
  return searchCache.get(cacheKey(query, near, !!opts.towns));
}

/** Turns Photon's answer into hits: duplicates dropped, and for a trip's places, towns first. */
export function placeHits(json: { features?: { geometry?: { coordinates?: [number, number] }; properties?: Record<string, string | undefined> }[] }, towns: boolean): PlaceHit[] {
  const hits: PlaceHit[] = [];
  const seen = new Set<string>();
  for (const f of json.features ?? []) {
    const c = f.geometry?.coordinates;
    const p = f.properties ?? {};
    if (!c || !p.name) continue;
    const detail = [p.city ?? p.county ?? p.district, p.state, p.country].filter((x) => x && x !== p.name).join(", ");
    const key = `${p.name}|${detail}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ label: p.name, detail, coords: { lat: c[1], lng: c[0] }, kind: p.osm_key ? `${p.osm_key}:${p.osm_value ?? ""}` : undefined });
  }
  if (towns) hits.sort((a, b) => townRank(a) - townRank(b));
  return hits;
}

/**
 * Place search via Photon (OpenStreetMap data, free, no key). Online only;
 * typing "lat, lng" works offline. `towns` puts towns and cities first (a trip's places).
 */
export async function searchPlaces(query: string, near?: LatLng | null, signal?: AbortSignal, opts: { towns?: boolean } = {}): Promise<PlaceHit[]> {
  const known = cachedPlaces(query, near, opts);
  if (known) return known;
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({ q, limit: opts.towns ? "8" : "6", lang: "en" });
  if (near) {
    params.set("lat", String(near.lat));
    params.set("lon", String(near.lng));
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const hits = placeHits(await res.json(), !!opts.towns);
  const key = cacheKey(query, near, !!opts.towns);
  searchCache.set(key, hits);
  if (searchCache.size > MAX_CACHED) searchCache.delete(searchCache.keys().next().value!);
  return hits;
}

/** The most recent stop (with coords) before day `dayIdx` — to bias place search near the route. */
export function nearestKnownCoords(days: Day[], dayIdx: number): LatLng | null {
  for (let i = Math.min(dayIdx, days.length - 1); i >= 0; i--) {
    const withCoords = days[i].stops.filter((s) => s.coords);
    if (withCoords.length) return withCoords[withCoords.length - 1].coords!;
  }
  return null;
}
