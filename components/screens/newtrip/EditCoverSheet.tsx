"use client";

import { useState } from "react";
import { useOnline } from "@/lib/hooks";
import { same } from "@/lib/merge";
import { defaultBadge } from "@/lib/migrate";
import { creditLine } from "@/lib/placePhoto";
import { swapCover } from "@/lib/tripCover";
import { useTripPlace } from "@/lib/usePlacePhotos";
import type { Photo, Trip, TripBadge } from "@/lib/types";
import { Img, isDrawnCover, PaperButton, useTripPicture } from "../../paper";
import { coverChanged } from "../../trip/photos/cover";
import { Sheet } from "../../ui/Sheet";
import { toastError } from "../../ui/Toast";
import { BadgeTile } from "../../ui/TripBadge";
import { CoverFields, CoverPreview, themeOf, useBadgeDraft } from "./badge";
import "./newtrip.css";

/** The cover of a trip that exists: a photo, or an icon that picks one of Orbit's drawings. */
export function EditCoverSheet({ trip, photos, onClose }: { trip: Trip; photos: Photo[]; onClose: () => void }) {
  const current = trip.badge ?? defaultBadge(trip.theme);
  const online = useOnline();
  // A photo of the place it goes to: offered, never put on by itself
  const place = useTripPlace(trip.destinations?.[0]?.name ?? trip.name, online);
  const badge = useBadgeDraft({ start: current, place, auto: false });
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const next = await badge.store();
      if (!same(next, current)) coverChanged(await swapCover(trip, { badge: next, ...(next.kind === "icon" ? { theme: themeOf(next.color) } : {}) }));
      onClose();
    } catch (err) {
      toastError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<span className="t-headline">Trip cover</span>}
      footer={
        <PaperButton tone="navy" className="w-full" loading={busy} disabled={badge.unfinished} onClick={() => void save()}>
          Save cover
        </PaperButton>
      }
    >
      {badge.shown || badge.kept ? (
        <>
          <CoverPreview badge={badge} name={trip.name} />
          <p className="t-label text-muted px-1">Everyone on the trip sees it on Home and in the trip.</p>
        </>
      ) : (
        <IconCover trip={trip} badge={badge.unfinished ? current : { kind: "icon", icon: badge.icon, color: badge.color }} />
      )}
      <CoverFields badge={badge} photos={photos} />
    </Sheet>
  );
}

/**
 * What an icon gives: the picture everyone sees (its drawing; the place's picture for the two icons without one),
 * and apart from it the icon on its colour, which only the people being invited see.
 */
function IconCover({ trip, badge }: { trip: Trip; badge: TripBadge }) {
  const seen = useTripPicture({ ...trip, badge });
  const drawn = isDrawnCover({ badge });
  return (
    <>
      <div className="nt-cover">
        <Img sources={seen.sources} eager />
        <div>
          <b className="truncate">{trip.name}</b>
          {seen.credit && (
            <a href={seen.credit.source} target="_blank" rel="noopener noreferrer" className="block relative underline underline-offset-2 [overflow-wrap:anywhere] before:absolute before:-inset-y-3 before:inset-x-0 before:content-['']">
              {creditLine(seen.credit)}
            </a>
          )}
        </div>
      </div>
      <p className="t-label text-muted px-1">
        {drawn ? "Everyone on the trip sees this drawing, on Home and in the trip." : `This icon has no drawing of its own, so everyone sees ${seen.credit ? "the picture of the place" : "the one Orbit picks"}, on Home and in the trip.`}
      </p>
      {badge.kind === "icon" && (
        <div className="pp-card flex items-center gap-3 p-3">
          <BadgeTile badge={badge} className="w-12 h-12 rounded-2xl" />
          <p className="min-w-0 flex-1 t-label text-muted">
            <b className="block t-body font-bold text-ink">On the invite</b>
            The icon and its colour show to people as they join.
          </p>
        </div>
      )}
    </>
  );
}
