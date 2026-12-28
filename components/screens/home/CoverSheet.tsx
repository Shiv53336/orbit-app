"use client";

import { useMemo, useState } from "react";
import { forgetBlobUrl, useBlobUrl, useCollection } from "@/lib/hooks";
import { defaultBadge } from "@/lib/migrate";
import { repo } from "@/lib/repo";
import type { BadgeIcon, Photo, Trip } from "@/lib/types";
import { artFor, Img, isDrawnCover, paperBtn, useTripPicture } from "../../paper";
import { SheetTitle } from "../../trip/info/rows";
import { coverFrom, placeCover, setCover } from "../../trip/photos/cover";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";

/** The icons that have a drawing of their own, one for each drawing (components/paper/Picture.tsx shows it) */
const DRAWINGS: { icon: BadgeIcon; label: string }[] = [
  { icon: "waves", label: "Coast" },
  { icon: "mountain", label: "Mountains" },
  { icon: "temple", label: "Temple" },
  { icon: "plane", label: "City" },
];
const artOf = (icon: BadgeIcon) => artFor({ name: "", days: [], badge: { kind: "icon", icon, color: "indigo" } });

/** One of Orbit's drawings becomes the trip's picture for everyone. The file of an earlier cover goes. */
async function drawnCover(trip: Trip, icon: BadgeIcon) {
  const old = trip.badge?.kind === "photo" ? trip.badge.blobKey : null;
  const base = trip.badge?.kind === "icon" ? trip.badge : defaultBadge(trip.theme);
  await repo().updateTrip(trip.id, { badge: { kind: "icon", icon, color: base.kind === "icon" ? base.color : "indigo" } });
  if (old) {
    await repo().deleteBlob(old);
    forgetBlobUrl(old);
  }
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
 * The trip's cover, from its menu on Home: the picture of the place, the photos the group loves most, one from the
 * phone, or one of Orbit's drawings. Only what changes the picture is offered; a tap shows it at once.
 */
export function CoverSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const photos = useCollection(trip.id, "photos");
  const [busy, setBusy] = useState(false);
  const own = trip.badge?.kind === "photo" && !trip.badge.credit;
  const now = useTripPicture(trip);
  const place = useTripPicture({ ...trip, badge: undefined });
  // An icon picked elsewhere ("Car", "Tent") shares its drawing with one of these
  const drawn = isDrawnCover(trip) ? now.sources[0] : null;
  const best = useMemo(() => [...photos].sort((a, b) => (b.favBy?.length ?? 0) - (a.favBy?.length ?? 0) || b.uploadedAt - a.uploadedAt).slice(0, own ? 4 : 5), [photos, own]);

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
    <Sheet open onClose={onClose} title={<SheetTitle>Trip cover</SheetTitle>}>
      <div className="in-covers hm-covers">
        {own && (
          <button type="button" aria-pressed="true" onClick={onClose}>
            <Img sources={now.sources} eager />
            <span>The cover now</span>
          </button>
        )}
        <button type="button" aria-pressed={!own && !drawn} disabled={busy} onClick={() => (own || drawn ? void use(() => placeCover(trip)) : onClose())}>
          <Img sources={place.credit ? place.sources.slice(1) : place.sources} eager />
          <span>{place.credit ? place.credit.title : "Picked by Orbit"}</span>
        </button>
        {best.map((p) => (
          <Choice key={p.id} photo={p} disabled={busy} onPick={() => void use(() => coverFrom(trip, p))} />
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
            if (f) void use(() => setCover(trip, f));
          }}
        />
        <Icon name="image" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        Choose from your phone
      </label>
      <h3 className="hm-sub">Orbit&apos;s drawings</h3>
      <div className="in-covers hm-covers pb-1">
        {DRAWINGS.map((d) => (
          <button key={d.icon} type="button" aria-pressed={drawn === artOf(d.icon)} disabled={busy} onClick={() => (drawn === artOf(d.icon) ? onClose() : void use(() => drawnCover(trip, d.icon)))}>
            <Img sources={[artOf(d.icon)]} eager />
            <span>{d.label}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
