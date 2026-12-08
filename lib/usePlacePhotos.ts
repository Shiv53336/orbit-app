"use client";

import { useEffect, useMemo, useState } from "react";
import { cachedPhoto, photoKey, placePhoto, type PlacePhoto } from "./placePhoto";
import type { LatLng } from "./types";

export interface PhotoPlace {
  name: string;
  coords: LatLng;
}

/** The most places looked up for one map (a 30-day trip with a few stops a day) */
const MAX_PLACES = 60;

/**
 * Photos for places on the map, keyed by photoKey(name, coords). Cached answers
 * come back at once; the rest arrive one by one while online. Offline, or when
 * Wikipedia can't be reached, a place simply has no photo.
 */
export function usePlacePhotos(places: PhotoPlace[], online: boolean): Record<string, PlacePhoto> {
  const wanted = useMemo(() => {
    const seen = new Map<string, PhotoPlace>();
    for (const p of places) {
      const key = photoKey(p.name, p.coords);
      if (!seen.has(key) && seen.size < MAX_PLACES) seen.set(key, p);
    }
    return seen;
  }, [places]);
  const sig = [...wanted.keys()].join("|");
  const [found, setFound] = useState<Record<string, PlacePhoto>>({});

  useEffect(() => {
    let alive = true;
    const have: Record<string, PlacePhoto> = {};
    const missing: [string, PhotoPlace][] = [];
    for (const [key, p] of wanted) {
      const hit = cachedPhoto(key);
      if (hit) have[key] = hit;
      else if (hit === undefined) missing.push([key, p]);
    }
    setFound(have);
    if (online) {
      for (const [key, p] of missing) {
        placePhoto(p.name, p.coords)
          .then((photo) => {
            if (alive && photo) setFound((f) => ({ ...f, [key]: photo }));
          })
          .catch(() => {});
      }
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, online]);

  return found;
}

/**
 * The place a trip is named after ("Varanasi", "Goa with friends"), with where it
 * is, or null when the name isn't a place Wikipedia knows. Answers from the cache
 * at once; otherwise looks it up while online.
 */
export function useTripPlace(name: string, online: boolean): (PlacePhoto & { at: LatLng }) | null {
  const key = photoKey(name);
  const [found, setFound] = useState<PlacePhoto | null>(() => cachedPhoto(key) ?? null);
  useEffect(() => {
    let alive = true;
    const hit = cachedPhoto(key);
    setFound(hit ?? null);
    if (hit === undefined && online && name.trim().length >= 3) {
      placePhoto(name)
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
  return found?.at ? { ...found, at: found.at } : null;
}
