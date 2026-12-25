import { roadFor } from "./roads";
import type { Day, LatLng, Leg, Stop, Trip } from "./types";

/**
 * Route maths for the itinerary. Legs the group typed in win; then the road
 * route fetched for the pair (roads.ts); otherwise a stop pair with coordinates
 * gets a straight-line estimate scaled for Indian highways. Estimates are always
 * labelled "≈" in the UI.
 */

export const ROAD_FACTOR = 1.3;
export const AVG_KMH = 45;

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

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

/** True when km between a and b can't be covered in the time between them by road. */
export function legLooksWrong(a: Stop, b: Stop, km: number): boolean {
  if (km <= 0 || flies(a) || flies(b)) return false;
  const from = hm(a.time);
  const to = hm(b.time);
  if (from !== null && to !== null && to > from) return km / ((to - from) / 60) > MAX_ROAD_KMH;
  return km > MAX_UNTIMED_KM;
}

/** Drive from stop a to the next stop b. */
export function legBetween(a: Stop, b: Stop): LegInfo | null {
  const typed = a.legOverride;
  if (typed && (!typed.toStopId || typed.toStopId === b.id)) return { km: typed.km, minutes: typed.minutes, estimated: false };
  if (!a.coords || !b.coords) return null;
  const road = roadFor(a, b);
  if (road) return withCheck(a, b, { km: road.km, minutes: road.minutes, estimated: false, road: true });
  const km = Math.round(haversineKm(a.coords, b.coords) * ROAD_FACTOR);
  if (km < 1) return { km: 0, minutes: 5, estimated: true };
  return withCheck(a, b, { km, minutes: Math.max(5, Math.round((km / AVG_KMH) * 60 / 5) * 5), estimated: true });
}

function withCheck(a: Stop, b: Stop, leg: LegInfo): LegInfo {
  return legLooksWrong(a, b, leg.km) ? { ...leg, suspect: true } : leg;
}

export interface DayRoute {
  /** legs[i] = stop i -> stop i+1 */
  legs: (LegInfo | null)[];
  km: number;
  minutes: number;
  estimated: boolean;
  known: boolean;
  /** Legs left out of km because a pin looks wrong */
  suspect: number;
}

export function dayRoute(stops: Stop[]): DayRoute {
  const legs: (LegInfo | null)[] = [];
  let km = 0;
  let minutes = 0;
  let estimated = false;
  let known = false;
  let suspect = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const leg = legBetween(stops[i], stops[i + 1]);
    legs.push(leg);
    if (leg?.suspect) suspect++;
    else if (leg) {
      km += leg.km;
      minutes += leg.minutes;
      estimated ||= leg.estimated;
      known = true;
    }
  }
  return { legs, km: Math.round(km), minutes, estimated, known, suspect };
}

export function tripRoute(trip: Pick<Trip, "days">, sort: (s: Stop[]) => Stop[]): { km: number; minutes: number; stops: number; estimated: boolean; known: boolean } {
  let km = 0;
  let minutes = 0;
  let stops = 0;
  let estimated = false;
  let known = false;
  for (const d of trip.days) {
    const r = dayRoute(sort(d.stops));
    km += r.km;
    minutes += r.minutes;
    stops += d.stops.length;
    estimated ||= r.estimated;
    known ||= r.known;
  }
  return { km: Math.round(km), minutes, stops, estimated, known };
}

/** "345 km", "≈ 345 km" for a straight-line guess, and "under 1 km" for stops that are next to each other (never "0 km"). */
export function fmtKm(km: number, estimated = false): string {
  if (km < 1) return "under 1 km";
  return `${estimated ? "≈ " : ""}${km.toLocaleString()} km`;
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

export function mapsDirectionsUrl(from: Pick<Stop, "place" | "coords">, to: Pick<Stop, "place" | "coords">): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(where(from))}&destination=${encodeURIComponent(where(to))}&travelmode=driving`;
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
