"use client";

import { useEffect, useState } from "react";
import type { LatLng, Trip } from "./types";
import { spotByName } from "./whichPlace";
import { cachedPlace, findPlace, placeKey, type WikiPlace } from "./wikiPlaces";

/**
 * The place a trip is named after ("Varanasi", "Goa with friends"), with where it
 * is, or null when the name isn't a place Wikipedia knows. Answers from the cache
 * at once; otherwise looks it up while online.
 */
export function useNamedPlace(name: string, online: boolean): WikiPlace | null {
  const key = placeKey(name);
  const [found, setFound] = useState<WikiPlace | null>(() => cachedPlace(key) ?? null);
  useEffect(() => {
    let alive = true;
    const hit = cachedPlace(key);
    setFound(hit ?? null);
    if (hit === undefined && online && name.trim().length >= 3) {
      findPlace(name)
        .then((p) => {
          if (alive) setFound(p);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, online]);
  return found;
}

/**
 * Where a trip goes, to look for sights while its days have no pins. A trip has a name of its own ("Mum's 60th"),
 * so the place it was made for counts first, and only a trip without one is looked up by its name.
 */
export function useTripSpot(trip: Pick<Trip, "name" | "destinations">, online: boolean): { title: string; at: LatLng } | null {
  const first = trip.destinations?.[0];
  const found = useNamedPlace(first?.name ?? trip.name, online && !first?.coords);
  if (first?.coords) return { title: first.name, at: first.coords };
  if (!first) return found && { title: found.title, at: found.at };
  const spot = spotByName(first.name, found);
  return spot && { title: first.name, at: spot.at };
}
