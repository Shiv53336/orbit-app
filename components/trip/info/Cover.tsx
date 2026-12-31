"use client";

import { useMemo, useState } from "react";
import { useBlobUrlState, useOnline } from "@/lib/hooks";
import { tileFiles } from "@/lib/silhouette";
import type { Photo } from "@/lib/types";
import { Img, isDrawnCover, ownCover, paperBtn, useTripPicture } from "../../paper";
import { OrbitEditorSheet } from "../../screens/NewOrbitSheet";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { coverChanged, ownPlaceCover, photoCover, pictureCover, type CoverUndo } from "../photos/cover";
import { useTripData } from "../TripContext";
import { OptRow, SheetTitle } from "./rows";

function Choice({ photo, disabled, onPick }: { photo: Photo; disabled: boolean; onPick: () => void }) {
  const { url, missing } = useBlobUrlState(photo.thumbKey);
  const online = useOnline();
  // Not on this phone yet: it says so and can't be picked, until it has arrived
  const wait = url ? "" : missing || !online ? "Not on this phone yet" : "Loading";
  return (
    <button type="button" disabled={disabled || !url} onClick={onPick} aria-label={`Use ${photo.caption || "this photo"} as the cover${wait ? `. ${wait}` : ""}`} className={wait ? "in-cover-wait" : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" draggable={false} /> : <em>{wait}</em>}
    </button>
  );
}

/**
 * The trip's cover: the drawing of the place, the photos the group loves most, or one from the phone. The drawn covers
 * and the trip's icon and colour are one step further, in the editor a new trip uses.
 */
export function CoverSheet({ onClose }: { onClose: () => void }) {
  const { trip, user, photos } = useTripData();
  const [busy, setBusy] = useState(false);
  const [icon, setIcon] = useState(false);
  const own = !!ownCover(trip.badge);
  // A drawing picked with an icon stands in front of the place's own, so going back to the place is a change too
  const drawn = isDrawnCover(trip);
  const now = useTripPicture(trip);
  const place = useTripPicture({ ...trip, badge: undefined });
  const best = useMemo(() => [...photos].sort((a, b) => (b.favBy?.length ?? 0) - (a.favBy?.length ?? 0) || b.uploadedAt - a.uploadedAt).slice(0, own ? 6 : 7), [photos, own]);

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
    <>
      <Sheet open onClose={onClose} title={<SheetTitle>Trip cover</SheetTitle>}>
        <div className="in-covers">
          {(own || drawn) && (
            <button type="button" aria-pressed="true" aria-label="The cover now" onClick={onClose}>
              <Img sources={now.sources.flatMap(tileFiles)} eager />
              <span>Now</span>
            </button>
          )}
          <button type="button" aria-pressed={!own && !drawn} disabled={busy} onClick={() => (own || drawn ? void use(() => ownPlaceCover(trip)) : onClose())}>
            <Img sources={place.sources.flatMap(tileFiles)} eager />
            <span>{trip.destinations?.[0]?.name || "The place"}</span>
          </button>
          {best.map((p) => (
            <Choice key={p.id} photo={p} disabled={busy} onPick={() => void use(() => photoCover(trip, p))} />
          ))}
        </div>
        <label className={`${paperBtn("line")} in-full`}>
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
        <div className="in-opts">
          <OptRow icon="sparkles" title="Icon, colour and drawn covers" sub="The icon picks the drawing. Its colour shows on the invite" chevron onClick={() => setIcon(true)} />
        </div>
      </Sheet>
      {icon && (
        <OrbitEditorSheet
          user={user}
          trip={trip}
          photos={photos.filter((p) => p.day !== null)}
          onClose={() => {
            setIcon(false);
            onClose();
          }}
        />
      )}
    </>
  );
}
