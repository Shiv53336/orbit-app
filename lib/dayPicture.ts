import { stopArt } from "./stopArt";
import type { LatLng, Stop, TripDoc } from "./types";

/** Words that mark a stop as travel, a meal or a bed, not what the day is about */
const NOT_A_SIGHT = /\b(hotel|resort|lodge|homestay|hostel|inn|stay|check[- ]?in|check[- ]?out|depart|departure|arrival|arrive|airport|station|flight|train|bus|cab|taxi|drive|drop|pick[- ]?up|breakfast|lunch|dinner|tea|coffee|halt|rest|shopping)\b/i;

export interface DayPlace {
  name: string;
  coords: LatLng | null;
}

/**
 * The places that can stand for a day, best first: its sights in the order they are visited, then the rest. Of either
 * kind the `marked` ones come first: a stop with a ticket or a closing time is what the day is planned around, more
 * than a lane walked on the way there.
 */
export function dayPlaces(stops: { place: string; coords?: LatLng | null; marked?: boolean }[]): DayPlace[] {
  // "Kashi Vishwanath Temple - morning darshan" is known as "Kashi Vishwanath Temple"
  const named = [...stops.filter((s) => s.marked), ...stops.filter((s) => !s.marked)]
    .map((s): DayPlace => ({ name: s.place.split(/\s[—–-]\s|,|\(/)[0].trim(), coords: s.coords ?? null }))
    .filter((p) => p.name.length >= 3);
  const sights = named.filter((p) => !NOT_A_SIGHT.test(p.name));
  // Travel, a meal or a bed stands for the day only when it has no sight
  const others = named.filter((p) => NOT_A_SIGHT.test(p.name));
  const seen = new Set<string>();
  return [...sights, ...others].filter((p) => !seen.has(p.name.toLowerCase()) && !!seen.add(p.name.toLowerCase()));
}

/** What a day is planned around: the stop closes at some time, or has a ticket in the Vault. A hotel's voucher says nothing about the day. */
export const markedStop = (stop: Pick<Stop, "closesAt">, docs: Pick<TripDoc, "category">[] = []): boolean => !!stop.closesAt || docs.some((d) => d.category === "Tickets & Darshan");

/** The drawing on a day's card: the first of its places Orbit can draw. Null when it can draw none of them (or there are none). */
export function dayArt(stops: Parameters<typeof dayPlaces>[0]): string | null {
  for (const p of dayPlaces(stops)) {
    const art = stopArt({ place: p.name, coords: p.coords });
    if (art) return art;
  }
  return null;
}
