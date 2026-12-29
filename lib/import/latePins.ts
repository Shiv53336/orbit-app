import type { Day, Stop } from "../types";
import { townsOf, type FoundPin } from "./pins";

/**
 * Pins the import could not place, found later. Review searches the map for a limited time and not at all
 * offline; stops saved without a pin keep their map search (Stop.pinQuery) and nothing looked again, so a
 * plan imported on the train stayed without pins, distances or Navigate. Whoever can edit the plan searches
 * again while the trip is open and online (components/trip/usePinSearch.ts), a day at a time.
 */
export interface PendingDay {
  dayIdx: number;
  stops: { id: string; query: string; place: string }[];
  /** The towns this day goes through, for the stops whose search names none */
  around: string[];
}

const waits = (s: Stop): boolean => !!s.pinQuery && !s.coords;

/** How many stops Orbit is still looking for */
export const waitingPins = (days: Day[]): number => days.reduce((n, d) => n + d.stops.filter(waits).length, 0);

/** At most this many stops in one go: the map service is shared and asks for few requests */
export const PINS_PER_RUN = 12;

/** The first day with stops still waiting for a pin. `ready` leaves out the ones tried a moment ago. */
export function pendingPins(days: Day[], ready: (stopId: string) => boolean = () => true): PendingDay | null {
  for (let dayIdx = 0; dayIdx < days.length; dayIdx++) {
    const stops = days[dayIdx].stops
      .filter((s) => waits(s) && ready(s.id))
      .slice(0, PINS_PER_RUN)
      .map((s) => ({ id: s.id, query: s.pinQuery!, place: s.placeEn || s.place }));
    if (stops.length) return { dayIdx, stops, around: townsOf(days[dayIdx]) };
  }
  return null;
}

/**
 * The days with what a search found. A stop in `results` is settled: with coords it gets its pin, with null
 * the search ran and found nothing, so it stops waiting (the organiser can still pin it by hand). A stop not
 * in `results` could not be searched and keeps waiting. A stop pinned or removed meanwhile is left alone.
 */
export function withPins(days: Day[], results: Map<string, FoundPin | null>): Day[] {
  if (!results.size) return days;
  return days.map((d) => {
    if (!d.stops.some((s) => results.has(s.id) && s.pinQuery)) return d;
    return {
      ...d,
      stops: d.stops.map((s) => {
        if (!results.has(s.id) || !s.pinQuery) return s;
        const { pinQuery: _done, ...rest } = s;
        const hit = results.get(s.id);
        return hit && !s.coords ? { ...rest, coords: hit.coords, pin: { for: s.place, ...(hit.town ? { in: hit.town } : {}) } } : rest;
      }),
    };
  });
}
