import { haversineKm, searchPlaces } from "../geo";
import type { LatLng } from "../types";

/**
 * Finds map pins for imported stops (Photon, free, online only). Each search is
 * biased toward the last pin found, so "Assi Ghat" lands in Varanasi. A hit within
 * 600 km of a pin already found is on the route, and among those the one nearest
 * the last pin wins.
 *
 * A plan can also make a long hop: a flight, an overnight train, the next country.
 * So when no hit of any wording is near the route, the best hit for the stop's own
 * map query (the place with its town and state) is taken as that hop, and the stops
 * after it are looked for around it. A hit like that used to be thrown away, and
 * since the reference point never moved, no stop after the hop got a pin: on a
 * Pune to Dubai plan only the first one did. Every pin found stays a reference, so
 * one wrong far match can't pull the stops after it away from the real route.
 */

const MAX_HOP_KM = 600;

/** Of `hits`, the one on the route: within reach of any pin found so far, nearest the last one. */
export function onRoute<T extends { coords: LatLng }>(hits: T[], near: LatLng, found: LatLng[]): T | undefined {
  return hits
    .filter((h) => found.some((p) => haversineKm(p, h.coords) < MAX_HOP_KM) || haversineKm(near, h.coords) < MAX_HOP_KM)
    .sort((x, y) => haversineKm(near, x.coords) - haversineKm(near, y.coords))[0];
}

export interface PinQuery {
  key: string;
  query: string;
  place: string;
}

/** Second try with a simpler query: "Kashi Vishwanath Darshan (Gate 4)" → "Kashi Vishwanath". */
export function fallbackQuery(place: string): string | null {
  const q = place
    .replace(/\(.*?\)/g, " ")
    .split(/\s[—–-]\s|,|•|\|/)[0]
    .replace(/\b(?:darshan|check-?in|check-?out|visit|tour|sightseeing|morning|evening|sunrise|sunset|private|special|ride|stay|walk)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return q.length >= 3 && q.toLowerCase() !== place.toLowerCase() ? q : null;
}

/**
 * `onPin` gets null when nothing was found. `unsure` is then true when a search could not be made (no
 * signal, the map service down): "not found" is not known, and the stop is worth another try later.
 */
export async function matchPins(queries: PinQuery[], start: LatLng | null, onPin: (key: string, coords: LatLng | null, unsure?: boolean) => void, signal?: AbortSignal, concurrency = 3): Promise<void> {
  let near = start;
  /** Every pin found, so a stop can also match near an earlier part of the route (the way home, or after one stray hit) */
  const found: LatLng[] = start ? [start] : [];
  let i = 0;
  const take = (key: string, coords: LatLng) => {
    near = coords;
    found.push(coords);
    onPin(key, coords);
  };
  const one = async (q: PinQuery) => {
    /** The best hit for the stop's own map query when it is far from everything found so far */
    let hop: LatLng | null = null;
    let failed = false;
    for (const text of [q.query, q.query !== q.place ? q.place : null, fallbackQuery(q.place)]) {
      if (!text || signal?.aborted) continue;
      try {
        const hits = await searchPlaces(text, near, signal);
        // Of the plausible hits, the one nearest the route so far: "Mannanur" next to
        // Hyderabad is the Telangana checkpost, not the village in Kerala.
        const from = near;
        const hit = from ? onRoute(hits, from, found) : hits[0];
        if (hit) return take(q.key, hit.coords);
        // Only the full map query can name a long hop: a bare name ("Lunch", "City Palace") far away is a wrong match
        if (text === q.query && q.query !== q.place && hits[0]) hop = hits[0].coords;
      } catch {
        if (signal?.aborted) return;
        failed = true;
      }
    }
    if (signal?.aborted) return;
    if (hop) return take(q.key, hop);
    onPin(q.key, null, failed);
  };
  const worker = async () => {
    while (i < queries.length && !signal?.aborted) await one(queries[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queries.length) }, worker));
}
