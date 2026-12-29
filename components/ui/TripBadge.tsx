"use client";

import type { ReactNode } from "react";
import { sceneFor } from "@/lib/cover-scene";
import { useBlobUrlState } from "@/lib/hooks";
import { defaultBadge } from "@/lib/migrate";
import { sceneFile } from "@/lib/silhouette";
import { BADGE_COLOR_CLASS } from "@/lib/theme";
import type { BadgeIcon, Trip, TripBadge } from "@/lib/types";
import { cn } from "./cn";

export const BADGE_ICON_META: Record<BadgeIcon, { label: string; path: ReactNode }> = {
  temple: {
    label: "Temple",
    path: (
      <>
        <path d="M12 2L8 7h8l-4-5z" />
        <path d="M6 11h12" />
        <path d="M4 21h16" />
        <path d="M6 21V11" />
        <path d="M18 21V11" />
        <path d="M10 21v-5a2 2 0 0 1 4 0v5" />
      </>
    ),
  },
  car: {
    label: "Road trip",
    path: (
      <>
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" />
        <circle cx="17" cy="17" r="2" />
      </>
    ),
  },
  mountain: { label: "Mountains", path: <path d="m8 3 4 8 5-5 5 15H2L8 3z" /> },
  waves: {
    label: "Beach",
    path: (
      <>
        <path d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
        <path d="M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
        <circle cx="12" cy="6" r="2" />
      </>
    ),
  },
  plane: {
    label: "Flight",
    path: (
      <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
    ),
  },
  compass: {
    label: "Explore",
    path: (
      <>
        <circle cx="12" cy="12" r="10" />
        <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
      </>
    ),
  },
  tent: {
    label: "Camp",
    path: (
      <>
        <path d="M3.5 21 14 3" />
        <path d="M20.5 21 10 3" />
        <path d="M15.5 21 12 15l-3.5 6" />
        <path d="M2 21h20" />
      </>
    ),
  },
  camera: {
    label: "Photo",
    path: (
      <>
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
        <circle cx="12" cy="13" r="3" />
      </>
    ),
  },
};

export function BadgeGlyph({ icon, className = "w-6 h-6" }: { icon: BadgeIcon; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {BADGE_ICON_META[icon]?.path ?? BADGE_ICON_META.compass.path}
    </svg>
  );
}

/** Renders a badge spec (also used live in the editor before saving). previewUrl overrides a photo blob. */
export function BadgeTile({ badge, previewUrl, fallback, className = "w-12 h-12 rounded-2xl" }: { badge: TripBadge; previewUrl?: string | null; fallback?: TripBadge; className?: string }) {
  const blob = useBlobUrlState(badge.kind === "photo" && !previewUrl ? badge.blobKey : null);
  const url = previewUrl ?? blob.url;
  // A photo that can't be loaded (offline, or not uploaded yet) shows the icon badge instead of pulsing forever
  const shown: TripBadge = badge.kind === "photo" && !url && blob.missing ? fallback ?? { kind: "icon", icon: "compass", color: "indigo" } : badge;
  return (
    <div className={cn("overflow-hidden shrink-0 border border-line shadow-xs flex items-center justify-center", className)}>
      {shown.kind === "photo" ? (
        // eslint-disable-next-line @next/next/no-img-element
        url ? <img src={url} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full bg-well animate-pulse" />
      ) : (
        <div className={cn("w-full h-full flex items-center justify-center", BADGE_COLOR_CLASS[shown.color]?.tile ?? BADGE_COLOR_CLASS.indigo.tile)}>
          <BadgeGlyph icon={shown.icon} />
        </div>
      )}
    </div>
  );
}

/** The one trip badge, for the people being invited: Join, Requested, Welcome. A cover once made from a photo on Wikipedia (it carries a credit) shows the drawing of the place. */
export function TripBadgeTile({ trip, className }: { trip: Trip; className?: string }) {
  if (trip.badge?.kind === "photo" && trip.badge.credit) return <BadgeTile badge={trip.badge} previewUrl={sceneFile(sceneFor(trip))} className={className} />;
  return <BadgeTile badge={trip.badge ?? defaultBadge(trip.theme)} fallback={defaultBadge(trip.theme)} className={className} />;
}
