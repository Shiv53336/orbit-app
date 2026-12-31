"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { chosenScene, sceneFor } from "@/lib/cover-scene";
import { useBlobUrl } from "@/lib/hooks";
import { sceneFile } from "@/lib/silhouette";
import type { Trip } from "@/lib/types";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";

type PictureTrip = Pick<Trip, "name" | "days" | "badge" | "destinations">;

/** Orbit's own drawing for a trip or a place (public/art, lib/silhouette.ts): the one its icon picks, else the place it goes to. */
export const artFor = (trip: PictureTrip, day?: number): string => sceneFile(sceneFor(trip, day));

export interface TripPicture {
  /** What to try, best first; the drawing is always last and is part of the app */
  sources: string[];
  /** A photo somebody uploaded, not a drawing: it is shown centred */
  photo: boolean;
}

/** True when the picture on show is a drawing somebody picked: "back to the place" is then a change of its own. */
export const isDrawnCover = (trip: Pick<Trip, "badge">): boolean => !!chosenScene(trip.badge);

/** The photo somebody chose from their phone or the trip. Covers were once made from a photo on Wikipedia too (those carry a credit): they show the drawing now. */
export const ownCover = (badge: Trip["badge"]) => (badge?.kind === "photo" && !badge.credit ? badge : null);

/**
 * The picture of a trip: a cover somebody uploaded, else one of Orbit's drawings: the one that was chosen, or the one
 * of the place it goes to (on `day`, for a trip to several places). There at once, with no signal too.
 */
export function useTripPicture(trip: PictureTrip, day?: number): TripPicture {
  const cover = useBlobUrl(ownCover(trip.badge)?.blobKey ?? null);
  const art = artFor(trip, day);
  return { sources: cover ? [cover, art] : [art], photo: !!cover };
}

/** An image that moves on to the next source when one can't be loaded. `atOnce`: drawn in the same frame as the page around it, never a frame later. An `eager` one that was not there yet fades in. */
export function Img({ sources, className, alt = "", eager, atOnce }: { sources: string[]; className?: string; alt?: string; eager?: boolean; atOnce?: boolean }) {
  const [at, setAt] = useState(0);
  const sig = sources.join("|");
  useEffect(() => setAt(0), [sig]);
  const src = sources[Math.min(at, sources.length - 1)];
  const img = useRef<HTMLImageElement>(null);
  /** It was still on its way when the page around it was drawn */
  const late = useRef(false);
  useLayoutEffect(() => {
    late.current = !!eager && !!img.current && !img.current.complete;
  }, [src, eager]);
  function arrived() {
    if (late.current && !reducedMotion()) img.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    late.current = false;
  }
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={img} src={src} alt={alt} draggable={false} loading={eager ? "eager" : "lazy"} decoding={atOnce ? "sync" : "async"} onLoad={arrived} onError={() => setAt((n) => (n < sources.length - 1 ? n + 1 : n))} className={className} />
  );
}

/** The big picture at the top of a screen. `small` is the shorter one inside a trip. Its words go in <HeroText>. */
export function PlaceHero({ picture, small, children, tripId, className }: { picture: TripPicture; small?: boolean; children: ReactNode; tripId?: string; className?: string }) {
  return (
    <div className={cn("pp-hero", small && "pp-hero-sm", className)} data-trip-photo={small ? undefined : tripId} data-trip-hero={small ? tripId : undefined}>
      {/* A trip's tabs each bring their own: it has to be there from the first frame, or the picture blinks at every tap */}
      <Img sources={picture.sources} eager atOnce={small} className={cn("pp-hero-img", picture.photo && "pp-hero-photo")} />
      {children}
    </div>
  );
}

/** A small rounded picture of a trip beside a row. */
export function TripThumb({ trip, className }: { trip: PictureTrip; className?: string }) {
  const pic = useTripPicture(trip);
  return (
    <span className={cn("pp-thumb", className)} aria-hidden>
      <Img sources={pic.sources} />
    </span>
  );
}
