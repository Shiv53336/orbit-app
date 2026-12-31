"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { chosenScene, sceneFor } from "@/lib/cover-scene";
import { tripPhase } from "@/lib/dates";
import { useBlobUrl, useNow } from "@/lib/hooks";
import { comesIn, hasSpare, isDrawn, leavePicture, takePicture } from "@/lib/keptPicture";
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

/** Every picture that has been drawn since Orbit was opened: it never fades in again */
const seen = new Set<string>();

/**
 * An image that moves on to the next source when one can't be loaded. `atOnce`: drawn in the same frame as the page around
 * it, never a frame later. An `eager` one that was not there yet fades in; one that was on the screen before stays in view.
 */
export function Img({ sources, className, alt = "", eager, atOnce }: { sources: string[]; className?: string; alt?: string; eager?: boolean; atOnce?: boolean }) {
  const [at, setAt] = useState(0);
  const sig = sources.join("|");
  useEffect(() => setAt(0), [sig]);
  const src = sources[Math.min(at, sources.length - 1)];
  const img = useRef<HTMLImageElement>(null);
  /** The same picture from the screen before, in this one's place until this one can be drawn */
  const before = useRef<HTMLImageElement | null>(null);
  /** It is not to be seen until it is whole, and then it fades in */
  const fades = useRef(false);
  useLayoutEffect(() => {
    const el = img.current;
    if (!el || !src) return;
    const drawn = el.complete;
    // Only where the two can lie over each other: side by side they would push the page about
    const old = !drawn && hasSpare(src) && getComputedStyle(el).position === "absolute" ? (takePicture(src) as HTMLImageElement | null) : null;
    const way = comesIn({ drawn, stood: !!old, eager: !!eager, seen: seen.has(src), reduced: reducedMotion() });
    if (drawn) seen.add(src);
    if (way === "fade") {
      fades.current = true;
      el.style.opacity = "0";
    } else if (old) {
      for (const a of old.getAnimations?.() ?? []) a.cancel();
      old.style.opacity = "";
      old.className = el.className;
      old.alt = "";
      old.decoding = "sync";
      before.current = old;
      el.before(old);
    }
    return () => {
      const stood = before.current;
      fades.current = false;
      before.current = null;
      el.style.opacity = "";
      stood?.remove();
      // Its screen is closing: what was on show is there for the next one, should it have the same picture
      if (isDrawn(el) && el.getAttribute("src") === src) leavePicture(src, el);
      else if (stood) leavePicture(src, stood);
    };
  }, [src, eager]);
  function arrived() {
    const el = img.current;
    if (!el || !src) return;
    seen.add(src);
    if (fades.current) {
      fades.current = false;
      el.style.opacity = "";
      el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    }
    const stood = before.current;
    before.current = null;
    if (stood) void Promise.resolve(el.decode?.()).catch(() => {}).then(() => stood.remove());
  }
  function failed() {
    fades.current = false;
    if (img.current) img.current.style.opacity = "";
    setAt((n) => (n < sources.length - 1 ? n + 1 : n));
  }
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={img} src={src} alt={alt} draggable={false} loading={eager ? "eager" : "lazy"} decoding={atOnce ? "sync" : "async"} onLoad={arrived} onError={failed} className={className} />
  );
}

const Kept = createContext<HTMLElement | null>(null);

/**
 * The picture over a trip's tabs. There is one for as long as the trip is open: each tab brings its own page and its own
 * words, and the picture moves into it as it is, drawn, in the same frame. Never a new one, which would have to load.
 */
export function KeptPicture({ trip, children }: { trip: Trip; children: ReactNode }) {
  const phase = tripPhase(trip, useNow(60_000));
  const picture = useTripPicture(trip, phase.phase === "live" ? phase.day : undefined);
  const [host] = useState(() => {
    if (typeof document === "undefined") return null;
    const el = document.createElement("div");
    el.style.display = "contents";
    return el;
  });
  return (
    <Kept.Provider value={host}>
      {children}
      {/* After the page, so that it stands in it before it looks for the picture of the screen before */}
      {host && createPortal(<HeroImg picture={picture} atOnce />, host)}
    </Kept.Provider>
  );
}

/** Where the trip's one picture stands on the tab that is open */
function KeptHere() {
  const host = useContext(Kept);
  const at = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (host) at.current?.append(host);
  }, [host]);
  return <div ref={at} className="contents" />;
}

const HeroImg = ({ picture, atOnce }: { picture: TripPicture; atOnce?: boolean }) => <Img sources={picture.sources} eager atOnce={atOnce} className={cn("pp-hero-img", picture.photo && "pp-hero-photo")} />;

/** The big picture at the top of a screen. `picture` left out: a trip's tab, which has the trip's own (<KeptPicture>). `small` is the shorter one inside a trip. Its words go in <HeroText>. */
export function PlaceHero({ picture, small, children, tripId, className }: { picture?: TripPicture; small?: boolean; children: ReactNode; tripId?: string; className?: string }) {
  return (
    <div className={cn("pp-hero", small && "pp-hero-sm", className)} data-trip-photo={small ? undefined : tripId} data-trip-hero={small ? tripId : undefined}>
      {picture ? <HeroImg picture={picture} atOnce={small} /> : <KeptHere />}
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
