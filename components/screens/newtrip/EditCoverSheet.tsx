"use client";

import { useState } from "react";
import { same } from "@/lib/merge";
import { defaultBadge } from "@/lib/migrate";
import { swapCover } from "@/lib/tripCover";
import type { Photo, Trip, TripBadge } from "@/lib/types";
import { Img, isDrawnCover, PaperButton, useTripPicture } from "../../paper";
import { coverChanged } from "../../trip/photos/cover";
import { Sheet } from "../../ui/Sheet";
import { toastError } from "../../ui/Toast";
import { BadgeTile } from "../../ui/TripBadge";
import { CoverFields, CoverPreview, themeOf, useBadgeDraft } from "./badge";
import "./newtrip.css";

/** The cover of a trip that exists: its place, a photo, or an icon that picks one of Orbit's drawings. */
export function EditCoverSheet({ trip, photos, onClose }: { trip: Trip; photos: Photo[]; onClose: () => void }) {
  const current = trip.badge ?? defaultBadge(trip.theme);
  const badge = useBadgeDraft({ start: current });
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
        <PaperButton tone="navy" className="w-full" loading={busy} onClick={() => void save()}>
          Save cover
        </PaperButton>
      }
    >
      {badge.shown || badge.kept ? (
        <>
          <CoverPreview badge={badge} of={trip} />
          <p className="t-label text-muted px-1">Everyone on the trip sees it on Home and in the trip.</p>
        </>
      ) : (
        <IconCover trip={trip} badge={badge.badge} />
      )}
      <CoverFields badge={badge} of={trip} photos={photos} />
    </Sheet>
  );
}

/**
 * What an icon gives: the picture everyone sees (its drawing; the place for the two icons without one),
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
        </div>
      </div>
      <p className="t-label text-muted px-1">
        {drawn ? "Everyone on the trip sees this drawing, on Home and in the trip." : "Everyone on the trip sees Orbit's drawing of the place, on Home and in the trip."}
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
