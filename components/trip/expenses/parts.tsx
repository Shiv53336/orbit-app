"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { memberNow } from "@/lib/money";
import { shortNames } from "@/lib/moneyView";
import { useOnline } from "@/lib/hooks";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { stopPlace } from "@/lib/planText";
import type { Expense, Member } from "@/lib/types";
import { dayPhotoPlaces, usePlacePhotos, type PhotoPlace } from "@/lib/usePlacePhotos";
import { Img } from "../../paper";
import { initialOf } from "../../ui/Avatar";
import { cn } from "../../ui/cn";
import { useStopIndex } from "../parts";
import { useTripData } from "../TripContext";
import { CATEGORY_ART } from "./look";

/** A person's initial on their own colour. Decoration: the name is always beside it. */
export function Face({ member, name }: { member: Member | undefined; name?: string }) {
  return (
    <span className="mn-av" data-c={member?.color} aria-hidden>
      {initialOf(member?.name ?? name ?? "?")}
    </span>
  );
}

/**
 * Names as this screen says them: "You" or "you" for the person looking, first names for the rest. Reads ids
 * from before a name on the list was linked to an account too, as the balances do.
 */
export function useNames() {
  const { trip, me } = useTripData();
  return useMemo(() => {
    const short = shortNames(trip.members);
    const now = (id: string) => memberNow(trip.members, id);
    const plain = (id: string) => short(now(id)?.id ?? id) ?? "Former member";
    const mine = (id: string) => now(id)?.id === me.id;
    return {
      member: now,
      mine,
      plain,
      /** At the start of a line */
      You: (id: string) => (mine(id) ? "You" : plain(id)),
      /** Inside one: "Paid by you" */
      you: (id: string) => (mine(id) ? "you" : plain(id)),
    };
  }, [trip.members, me.id]);
}

/**
 * The picture beside each expense: a photo of the stop it was for, else the drawing for its type. The photos
 * are the ones the map and the Plan already look up (by the stop's English name, near its pin).
 */
export function useExpensePictures(expenses: Expense[]): { of: (e: Expense) => PlacePhoto | null; photos: PlacePhoto[] } {
  const stops = useStopIndex();
  const online = useOnline();
  const places = useMemo(() => {
    const out = new Map<string, PhotoPlace>();
    for (const e of expenses) {
      const stop = e.stopId ? stops.get(e.stopId)?.stop : undefined;
      const [p] = stop?.coords ? dayPhotoPlaces([{ place: stopPlace(stop, true), coords: stop.coords }]) : [];
      if (p?.coords) out.set(e.id, { name: p.name, coords: p.coords });
    }
    return out;
  }, [expenses, stops]);
  const wanted = useMemo(() => [...places.values()], [places]);
  const found = usePlacePhotos(wanted, online);
  return useMemo(() => {
    const of = (e: Expense) => {
      const p = places.get(e.id);
      return (p && found[photoKey(p.name, p.coords)]) ?? null;
    };
    const bySource = new Map<string, PlacePhoto>();
    for (const e of expenses) {
      const p = of(e);
      if (p) bySource.set(p.source, p);
    }
    return { of, photos: [...bySource.values()] };
  }, [places, found, expenses]);
}

/** The square picture of an expense or of a type of expense. */
export function Picture({ category, photo, className }: { category: Expense["category"]; photo?: PlacePhoto | null; className?: string }) {
  const art = CATEGORY_ART[category] ?? CATEGORY_ART.Misc;
  return (
    <span className={cn("pp-thumb", className)} aria-hidden>
      <Img sources={photo ? [photo.thumb, art] : [art]} />
    </span>
  );
}

/** A bar that grows to its share, with a line across it for someone's own share. The figure is in words beside it. */
export function Bar({ pct, line }: { pct: number; line?: number }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <span className="mn-bar" aria-hidden>
      <span>{pct > 0 && <i style={{ "--w": `${w}%` } as React.CSSProperties} />}</span>
      {line !== undefined && <u style={{ left: `${line}%` }} />}
    </span>
  );
}

/** A section's heading on the page. */
export function Sec({ title, side, first }: { title: ReactNode; side?: ReactNode; first?: boolean }) {
  return (
    <div className={cn("mn-sec", first && "mn-sec-first")}>
      <h2>{title}</h2>
      {side && <span>{side}</span>}
    </div>
  );
}

/** The heading of a sheet in this tab. */
export const SheetTitle = ({ children }: { children: ReactNode }) => <span className="mn-st">{children}</span>;
