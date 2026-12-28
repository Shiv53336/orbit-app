"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { PlacePhoto } from "@/lib/placePhoto";
import type { Trip } from "@/lib/types";
import { useTripPicture, type TripPicture } from "../../paper";
import { PhotoCreditsSheet } from "../../trip/PhotoCredits";

/**
 * A screen full of trips shows a photo for each. Every one that comes from Wikipedia is written down here, so a
 * single "Photo credits" line at the foot of the screen names them all.
 */
const Credits = createContext<{ found: PlacePhoto[]; add: (p: PlacePhoto) => void }>({ found: [], add: () => undefined });

export function PictureCredits({ children }: { children: ReactNode }) {
  const [found, setFound] = useState<PlacePhoto[]>([]);
  const add = useCallback((p: PlacePhoto) => setFound((list) => (list.some((x) => x.source === p.source) ? list : [...list, p])), []);
  const value = useMemo(() => ({ found, add }), [found, add]);
  return <Credits.Provider value={value}>{children}</Credits.Provider>;
}

/** The trip's picture (components/paper useTripPicture), with its photo's credit written down for the line below. */
export function usePicture(trip: Pick<Trip, "name" | "days" | "badge" | "destinations">, day?: number): TripPicture {
  const picture = useTripPicture(trip, day);
  const { add } = useContext(Credits);
  const { credit } = picture;
  useEffect(() => {
    if (credit) add(credit);
  }, [credit, add]);
  return picture;
}

export function PhotoCreditsLine() {
  const { found } = useContext(Credits);
  const [open, setOpen] = useState(false);
  if (!found.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="ah-end">
        Photo credits
      </button>
      {open && <PhotoCreditsSheet photos={found} onClose={() => setOpen(false)} />}
    </>
  );
}
