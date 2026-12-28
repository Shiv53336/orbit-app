"use client";

import { useState } from "react";
import { forgetBlobUrl, useOnline } from "@/lib/hooks";
import { defaultBadge } from "@/lib/migrate";
import { repo } from "@/lib/repo";
import { useTripPlace } from "@/lib/usePlacePhotos";
import type { Photo, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { CoverFields, CoverPreview, themeOf, useBadgeDraft } from "./badge";
import "./newtrip.css";

/** The cover of a trip that exists: what it looks like on Home for everyone in it. */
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
      await repo().updateTrip(trip.id, { badge: next, ...(next.kind === "icon" ? { theme: themeOf(next.color) } : {}) });
      // The old photo goes only once the trip no longer points to it
      if (current.kind === "photo" && (next.kind !== "photo" || next.blobKey !== current.blobKey)) {
        // The cover is changed whether or not the old file can go now
        await repo()
          .deleteBlob(current.blobKey)
          .catch(() => undefined);
        forgetBlobUrl(current.blobKey);
      }
      toast("Trip cover updated");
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
      <CoverPreview badge={badge} name={trip.name} />
      <p className="t-label text-muted px-1">Shown on Home for everyone in this trip.</p>
      <CoverFields badge={badge} photos={photos} />
    </Sheet>
  );
}
