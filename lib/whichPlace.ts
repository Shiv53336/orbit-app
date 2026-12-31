import type { PlaceHit } from "./geo";
import { haversineKm } from "./haversine";
import { knownPin, knownPlace, plain } from "./silhouette";
import type { LatLng } from "./types";
import { otherNames, wellKnown } from "./wellKnown";

/**
 * Which of several places with one name is meant, where a trip's places are searched (New trip, Trip info). The map
 * search knows a town called Goa in the Philippines as well as the one everybody means, and a trip went there: a town
 * came before a state, and what is near the places already picked before what is famous. The places Orbit knows
 * (lib/silhouette.ts) decide; where they can't, somebody is asked.
 */
export interface Which {
  /** The one that is meant, or with `ask` the likeliest. Null: Orbit knows the place, and it is none of these */
  hit: PlaceHit | null;
  /** Several could be meant, and nothing tells which */
  ask: boolean;
  /** The ones it could be, the likeliest first */
  among: PlaceHit[];
}

/** A well-known place's pin may stand this far from the map's: some share one ("Capri" and Sorrento), and a state's is in its best-known town */
const TOWN_KM = 150;
const STATE_KM = 500;
const COUNTRY_KM = 1500;
/** A sight, a park or a station has to be right there */
const SIGHT_KM = 30;
/** Another one this close to the trip may be the one that is meant, however famous the first is: Cambridge on a trip to Boston */
const TRIP_KM = 300;
/** Closer than this two results are one place */
const SAME_KM = 15;

const COUNTRY = 4;
const STATE = 3;
const TOWN = 2;
const VILLAGE = 1;
/** Part of a town, or a few houses */
const PART = 0.5;
const SIZES: Record<string, number> = { country: COUNTRY, state: STATE, province: STATE, region: STATE, island: TOWN, archipelago: TOWN, city: TOWN, town: TOWN, municipality: TOWN, village: VILLAGE, county: VILLAGE, district: VILLAGE };
const AREA = /^(?:boundary:|place:(?:country|state|province|region|island|archipelago|county|district)$)/;
/** Named after a place, and never the place itself */
const NAMED_AFTER = /^(?:amenity|shop|office|craft|highway|railway|public_transport|building|landuse)\b/;

const parts = (s: string | undefined) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const isArea = (h: PlaceHit) => AREA.test(h.kind ?? "");
/** The last part of its address; a country has no more than its name */
const country = (h: PlaceHit) => parts(h.detail).pop() ?? h.label;

function sizeOf(h: PlaceHit): number {
  const [key, value] = (h.kind ?? "").split(":");
  if (key === "place") return SIZES[value] ?? PART;
  // An outline says how much it holds by what stands behind it: nothing for a country, its country for a state
  if (key === "boundary" && value === "administrative") return [COUNTRY, STATE][parts(h.detail).length] ?? VILLAGE;
  return 0;
}

/** Two results for one place: a town and its district, a city and the province named after it */
function samePlace(a: PlaceHit, b: PlaceHit): boolean {
  const km = haversineKm(a.coords, b.coords);
  if (km < SAME_KM) return true;
  if (!sizeOf(a) && !sizeOf(b)) return km < TOWN_KM;
  if ((!isArea(a) && !isArea(b)) || country(a) !== country(b)) return false;
  return km < TOWN_KM || [a, b].some((h) => !isArea(h) && parts(h.area).filter((x) => plain(x) === plain(h.label)).length > 0);
}

/** The result that is the place Orbit knows at `pin` */
function knownAt(hits: PlaceHit[], pin: LatLng): PlaceHit | null {
  const fits = hits.flatMap((hit) => {
    const size = sizeOf(hit);
    const km = haversineKm(hit.coords, pin);
    const far = !size ? (NAMED_AFTER.test(hit.kind ?? "") ? 0 : SIGHT_KM) : size === COUNTRY ? COUNTRY_KM : isArea(hit) ? STATE_KM : TOWN_KM;
    return km <= far ? [{ hit, km, size: Math.min(size, TOWN) }] : [];
  });
  return fits.sort((a, b) => b.size - a.size || a.km - b.km)[0]?.hit ?? null;
}

/** Places everybody means by their name that have no drawing of their own (lib/silhouette.ts) */
const MEANT: Record<string, LatLng> = { birmingham: { lat: 52.48, lng: -1.9 }, braga: { lat: 41.55, lng: -8.43 } };

/** The same place's name, or the one it had before: "Bombay" and Mumbai */
export const sameName = (a: string, b: string): boolean => plain(a) === plain(b) || otherNames(b).includes(plain(a));

/** Farther than this from the place before it, another one of that name may be meant: Kochi after Osaka */
const NEXT_KM = 1000;

/**
 * Where a place is that has no more than a name, when no list of the map search was there to choose from. `found` is
 * Wikipedia's first answer for it, and that is one of several where the title has to say which ("Salem,
 * Massachusetts", "Georgia (country)"). Then there is none: no pin is better than a wrong one. `near`: the place before
 * it, while the list may still come and say more.
 */
export function spotByName<P extends { title: string; at: LatLng }>(name: string, found: P | null | undefined, near?: LatLng | null): P | { title: string; at: LatLng } | null {
  const pin = knownPin(name) ?? MEANT[plain(name)];
  const oneOfMany = !!found && plain(found.title) !== plain(name) && plain(found.title.replace(/\s*[,(].*$/, "")) === plain(name);
  const spot = pin ? (found && haversineKm(found.at, pin) <= STATE_KM ? found : { title: name, at: pin }) : found && !oneOfMany ? found : null;
  return spot && near && haversineKm(spot.at, near) > NEXT_KM ? null : spot;
}

/** Null when none of the results has this name. `near`: the trip's last place on the map. */
export function whichPlace(name: string, hits: PlaceHit[], near: LatLng | null = null): Which | null {
  const known = knownPlace(name);
  const pin = known ? known.at : (MEANT[plain(name)] ?? null);
  // Under its other name only where Orbit knows it is: the map search may have Aurangabad as Chhatrapati Sambhajinagar only
  const renamed = pin ? knownAt(hits.filter((h) => otherNames(name).includes(plain(h.label))), pin) : null;
  const same = hits.filter((h) => h === renamed || plain(h.label) === plain(name));
  if (!same.length) return null;
  const one = (hit: PlaceHit | null): Which => ({ hit, ask: false, among: hit ? [hit] : [] });
  const nearTrip = (h: PlaceHit) => !!near && haversineKm(h.coords, near) <= TRIP_KM;

  if (pin) {
    const famous = knownAt(same, pin);
    if (!famous) return one(null);
    const rival = nearTrip(famous) ? undefined : same.find((h) => sizeOf(h) >= TOWN && nearTrip(h) && !samePlace(h, famous));
    if (!rival) return one(famous);
    // A city close to the trip is likelier than a small town there that only has the name
    const among = /:city$/.test(rival.kind ?? "") ? [rival, famous] : [famous, rival];
    return { hit: among[0], ask: true, among };
  }

  const wide = same.filter((h) => sizeOf(h) >= STATE).sort((a, b) => sizeOf(b) - sizeOf(a));
  // A whole country or state that Orbit knows, and a country anyone knows: "Peru" is no town in Indiana. Georgia is both.
  if (wide.length && (known || sizeOf(wide[0]) === COUNTRY) && wide.every((h) => samePlace(h, wide[0]))) return one(wide[0]);

  const order = (h: PlaceHit) => h.order ?? hits.indexOf(h);
  const first = [...same].sort((a, b) => order(a) - order(b))[0];
  const most = Math.max(...same.map(sizeOf));
  // Of towns and villages the towns, but also the village the search itself puts first, or one by the trip
  const enough = most >= TOWN ? TOWN : most;
  const among: PlaceHit[] = [];
  for (const h of same) if ((sizeOf(h) >= enough || (sizeOf(h) >= VILLAGE && (h === first || nearTrip(h)))) && !among.some((x) => samePlace(x, h))) among.push(h);
  const by = (h: PlaceHit) => (nearTrip(h) ? 9 : sizeOf(h) >= STATE ? sizeOf(h) : 0);
  among.sort((a, b) => by(b) - by(a) || order(a) - order(b));
  return { hit: among[0], ask: among.length > 1, among };
}

/**
 * The search's results with the well-known place before the others of its name, and in the list even when the search
 * left it out. What is typed may be the start of a name still. Everything else keeps its place.
 */
export function wellKnownFirst(typed: string, hits: PlaceHit[]): PlaceHit[] {
  const q = plain(typed);
  if (q.length < 2) return hits;
  let out = hits;
  for (const name of new Set([q, ...hits.map((h) => plain(h.label)).filter((n) => n.startsWith(q))])) {
    const which = whichPlace(name, out);
    const own = which?.hit ? null : wellKnown(name);
    const top = own ? [own] : (which?.among ?? []);
    if (!top.length) continue;
    // One place under its old name and its new one is one row
    const twice = (h: PlaceHit) => plain(h.label) !== plain(top[0].label) && sameName(h.label, top[0].label) && samePlace(h, top[0]);
    const at = name === q ? 0 : out.findIndex((h) => plain(h.label) === name);
    const rest = (list: PlaceHit[]) => list.filter((h) => !top.includes(h) && !twice(h));
    out = [...rest(out.slice(0, at)), ...top, ...rest(out.slice(at))];
  }
  return out;
}
