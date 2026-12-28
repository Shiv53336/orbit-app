"use client";

import { useEffect, useState, type ReactNode } from "react";
import { sceneFor, type CoverScene } from "@/lib/cover-scene";
import { useBlobUrl, useOnline } from "@/lib/hooks";
import type { PlacePhoto } from "@/lib/placePhoto";
import { useTripPlace } from "@/lib/usePlacePhotos";
import type { Trip } from "@/lib/types";
import { cn } from "../ui/cn";

/** Orbit's own drawings, for a trip whose place has no photo (or while offline). Made for this app: public/art. */
const ART: Record<CoverScene, string> = { beach: "coast", hills: "hills", temple: "temple", ruins: "ruins", river: "river", road: "hills", city: "city", orbit: "island" };
export const artFor = (trip: Pick<Trip, "name" | "days" | "badge">): string => `/art/${ART[sceneFor(trip)]}.jpg`;

/** The same Wikipedia photo, wide enough for the top of a phone screen. 960 is one of the sizes Wikimedia keeps ready. */
export const widePhoto = (thumb: string, width = 960): string => thumb.replace(/\/\d+px-(?=[^/]+$)/, `/${width}px-`);

export interface TripPicture {
  /** What to try, best first; the drawing is always last and is part of the app */
  sources: string[];
  /** A photo, not a drawing: it is shown centred */
  photo: boolean;
  /** Who made the photo, when it comes from Wikipedia: every screen that shows it must offer this credit */
  credit: PlacePhoto | null;
}

type PictureTrip = Pick<Trip, "name" | "days" | "badge" | "destinations">;

/**
 * The drawing a person chose: every icon but the compass (which each trip starts with) and the camera has a drawing
 * of its own. "" while the trip has none of those.
 */
const chosenArt = (badge: Trip["badge"]): string => (badge?.kind === "icon" && sceneFor({ name: "", days: [], badge }) !== "orbit" ? artFor({ name: "", days: [], badge }) : "");

/** True when the picture on show is a drawing somebody picked: "back to the place" is then a change of its own. */
export const isDrawnCover = (trip: Pick<Trip, "badge">): boolean => !!chosenArt(trip.badge);

/**
 * The picture of a trip: a cover someone uploaded or a drawing someone chose, else a photo of the place it goes to
 * (on `day`, for a trip to several places), else one of Orbit's drawings.
 */
export function useTripPicture(trip: PictureTrip, day?: number): TripPicture {
  const online = useOnline();
  const badge = trip.badge?.kind === "photo" ? trip.badge : null;
  const own = !!badge && !badge.credit;
  const drawn = chosenArt(trip.badge);
  const cover = useBlobUrl(badge?.blobKey ?? null);
  const dest = trip.destinations?.find((d) => day && day >= d.fromDay && day <= d.toDay) ?? trip.destinations?.[0];
  const place = useTripPlace(own || drawn ? "" : (dest?.name ?? trip.name), online);
  const art = artFor(trip);
  if (drawn) return { sources: [drawn], photo: false, credit: null };
  if (own) return { sources: cover ? [cover, art] : [art], photo: !!cover, credit: null };
  if (place) return { sources: [widePhoto(place.thumb), place.thumb, ...(cover ? [cover] : []), art], photo: true, credit: place };
  return { sources: cover ? [cover, art] : [art], photo: !!cover, credit: null };
}

/** An image that moves on to the next source when one can't be loaded. */
export function Img({ sources, className, alt = "", eager }: { sources: string[]; className?: string; alt?: string; eager?: boolean }) {
  const [at, setAt] = useState(0);
  const sig = sources.join("|");
  useEffect(() => setAt(0), [sig]);
  const src = sources[Math.min(at, sources.length - 1)];
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} draggable={false} referrerPolicy="no-referrer" loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setAt((n) => (n < sources.length - 1 ? n + 1 : n))} className={className} />
  );
}

/** The big picture at the top of a screen. `small` is the shorter one inside a trip. Its words go in <HeroText>. */
export function PlaceHero({ picture, small, children, tripId, className }: { picture: TripPicture; small?: boolean; children: ReactNode; tripId?: string; className?: string }) {
  return (
    <div className={cn("pp-hero", small && "pp-hero-sm", className)} data-trip-photo={small ? undefined : tripId} data-trip-hero={small ? tripId : undefined}>
      <Img sources={picture.sources} eager className={cn("pp-hero-img", picture.photo && "pp-hero-photo")} />
      {children}
    </div>
  );
}

/** A small rounded picture beside a row. Pass the photo's address, or a trip for its own picture. */
export function TripThumb({ trip, className }: { trip: PictureTrip; className?: string }) {
  const pic = useTripPicture(trip);
  // The small copy is enough here
  return (
    <span className={cn("pp-thumb", className)} aria-hidden>
      <Img sources={pic.credit ? pic.sources.slice(1) : pic.sources} />
    </span>
  );
}
