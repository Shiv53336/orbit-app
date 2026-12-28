"use client";

import { useEffect, useRef } from "react";
import { nearestKnownCoords } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { pendingPins, withPins } from "@/lib/import/latePins";
import { matchPins } from "@/lib/import/pins";
import { repo } from "@/lib/repo";
import type { LatLng, Trip } from "@/lib/types";

/** A stop that could not be searched (no signal, the map service down) is tried again after this long */
const RETRY_MS = 10 * 60_000;
/** One day's search is given this long */
const RUN_MS = 60_000;

/**
 * Looks again for the pins an import could not place (lib/import/latePins.ts): one day per run, while the
 * trip is open and online. Saving a day's pins changes the trip, which starts the next day.
 * Pass the trip only for someone who can edit the plan.
 */
export function usePinSearch(trip: Trip | null | undefined): void {
  const online = useOnline();
  const tried = useRef(new Map<string, number>());
  const latest = useRef(trip);
  latest.current = trip;

  const next = trip ? pendingPins(trip.days, (id) => Date.now() - (tried.current.get(id) ?? 0) > RETRY_MS) : null;
  const sig = next ? `${next.dayIdx}:${next.stops.map((s) => s.id).join("|")}` : "";

  useEffect(() => {
    if (!online || !next || !latest.current) return;
    const ctrl = new AbortController();
    let gone = false;
    const timer = setTimeout(async () => {
      const results = new Map<string, LatLng | null>();
      const cap = setTimeout(() => ctrl.abort(), RUN_MS);
      try {
        await matchPins(
          next.stops.map((s) => ({ key: s.id, query: s.query, place: s.place })),
          nearestKnownCoords(latest.current!.days, next.dayIdx),
          // "Not found" counts only when every search could be made
          (key, coords, unsure) => {
            if (coords || !unsure) results.set(key, coords);
          },
          ctrl.signal,
        );
      } catch {
        /* nothing found this time */
      }
      clearTimeout(cap);
      if (gone) return;
      for (const s of next.stops) tried.current.set(s.id, Date.now());
      const t = latest.current;
      if (t && results.size) await repo().updateTrip(t.id, { days: withPins(t.days, results) }, t).catch(() => undefined);
    }, 2500);
    return () => {
      gone = true;
      ctrl.abort();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, sig]);
}
