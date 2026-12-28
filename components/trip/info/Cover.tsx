"use client";

import { useMemo, useState } from "react";
import { useBlobUrl } from "@/lib/hooks";
import type { Photo } from "@/lib/types";
import { Img, paperBtn, useTripPicture } from "../../paper";
import { OrbitEditorSheet } from "../../screens/NewOrbitSheet";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { coverFrom, placeCover, setCover } from "../photos/cover";
import { useTripData } from "../TripContext";
import { OptRow, SheetTitle } from "./rows";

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
 * The trip's cover: the picture of the place, the photos the group loves most, or one from the phone. The drawn covers
 * and the trip's icon and colour are one step further, in the editor a new trip uses.
 */
export function CoverSheet({ onClose }: { onClose: () => void }) {
  const { trip, user, photos } = useTripData();
  const [busy, setBusy] = useState(false);
  const [icon, setIcon] = useState(false);
  const own = trip.badge?.kind === "photo" && !trip.badge.credit;
  const now = useTripPicture(trip);
  const place = useTripPicture({ ...trip, badge: undefined });
  const best = useMemo(() => [...photos].sort((a, b) => (b.favBy?.length ?? 0) - (a.favBy?.length ?? 0) || b.uploadedAt - a.uploadedAt).slice(0, own ? 6 : 7), [photos, own]);

  async function use(run: () => Promise<boolean | void>) {
    setBusy(true);
    try {
      if ((await run()) === false) toast("This photo isn't on this phone yet. Try again with signal.");
      else {
        toast("Cover changed for everyone");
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
          {own && (
            <button type="button" aria-pressed="true" aria-label="The cover now" onClick={onClose}>
              <Img sources={now.sources} eager />
              <span>Now</span>
            </button>
          )}
          <button type="button" aria-pressed={!own} disabled={busy} onClick={() => (own ? void use(() => placeCover(trip)) : onClose())}>
            <Img sources={place.credit ? place.sources.slice(1) : place.sources} eager />
            <span>{place.credit ? place.credit.title : "Orbit's drawing"}</span>
          </button>
          {best.map((p) => (
            <Choice key={p.id} photo={p} disabled={busy} onPick={() => void use(() => coverFrom(trip, p))} />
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
              if (f) void use(() => setCover(trip, f));
            }}
          />
          <Icon name="image" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          Choose from your phone
        </label>
        <div className="in-opts">
          <OptRow icon="sparkles" title="Icon, colour and drawn covers" sub="For the small badge beside the trip's name" chevron onClick={() => setIcon(true)} />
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
