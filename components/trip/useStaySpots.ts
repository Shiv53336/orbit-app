"use client";

import { useEffect, useState } from "react";
import { haversineKm } from "@/lib/geo";
import type { LatLng } from "@/lib/types";
import { spotByName } from "@/lib/whichPlace";
import { cachedPlace, findPlace, placeKey, rememberPlace, type WikiPlace } from "@/lib/wikiPlaces";

/** A town's article may stand some way from the map's pin; a country's or an island's much further */
const TOWN_KM = 150;
const WIDE_KM = 1500;

export interface Stay {
  name: string;
  coords?: LatLng | null;
  /** A country, a state or an island: its middle is a matter of opinion */
  wide?: boolean;
  /** A trip's name, which only may be a place's */
  tripName?: boolean;
  /** The place before it, while the map search may still say which one of the name is meant */
  near?: LatLng | null;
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

/** What is known of where it is. A name alone can be that of several places: then nothing (lib/whichPlace.ts) */
const spotOf = (s: Stay): WikiPlace | null => (!needed(s) ? null : s.coords || s.tripName ? (known(s) ?? null) : spotByName(s.name, known(s), s.near));

export interface StaySpots {
  /** Where each place is; null while that isn't known */
  spots: (WikiPlace | null)[];
  /** Whether that is still being looked up, or couldn't be. Null: there is an answer, or nothing to look up */
  looks: ("looking" | "failed" | null)[];
  /** Looks up again what failed */
  retry: () => void;
}

/**
 * Where each of a trip's places is, in the same order, for the ones added by their name or as wide as a country: null
 * while it isn't known. The place's pin decides between two of the same name. Each answer is also kept under the name
 * alone, which is how the plan looks up where a trip goes.
 */
export function useStaySpots(stays: Stay[], online: boolean): StaySpots {
  const [, redraw] = useState(0);
  /** Places whose look-up broke off (no signal, or Wikipedia is busy), until it is tried again */
  const [failed, setFailed] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const sig = stays.map(keyOf).join("|");
  useEffect(() => {
    if (!online) return;
    let alive = true;
    setFailed((f) => (f.length ? [] : f));
    for (const s of stays) {
      if (!needed(s) || known(s) !== undefined) continue;
      findPlace(s.name, s.coords, s.coords ? within(s) : undefined)
        .then((p) => {
          if (p && !cachedPlace(placeKey(s.name))) rememberPlace(placeKey(s.name), p);
          if (alive) redraw((n) => n + 1);
        })
        // The place is put on the map later
        .catch(() => alive && setFailed((f) => [...f, keyOf(s)]));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, online, attempt]);
  return {
    spots: stays.map(spotOf),
    looks: stays.map((s) => (!needed(s) || known(s) !== undefined || spotOf(s) || !online ? null : failed.includes(keyOf(s)) ? "failed" : "looking")),
    retry: () => setAttempt((n) => n + 1),
  };
}
