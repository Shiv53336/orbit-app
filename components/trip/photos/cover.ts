"use client";

import { forgetBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { squareCover } from "@/lib/image";
import { defaultBadge } from "@/lib/migrate";
import { repo } from "@/lib/repo";
import type { Photo, Trip, TripBadge } from "@/lib/types";

/** Swaps the trip's cover for everyone and lets go of the file of the one before (as screens/NewOrbitSheet.tsx does). */
async function swap(trip: Trip, badge: TripBadge) {
  const old = trip.badge?.kind === "photo" ? trip.badge.blobKey : null;
  await repo().updateTrip(trip.id, { badge });
  if (old) {
    await repo().deleteBlob(old);
    forgetBlobUrl(old);
  }
}

/** A picture becomes the trip's cover. Throws when it can't be read. */
export async function setCover(trip: Trip, picture: Blob): Promise<void> {
  const blob = await squareCover(picture);
  const blobKey = `badge-${newId()}`;
  await repo().putBlob(blobKey, blob);
  await swap(trip, { kind: "photo", blobKey, bytes: blob.size });
}

/** One of the trip's photos becomes its cover. False when its file isn't here and can't be fetched. */
export async function coverFrom(trip: Trip, photo: Photo): Promise<boolean> {
  const file = (await repo().getBlob(photo.blobKey)) ?? (await repo().getBlob(photo.thumbKey));
  if (!file) return false;
  await setCover(trip, file);
  return true;
}

/** Back to the picture of the place (or Orbit's drawing), which any trip without a cover of its own has. */
export const placeCover = (trip: Trip): Promise<void> => swap(trip, defaultBadge(trip.theme));
