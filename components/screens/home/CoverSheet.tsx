"use client";

import { useMemo, useState } from "react";
import { DRAWN_COVERS } from "@/lib/cover-scene";
import { useBlobUrl, useCollection } from "@/lib/hooks";
import { defaultBadge } from "@/lib/migrate";
import { swapCover } from "@/lib/tripCover";
import type { BadgeIcon, Photo, Trip } from "@/lib/types";
import { artFor, Img, isDrawnCover, ownCover, paperBtn, useTripPicture } from "../../paper";
import { SheetTitle } from "../../trip/info/rows";
import { coverChanged, ownPlaceCover, photoCover, pictureCover, type CoverUndo } from "../../trip/photos/cover";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";

const artOf = (icon: BadgeIcon) => artFor({ name: "", days: [], badge: { kind: "icon", icon, color: "indigo" } });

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
  // The drawing of the place is offered already, as the place itself: not a second time below
  const others = DRAWN_COVERS.filter((d) => artOf(d.icon) !== place.sources[0]);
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
      <div className="in-covers hm-covers">
        {own && (
          <button type="button" aria-pressed="true" onClick={onClose}>
            <Img sources={now.sources} eager />
            <span>The cover now</span>
          </button>
        )}
        <button type="button" aria-pressed={asPlace} disabled={busy} onClick={() => (asPlace ? onClose() : void use(() => ownPlaceCover(trip)))}>
          <Img sources={place.sources} eager />
          <span dir="auto">{trip.destinations?.[0]?.name || "The place"}</span>
        </button>
        {best.map((p) => (
          <Choice key={p.id} photo={p} disabled={busy} onPick={() => void use(() => photoCover(trip, p))} />
        ))}
      </div>
      <label className={`${paperBtn("line")} in-full my-3`}>
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void use(() => pictureCover(trip, f));
          }}
        />
        <Icon name="image" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        Choose from your phone
      </label>
      <h3 className="hm-sub">Orbit&apos;s drawings</h3>
      <div className="in-covers hm-covers pb-1">
        {others.map((d) => (
          <button key={d.icon} type="button" aria-pressed={drawn === artOf(d.icon)} disabled={busy} onClick={() => (drawn === artOf(d.icon) ? onClose() : void use(() => drawnCover(trip, d.icon)))}>
            <Img sources={[artOf(d.icon)]} eager />
            <span>{d.label}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
