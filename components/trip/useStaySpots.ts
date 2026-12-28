"use client";

import { useEffect, useState } from "react";
import { haversineKm } from "@/lib/geo";
import { cachedPhoto, photoKey, placePhoto, rememberPhoto, type PlacePhoto } from "@/lib/placePhoto";
import type { LatLng } from "@/lib/types";

/** A town's article may stand some way from the map's pin; a country's or an island's much further */
const TOWN_KM = 150;
const WIDE_KM = 1500;

export interface PhotoStay {
  name: string;
  coords?: LatLng | null;
  /** A country, a state or an island: its middle is a matter of opinion */
  wide?: boolean;
}

const within = (s: PhotoStay) => (s.wide ? WIDE_KM : TOWN_KM);
const keyOf = (s: PhotoStay) => photoKey(s.name, s.coords, s.coords ? within(s) : undefined);

/** What is known already: the answer for this very spot, or the one the rest of the app has for the name if it is the same place. */
function known(s: PhotoStay): PlacePhoto | null | undefined {
  const hit = cachedPhoto(keyOf(s));
  if (hit || !s.coords) return hit;
  const named = cachedPhoto(photoKey(s.name));
  return named?.at && haversineKm(named.at, s.coords) <= within(s) ? named : hit;
}

/**
 * A photo for each of a trip's places, in the same order: null while there is none. The place's pin decides
 * between two of the same name. Each answer is also kept under the name alone, which is how every other
 * screen looks a trip's picture up, so they all show the same photo.
 */
export function useStayPhotos(stays: PhotoStay[], online: boolean): (PlacePhoto | null)[] {
  const [, redraw] = useState(0);
  const sig = stays.map(keyOf).join("|");
  useEffect(() => {
    if (!online) return;
    let alive = true;
    for (const s of stays) {
      if (s.name.trim().length < 3 || known(s) !== undefined) continue;
      placePhoto(s.name, s.coords, s.coords ? within(s) : undefined)
        .then((p) => {
          if (p && !cachedPhoto(photoKey(s.name))) rememberPhoto(photoKey(s.name), p);
          if (alive) redraw((n) => n + 1);
        })
        // No signal, or Wikipedia is busy: the place keeps its drawing
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, online]);
  return stays.map((s) => known(s) ?? null);
}
