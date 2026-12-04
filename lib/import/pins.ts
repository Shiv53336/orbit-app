import { haversineKm, searchPlaces } from "../geo";
import type { LatLng } from "../types";

/**
 * Finds map pins for imported stops (Photon, free, online only). Each search is
 * biased toward the last pin found, so "Assi Ghat" lands in Varanasi, and a hit
 * more than 1,500 km from the route is treated as a wrong match.
 */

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
        const hit = hits.find((h) => !near || haversineKm(near, h.coords) < 1500);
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
