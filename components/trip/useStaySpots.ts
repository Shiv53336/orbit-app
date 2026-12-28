"use client";

import { useEffect, useState } from "react";
import { haversineKm } from "@/lib/geo";
import type { LatLng } from "@/lib/types";
import { cachedPlace, findPlace, placeKey, rememberPlace, type WikiPlace } from "@/lib/wikiPlaces";

/** A town's article may stand some way from the map's pin; a country's or an island's much further */
const TOWN_KM = 150;
const WIDE_KM = 1500;

export interface Stay {
  name: string;
  coords?: LatLng | null;
  /** A country, a state or an island: its middle is a matter of opinion */
  wide?: boolean;
}

const within = (s: Stay) => (s.wide ? WIDE_KM : TOWN_KM);
const keyOf = (s: Stay) => placeKey(s.name, s.coords, s.coords ? within(s) : undefined);
/** A town with a pin needs nothing looked up; a wide area's article often stands where people go */
const needed = (s: Stay) => s.name.trim().length >= 3 && (!s.coords || !!s.wide);

/** What is known already: the answer for this very spot, or the one the rest of the app has for the name if it is the same place. */
function known(s: Stay): WikiPlace | null | undefined {
  const hit = cachedPlace(keyOf(s));
  if (hit || !s.coords) return hit;
  const named = cachedPlace(placeKey(s.name));
  return named && haversineKm(named.at, s.coords) <= within(s) ? named : hit;
}

/**
 * Where each of a trip's places is, in the same order, for the ones added by their name or as wide as a country: null
 * while it isn't known. The place's pin decides between two of the same name. Each answer is also kept under the name
 * alone, which is how the plan looks up where a trip goes.
 */
export function useStaySpots(stays: Stay[], online: boolean): (WikiPlace | null)[] {
  const [, redraw] = useState(0);
  const sig = stays.map(keyOf).join("|");
  useEffect(() => {
    if (!online) return;
    let alive = true;
    for (const s of stays) {
      if (!needed(s) || known(s) !== undefined) continue;
      findPlace(s.name, s.coords, s.coords ? within(s) : undefined)
        .then((p) => {
          if (p && !cachedPlace(placeKey(s.name))) rememberPlace(placeKey(s.name), p);
          if (alive) redraw((n) => n + 1);
        })
        // No signal, or Wikipedia is busy: the place is put on the map later
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, online]);
  return stays.map((s) => (needed(s) ? (known(s) ?? null) : null));
}
