import { factsOf, kindOf, KINDS, WALK_RADIUS_M, WIDE_RADIUS_M } from "./kinds";
import { NEARBY_KINDS, type NearbyKind, type NearbyResult, type NearPlace } from "./types";

/**
 * Places near a stop, asked of an Overpass server (a query service for OpenStreetMap).
 *
 * THE ONE SETTING: NEXT_PUBLIC_OVERPASS_URL, the address of the server's "interpreter".
 * Left out, it is the public server, which is for light use only: see docs/NEARBY.md before
 * shipping this to many users. The owners' own server later only needs this address changed.
 */
export const OVERPASS_URL = (process.env.NEXT_PUBLIC_OVERPASS_URL || "https://overpass-api.de/api/interpreter").replace(/\/+$/, "");

/** The server is asked to give up after this many seconds; the app after a little longer */
export const QUERY_TIMEOUT_S = 20;
/** At most this many places are asked for in one look-up, and this many kept of each kind */
export const MAX_ELEMENTS = 250;
export const KEEP_PER_KIND = 8;
/** Look-ups from one phone are at least this far apart */
export const MIN_GAP_MS = 2500;

const f = (n: number) => n.toFixed(5);

/** Asked for first, on its own: in the middle of a big city the server's cap would else leave the closest ones out */
const CLOSE_M = 300;

/**
 * One query for everything around a point. Overpass QL; `nwr` is nodes, ways and relations. The server cuts a long
 * answer by record number, not by distance (MAP-17), so what is close by is listed before the whole circle.
 */
export function nearbyQuery(at: { lat: number; lng: number }): string {
  const near = (r: number) => `(around:${r},${f(at.lat)},${f(at.lng)})`;
  const rings = [
    [near(CLOSE_M), near(WALK_RADIUS_M)],
    [near(WALK_RADIUS_M), near(WIDE_RADIUS_M)],
  ];
  const all = (walk: string, wide: string) => [
    "(",
    `nwr${walk}["amenity"~"^(toilets|drinking_water|water_point|atm|pharmacy|place_of_worship)$"];`,
    `nwr${walk}["amenity"="bank"]["atm"="yes"];`,
    `nwr${walk}["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]["diet:vegetarian"~"^(yes|only)$"];`,
    `nwr${walk}["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]["name"~"veg",i];`,
    `nwr${wide}["amenity"~"^(hospital|clinic|doctors|fuel)$"];`,
    ");",
    `out center tags ${MAX_ELEMENTS};`,
  ];
  return [`[out:json][timeout:${QUERY_TIMEOUT_S}];`, ...rings.flatMap(([walk, wide]) => all(walk, wide))].join("");
}

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
export function metresApart(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

interface Element {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

/**
 * An Overpass answer as places, nearest first, at most KEEP_PER_KIND of each kind. Places with
 * no position, of no wanted kind, or outside their kind's circle are left out; so are ones the
 * map says are shut for good or closed to the public.
 */
export function placesFromOverpass(json: unknown, at: { lat: number; lng: number }): { places: NearPlace[]; mapDate?: string } {
  const body = json as { elements?: Element[]; osm3s?: { timestamp_osm_base?: string } };
  if (!body || !Array.isArray(body.elements)) throw new Error("Not an Overpass answer");
  const seen = new Set<string>();
  const all: NearPlace[] = [];
  for (const el of body.elements) {
    const tags = el.tags;
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!tags || typeof lat !== "number" || typeof lng !== "number" || !el.type || el.id === undefined) continue;
    if (tags["disused:amenity"] || tags["abandoned:amenity"] || tags.disused === "yes" || tags.opening_hours === "closed" || tags.opening_hours === "off") continue;
    const kind = kindOf(tags);
    if (!kind) continue;
    if (tags.access === "private" || tags.access === "no") continue;
    const metres = Math.round(metresApart(at, { lat, lng }));
    if (metres > KINDS[kind].radius) continue;
    const id = `${el.type}/${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const named = (tags["name:en"] || tags.name || "").trim();
    const place: NearPlace = { id, kind, name: named || KINDS[kind].unnamed, lat, lng, metres };
    if (!named) place.unnamed = true;
    const facts = factsOf(kind, tags);
    if (facts.length) place.facts = facts;
    if (tags.opening_hours) place.hours = tags.opening_hours.slice(0, 120);
    all.push(place);
  }
  all.sort((a, b) => a.metres - b.metres);
  const count: Partial<Record<NearbyKind, number>> = {};
  const places = all.filter((p) => (count[p.kind] = (count[p.kind] ?? 0) + 1) <= KEEP_PER_KIND);
  const mapDate = body.osm3s?.timestamp_osm_base;
  return mapDate ? { places, mapDate } : { places };
}

/** Why a look-up failed, in words for the screen */
export class NearbyError extends Error {
  constructor(
    message: string,
    /** busy: the server asked us to slow down or ran out of time. offline: no connection. other: anything else. */
    readonly why: "busy" | "offline" | "other",
  ) {
    super(message);
  }
}

let lastAsk = 0;
let queue: Promise<unknown> = Promise.resolve();

/** Looks up what is near a point. One look-up at a time from this phone, MIN_GAP_MS apart. */
export function fetchNearby(at: { lat: number; lng: number }, opts: { signal?: AbortSignal; url?: string; fetcher?: typeof fetch; now?: () => number; wait?: (ms: number) => Promise<void> } = {}): Promise<NearbyResult> {
  const now = opts.now ?? Date.now;
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const run = async (): Promise<NearbyResult> => {
    const gap = lastAsk + MIN_GAP_MS - now();
    if (gap > 0) await wait(gap);
    lastAsk = now();
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), (QUERY_TIMEOUT_S + 8) * 1000);
    opts.signal?.addEventListener("abort", () => stop.abort(), { once: true });
    let res: Response;
    try {
      res = await (opts.fetcher ?? fetch)(opts.url ?? OVERPASS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: `data=${encodeURIComponent(nearbyQuery(at))}`,
        signal: stop.signal,
      });
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      throw new NearbyError(offline ? "No signal. Try again when you are online." : "The open map isn't answering. Try again in a minute.", offline ? "offline" : "busy");
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 429 || res.status === 504 || res.status === 503) throw new NearbyError("The open map is busy. Try again in a minute.", "busy");
    if (!res.ok) throw new NearbyError("The open map couldn't answer that. Try again later.", "other");
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      // Overpass answers an overloaded or timed-out query with an HTML or XML page
      throw new NearbyError("The open map is busy. Try again in a minute.", "busy");
    }
    const remark = (json as { remark?: string }).remark;
    if (remark && /timed out|out of memory/i.test(remark)) throw new NearbyError("The open map is busy. Try again in a minute.", "busy");
    const { places, mapDate } = placesFromOverpass(json, at);
    return { at: { lat: at.lat, lng: at.lng }, fetchedAt: now(), places, ...(mapDate ? { mapDate } : {}) };
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

/** The places of one kind, nearest first */
export function ofKind(places: NearPlace[], kind: NearbyKind): NearPlace[] {
  return places.filter((p) => p.kind === kind);
}

/** How many of each kind were found */
export function countByKind(places: NearPlace[]): Record<NearbyKind, number> {
  const out = Object.fromEntries(NEARBY_KINDS.map((k) => [k, 0])) as Record<NearbyKind, number>;
  for (const p of places) out[p.kind]++;
  return out;
}
