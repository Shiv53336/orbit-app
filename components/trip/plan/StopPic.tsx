"use client";

import { aroundOf, OWN_PIC, stopArt } from "@/lib/stopArt";
import type { Stop } from "@/lib/types";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";

/** A stop's picture: Orbit's drawing of what it is, or the map with a pin for a stop no drawing fits. */
export function StopPic({ stop, className }: { stop: Pick<Stop, "place" | "placeEn" | "coords" | "leg"> & Partial<Pick<Stop, "id" | "chips">>; className?: string }) {
  const { trip } = useTripData();
  return (
    <span className={cn("pl-pic", className)} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={stopArt(stop, aroundOf(trip, stop.id)) ?? OWN_PIC} alt="" draggable={false} decoding="async" />
    </span>
  );
}

/** The two-line grip and the arrows of the Plan: the shared set has none like them */
export function LineIcon({ name, className }: { name: "grip" | "up" | "down"; className?: string }) {
  const d = { grip: "M5 9h14M5 15h14", up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6" }[name];
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
