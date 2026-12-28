"use client";

import { newId } from "@/lib/ids";
import { squareCover } from "@/lib/image";
import { defaultBadge } from "@/lib/migrate";
import { repo } from "@/lib/repo";
import { swapCover } from "@/lib/tripCover";
import type { Photo, Trip } from "@/lib/types";
import { toast, toastError } from "../../ui/Toast";

/** A cover was changed: what puts the earlier one back (lib/tripCover.ts) */
export type CoverUndo = Awaited<ReturnType<typeof swapCover>>;

/** A picture becomes the trip's cover. Throws when it can't be read. */
export async function pictureCover(trip: Trip, picture: Blob): Promise<CoverUndo> {
  const blob = await squareCover(picture);
  const blobKey = `badge-${newId()}`;
  await repo().putBlob(blobKey, blob);
  return swapCover(trip, { badge: { kind: "photo", blobKey, bytes: blob.size } });
}

/** One of the trip's photos becomes its cover. Null when its file isn't here and can't be fetched. */
export async function photoCover(trip: Trip, photo: Photo): Promise<CoverUndo | null> {
  const file = (await repo().getBlob(photo.blobKey)) ?? (await repo().getBlob(photo.thumbKey));
  return file ? pictureCover(trip, file) : null;
}

/** Back to the picture of the place (or Orbit's drawing), which any trip without a cover of its own has. */
export const ownPlaceCover = (trip: Trip): Promise<CoverUndo> => swapCover(trip, { badge: defaultBadge(trip.theme) });

/** Says it, wherever the cover was changed, with the way back. */
export function coverChanged(undo: CoverUndo) {
  toast("Cover changed for everyone", {
    label: "Undo",
    run: () =>
      void undo()
        .then((r) => {
          if (r === "changed") toast("Someone has changed the cover since, so it stays");
        })
        .catch(() => toastError("Couldn't put the earlier cover back")),
  });
}

/* For Home's own cover sheet (screens/home/CoverSheet.tsx), which says by itself how it went and has no Undo of its own yet. */
export const setCover = async (trip: Trip, picture: Blob): Promise<void> => void (await pictureCover(trip, picture));
export const coverFrom = async (trip: Trip, photo: Photo): Promise<boolean> => !!(await photoCover(trip, photo));
export const placeCover = async (trip: Trip): Promise<void> => void (await ownPlaceCover(trip));
