import { fmtKm, haversineKm } from "./geo";
import { nearList } from "./nearPlaces";
import { knownPin } from "./silhouette";
import type { LatLng } from "./types";
import type { DistanceUnit } from "./units";

/**
 * What stands at a pin, in words. Two numbers tell nobody that a pin is in the wrong town; "Sheikh Zayed Mosque, Abu
 * Dhabi" does. The name comes from the map search the app already uses (Photon, OpenStreetMap). With no signal it is
 * how far the nearest well-known place is, from Orbit's own list.
 */
const keyOf = (c: LatLng) => `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;
const known = new Map<string, string | null>();

/** The name found for a pin earlier; undefined when it was not looked up yet */
export const cachedPinName = (c: LatLng): string | null | undefined => known.get(keyOf(c));

type Props = Record<string, string | undefined>;

/** "Sheikh Zayed Grand Mosque, Abu Dhabi, United Arab Emirates" out of Photon's answer, or null when it says nothing */
export function nameFrom(json: { features?: { properties?: Props }[] }): string | null {
  const p = json.features?.[0]?.properties;
  if (!p) return null;
  const parts = [p.name ?? p.street, p.city ?? p.town ?? p.village ?? p.district ?? p.county, p.city || p.town || p.village || p.district ? undefined : p.state, p.country];
  const out = parts.filter((x, i): x is string => !!x && parts.indexOf(x) === i);
  return out.length ? out.join(", ") : null;
}

export async function findPinName(c: LatLng, signal?: AbortSignal): Promise<string | null> {
  const key = keyOf(c);
  if (known.has(key)) return known.get(key)!;
  const res = await fetch(`https://photon.komoot.io/reverse?lat=${c.lat}&lon=${c.lng}&lang=en`, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const name = nameFrom(await res.json());
  known.set(key, name);
  return name;
}

/** Farther than this from every place of the list, the list has nothing to say */
const FAR_KM = 400;
const IN_TOWN_KM = 6;

/** "In Abu Dhabi", "12 km from Abu Dhabi", or null far from everything in the list */
export function nearKnown(c: LatLng, unit: DistanceUnit): string | null {
  let best: { name: string; km: number } | null = null;
  for (const p of nearList()) {
    const km = haversineKm(p.coords, c);
    if (km <= FAR_KM && (!best || km < best.km)) best = { name: `${p.name}, ${p.country}`, km };
  }
  if (!best) return null;
  return best.km < IN_TOWN_KM ? `In ${best.name}` : `About ${fmtKm(Math.round(best.km), false, unit)} from ${best.name}`;
}

/** "24.5300, 54.4000" */
export const pinNumbers = (c: LatLng): string => `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`;

/**
 * Where to open the map for a trip with no place at all: around the phone's own time zone ("America/Toronto"), wide
 * enough for the country. Nothing here reads the phone's location. Null: the whole world.
 */
export function homeSpot(zone: string | null): { at: LatLng; zoom: number } | null {
  if (!zone) return null;
  // One zone for all of India, named after a city at its edge
  if (zone === "Asia/Kolkata" || zone === "Asia/Calcutta") return { at: { lat: 22, lng: 78.4 }, zoom: 3.5 };
  const at = knownPin(zone.split("/").pop()!.replace(/_/g, " "));
  return at && { at, zoom: 4.5 };
}
