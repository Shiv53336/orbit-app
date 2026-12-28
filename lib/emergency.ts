import { deviceRegion } from "./phone";
import { zoneOfDay } from "./tripClock";
import type { Trip } from "./types";

/**
 * Countries where 112 reaches police, ambulance and fire from any phone. Only these: a wrong emergency number is
 * worse than none, so anywhere else the sheet shows the numbers the agency saved and asks for the local one.
 */
const HAS_112 = new Set(["IN", "GB", "TR", "DE", "FR", "IT", "ES", "NL", "IE", "CH"]);

/** "112" when the trip is, on this day, in a country that answers it. null anywhere else, and when the place can't be told. */
export function emergencyNumber(trip: Pick<Trip, "days">, dayIdx: number): "112" | null {
  const zone = zoneOfDay(trip.days, dayIdx);
  // The zone of the trip's own pins, never of the phone: the desk may be in another country. "und": no language to fall back on.
  const country = zone ? deviceRegion(zone, "und") : null;
  return country && HAS_112.has(country) ? "112" : null;
}
