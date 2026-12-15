import { haversineKm, searchPlaces } from "../geo";
import type { LatLng } from "../types";

/**
 * Finds map pins for imported stops (Photon, free, online only). Each search is
 * biased toward the last pin found, so "Assi Ghat" lands in Varanasi, and a hit
 * more than 600 km from the route is treated as a wrong match. Among good hits
 * the one nearest the route wins.
 */

const MAX_HOP_KM = 600;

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

export async function matchPins(queries: PinQuery[], start: LatLng | null, onPin: (key: string, coords: LatLng | null) => void, signal?: AbortSignal, concurrency = 3): Promise<void> {
  let near = start;
  let i = 0;
  const one = async (q: PinQuery) => {
    for (const text of [q.query, q.query !== q.place ? q.place : null, fallbackQuery(q.place)]) {
      if (!text || signal?.aborted) continue;
      try {
        const hits = await searchPlaces(text, near, signal);
        // Of the plausible hits, the one nearest the route so far: "Mannanur" next to
        // Hyderabad is the Telangana checkpost, not the village in Kerala.
        const from = near;
        const ok = from ? hits.filter((h) => haversineKm(from, h.coords) < MAX_HOP_KM) : hits;
        const hit = from ? ok.sort((x, y) => haversineKm(from, x.coords) - haversineKm(from, y.coords))[0] : ok[0];
        if (hit) {
          near = hit.coords;
          onPin(q.key, hit.coords);
          return;
        }
      } catch {
        if (signal?.aborted) return;
      }
    }
    onPin(q.key, null);
  };
  const worker = async () => {
    while (i < queries.length && !signal?.aborted) await one(queries[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queries.length) }, worker));
}
