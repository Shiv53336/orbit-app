"use client";

import { useMemo, useState } from "react";
import { useBlobUrl, useCollection } from "@/lib/hooks";
import { defaultBadge } from "@/lib/migrate";
import { tileFiles } from "@/lib/silhouette";
import { swapCover } from "@/lib/tripCover";
import type { BadgeIcon, Photo, Trip } from "@/lib/types";
import { Img, isDrawnCover, ownCover, useTripPicture } from "../../paper";
import { SheetTitle } from "../../trip/info/rows";
import { coverChanged, ownPlaceCover, photoCover, pictureCover, type CoverUndo } from "../../trip/photos/cover";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { CoverChoices, drawingOf } from "../newtrip/CoverChoices";

/** One of Orbit's drawings becomes the trip's picture for everyone. */
function drawnCover(trip: Trip, icon: BadgeIcon): Promise<CoverUndo> {
  const base = trip.badge?.kind === "icon" ? trip.badge : defaultBadge(trip.theme);
  return swapCover(trip, { badge: { kind: "icon", icon, color: base.kind === "icon" ? base.color : "indigo" } });
}

function Choice({ photo, disabled, onPick }: { photo: Photo; disabled: boolean; onPick: () => void }) {
  const url = useBlobUrl(photo.thumbKey);
  return (
    <button type="button" disabled={disabled} onClick={onPick} aria-label={`Use ${photo.caption || "this photo"} as the cover`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" draggable={false} />}
    </button>
  );
}

/**
 * The trip's cover, from its menu on Home: the drawing of the place, the photos the group loves most, one from the
 * phone, or one of Orbit's drawings. Only what changes the picture is offered; a tap shows it at once.
 */
export function CoverSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const photos = useCollection(trip.id, "photos");
  const [busy, setBusy] = useState(false);
  const own = !!ownCover(trip.badge);
  const now = useTripPicture(trip);
  const place = useTripPicture({ ...trip, badge: undefined });
  const drawn = isDrawnCover(trip) ? now.sources[0] : null;
  const asPlace = !own && now.sources[0] === place.sources[0];
  const best = useMemo(() => [...photos].sort((a, b) => (b.favBy?.length ?? 0) - (a.favBy?.length ?? 0) || b.uploadedAt - a.uploadedAt).slice(0, own ? 4 : 5), [photos, own]);

  async function use(run: () => Promise<CoverUndo | null>) {
    setBusy(true);
    try {
      const undo = await run();
      if (!undo) toast("This photo isn't on this phone yet. Try again with signal.");
      else {
        coverChanged(undo);
        onClose();
      }
    } catch {
      toastError("Couldn't use that picture");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Trip cover</SheetTitle>}>
      <CoverChoices
        before={
          own && (
            <button type="button" aria-pressed="true" onClick={onClose}>
              <Img sources={now.sources.flatMap(tileFiles)} eager />
              <span>The cover now</span>
            </button>
          )
        }
        place={{ sources: place.sources, name: trip.destinations?.[0]?.name, on: asPlace, onPick: () => (asPlace ? onClose() : void use(() => ownPlaceCover(trip))) }}
        photos={best.map((p) => (
          <Choice key={p.id} photo={p} disabled={busy} onPick={() => void use(() => photoCover(trip, p))} />
        ))}
        onFile={(f) => void use(() => pictureCover(trip, f))}
        drawn={drawn}
        onDrawing={(icon) => (drawn === drawingOf(icon) ? onClose() : void use(() => drawnCover(trip, icon)))}
        disabled={busy}
      />
    </Sheet>
  );
}
