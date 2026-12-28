import { readJSON, removeKey, writeJSON } from "../storage";
import type { Day } from "../types";
import { metresApart } from "./overpass";
import type { NearbyResult } from "./types";

/**
 * What was found near each stop, kept on the phone so it shows again with no signal and so the
 * trip pack can carry it. One localStorage entry per trip ("orbit.v1.nearby.<tripId>": stop id to
 * result), which the account wipe clears with the rest (lib/wipe.ts removes every "orbit." key).
 * At most 64 places of about 150 bytes are kept per stop, so a 40-stop trip is under 400 KB.
 */

const key = (tripId: string) => `orbit.v1.nearby.${tripId}`;

/** A stop that has moved further than this since it was looked up is looked up again */
export const MOVED_M = 150;
/** After this long the sheet offers to refresh; the old answer still shows */
export const STALE_MS = 30 * 86_400_000;

type Store = Record<string, NearbyResult>;

/** What is kept for a stop, as long as the stop has not moved; null when nothing is */
export function cachedNearby(tripId: string, stopId: string, at?: { lat: number; lng: number } | null): NearbyResult | null {
  const hit = readJSON<Store>(key(tripId), {})[stopId];
  if (!hit || !Array.isArray(hit.places)) return null;
  if (at && metresApart(at, hit.at) > MOVED_M) return null;
  return hit;
}

export function saveNearby(tripId: string, stopId: string, result: NearbyResult): boolean {
  const store = readJSON<Store>(key(tripId), {});
  store[stopId] = result;
  return writeJSON(key(tripId), store);
}

export function isStale(result: NearbyResult, now = Date.now()): boolean {
  return now - result.fetchedAt > STALE_MS;
}

/**
 * Everything kept for a trip, by stop id: what the trip pack should include. Given the trip's
 * days, results for stops that were deleted or moved are left out (and dropped from the phone).
 */
export function cachedNearbyForTrip(tripId: string, days?: Day[]): Record<string, NearbyResult> {
  const store = readJSON<Store>(key(tripId), {});
  if (!days) return store;
  const stops = new Map(days.flatMap((d) => d.stops).map((s) => [s.id, s]));
  const out: Store = {};
  for (const [id, r] of Object.entries(store)) {
    const s = stops.get(id);
    if (s?.coords && r && Array.isArray(r.places) && metresApart(s.coords, r.at) <= MOVED_M) out[id] = r;
  }
  if (Object.keys(out).length !== Object.keys(store).length) writeJSON(key(tripId), out);
  return out;
}

/** Puts a trip pack's results on this phone (results already here and newer are kept) */
export function restoreNearby(tripId: string, pack: Record<string, NearbyResult>): void {
  const store = readJSON<Store>(key(tripId), {});
  for (const [id, r] of Object.entries(pack)) if (!store[id] || store[id].fetchedAt < r.fetchedAt) store[id] = r;
  writeJSON(key(tripId), store);
}

export function forgetNearby(tripId: string): void {
  removeKey(key(tripId));
}
