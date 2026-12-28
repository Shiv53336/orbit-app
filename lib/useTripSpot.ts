"use client";

import { useEffect, useMemo, useState } from "react";
import { AROUND_KM, cachedPhoto, photoKey, placePhoto, type PlacePhoto } from "./placePhoto";
import type { LatLng, Stop, Trip, TripDoc } from "./types";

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

/**
 * Where a trip goes, to look for sights while its days have no pins. A trip has a name of its own ("Mum's 60th"),
 * so the place it was made for counts first, and only a trip without one is looked up by its name.
 */
export function useTripSpot(trip: Pick<Trip, "name" | "destinations">, online: boolean): { title: string; at: LatLng } | null {
  const first = trip.destinations?.[0];
  const found = useTripPlace(first?.name ?? trip.name, online && !first?.coords);
  if (first?.coords) return { title: first.name, at: first.coords };
  return found ? { title: first?.name ?? found.title, at: found.at } : null;
}

/** Words that mark a stop as travel, a meal or a bed, not what the day is about */
const NOT_A_SIGHT = /\b(hotel|resort|lodge|homestay|hostel|inn|stay|check[- ]?in|check[- ]?out|depart|departure|arrival|arrive|airport|station|flight|train|bus|cab|taxi|drive|drop|pick[- ]?up|breakfast|lunch|dinner|tea|coffee|halt|rest|shopping)\b/i;

export interface DayPlace {
  name: string;
  /** The stop's own pin, or for a stop without one the place the day is at (then `withinKm` is the wider AROUND_KM) */
  coords: LatLng | null;
  withinKm?: number;
}

/**
 * The places that can stand for a day, best first: its sights in the order they are visited,
 * then (only when they have a pin, so a common word can't match some other place) the rest.
 * Of either kind the `marked` ones come first: a stop with a ticket or a closing time is what the day is planned
 * around, more than a lane walked on the way there. Nothing beyond that is guessed.
 * At most three, so a day costs three lookups at worst.
 */
export function dayPhotoPlaces(stops: { place: string; coords?: LatLng | null; marked?: boolean }[], around?: LatLng | null): DayPlace[] {
  // A sight with no pin was looked up by its name alone, so "Fort" or "Mall Road" got the photo of whichever
  // place of that name Wikipedia lists first, anywhere in the world. It is now checked against where the day
  // is: one of the day's own pins, or `around` (the trip's nearest pin) when the day has none.
  const here = stops.find((s) => s.coords)?.coords ?? around ?? null;
  // "Kashi Vishwanath Temple - morning darshan" is looked up as "Kashi Vishwanath Temple"
  const named = [...stops.filter((s) => s.marked), ...stops.filter((s) => !s.marked)]
    .map((s): DayPlace => ({ name: s.place.split(/\s[—–-]\s|,|\(/)[0].trim(), ...(s.coords ? { coords: s.coords } : here ? { coords: here, withinKm: AROUND_KM } : { coords: null }) }))
    .filter((p) => p.name.length >= 3);
  const sights = named.filter((p) => !NOT_A_SIGHT.test(p.name));
  // A hotel or a station stands for the day only with a pin of its own
  const others = named.filter((p) => NOT_A_SIGHT.test(p.name) && p.coords && !p.withinKm);
  const seen = new Set<string>();
  return [...sights, ...others].filter((p) => !seen.has(p.name.toLowerCase()) && !!seen.add(p.name.toLowerCase())).slice(0, 3);
}

/** What a day is planned around: the stop closes at some time, or has a ticket in the Vault. A hotel's voucher says nothing about the day. */
export const markedStop = (stop: Pick<Stop, "closesAt">, docs: Pick<TripDoc, "category">[] = []): boolean => !!stop.closesAt || docs.some((d) => d.category === "Tickets & Darshan");

/** What the cache already says for one day: its photo, null when there is none, undefined when a lookup is still due. */
function cachedDayPhoto(places: DayPlace[]): PlacePhoto | null | undefined {
  for (const p of places) {
    const hit = cachedPhoto(photoKey(p.name, p.coords, p.withinKm));
    if (hit) return hit;
    if (hit === undefined) return undefined;
  }
  return null;
}

/**
 * One photo per day for the plan's day cards, from the day's own places (see dayPhotoPlaces).
 * Cached answers come back at once; the rest are looked up while online, one place at a
 * time per day. A day whose places Wikipedia doesn't know has null (the card draws a scene).
 */
export function useDayPhotos(days: DayPlace[][], online: boolean): (PlacePhoto | null)[] {
  const sig = days.map((d) => d.map((p) => photoKey(p.name, p.coords, p.withinKm)).join("|")).join("\n");
  const [found, setFound] = useState<(PlacePhoto | null)[]>(() => days.map((d) => cachedDayPhoto(d) ?? null));

  useEffect(() => {
    let alive = true;
    setFound(days.map((d) => cachedDayPhoto(d) ?? null));
    if (online) {
      days.forEach(async (places, i) => {
        if (cachedDayPhoto(places) !== undefined) return;
        for (const p of places) {
          const photo = await placePhoto(p.name, p.coords, p.withinKm).catch(() => undefined);
          if (!alive || photo === undefined) return;
          if (photo) {
            setFound((f) => f.map((x, k) => (k === i ? photo : x)));
            return;
          }
        }
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, online]);

  return found;
}
