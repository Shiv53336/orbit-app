/**
 * "Near this stop" (lib/nearby): toilets, water, cash, medicine, vegetarian food, places to pray
 * and fuel around a stop, from OpenStreetMap, plus what the leader adds from their own knowledge.
 */

export const NEARBY_KINDS = ["toilets", "water", "cash", "pharmacy", "medical", "veg", "prayer", "fuel"] as const;
export type NearbyKind = (typeof NEARBY_KINDS)[number];

/** A place from the open map */
export interface NearPlace {
  /** OpenStreetMap's own id, "node/123" */
  id: string;
  kind: NearbyKind;
  /** Its name on the map, or what it is when it has none ("Toilets") */
  name: string;
  /** True when the map has no name for it and `name` is only what it is */
  unnamed?: boolean;
  lat: number;
  lng: number;
  /** Metres from the stop in a straight line */
  metres: number;
  /** Short facts read from its tags: "Free", "For customers", "Mosque", "Vegetarian only" */
  facts?: string[];
  /** Its opening_hours exactly as the map has them; missing when the map has none */
  hours?: string;
}

/** What one look-up found around a stop, as it is kept on the phone */
export interface NearbyResult {
  /** Where the stop was when it was looked up */
  at: { lat: number; lng: number };
  /** When it was fetched (ms) */
  fetchedAt: number;
  /** How fresh the map data was, as the server reports it ("2026-12-26T10:00:00Z"); may be missing */
  mapDate?: string;
  places: NearPlace[];
}

/**
 * A place the leader added from their own knowledge ("Clean toilets at the east gate, free").
 * Saved on the stop (Stop.near), so the whole group gets it with the plan.
 */
export interface OwnPlace {
  id: string;
  kind: NearbyKind;
  text: string;
  by: string;
  at: number;
}
