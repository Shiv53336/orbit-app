"use client";

import { dayForTimestamp } from "./dates";
import { forgetBlobUrl } from "./hooks";
import { newId } from "./ids";
import { processImage, readTakenAt } from "./image";
import { repo } from "./repo";
import type { Member, Photo, Trip } from "./types";

export interface UploadSummary {
  added: number;
  failed: number;
  untagged: number;
  originalBytes: number;
  storedBytes: number;
}

/**
 * The real upload pipeline, per file:
 *   EXIF date -> trip day (null = "Needs Tagging") -> on-device resize/compress
 *   -> blob store (IndexedDB now, Cloud Storage/R2 later) -> photo record.
 * Files are processed one at a time to keep phone memory flat.
 */
export async function uploadPhotos(
  trip: Trip,
  uploader: Member,
  files: File[],
  compress: boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<UploadSummary> {
  const s: UploadSummary = { added: 0, failed: 0, untagged: 0, originalBytes: 0, storedBytes: 0 };
  for (let i = 0; i < files.length; i++) {
    onProgress?.(i, files.length);
    const file = files[i];
    try {
      const takenAt = await readTakenAt(file);
      const processed = await processImage(file, compress);
      const id = newId();
      const blobKey = `photo-${trip.id}-${id}`;
      const thumbKey = `${blobKey}-t`;
      await repo().putBlob(blobKey, processed.main);
      await repo().putBlob(thumbKey, processed.thumb);
      const day = takenAt === null ? null : dayForTimestamp(trip, takenAt);
      const photo: Photo = {
        id,
        tripId: trip.id,
        day,
        uploaderMemberId: uploader.id,
        takenAt,
        uploadedAt: Date.now(),
        fileName: file.name || `${id}.jpg`,
        originalBytes: file.size,
        storedBytes: processed.main.size,
        width: processed.width,
        height: processed.height,
        compressed: processed.compressed,
        blobKey,
        thumbKey,
      };
      await repo().add(trip.id, "photos", photo);
      s.added++;
      if (day === null) s.untagged++;
      s.originalBytes += file.size;
      s.storedBytes += processed.main.size;
    } catch {
      s.failed++;
    }
  }
  onProgress?.(files.length, files.length);
  return s;
}

export async function deletePhoto(photo: Photo) {
  await repo().remove(photo.tripId, "photos", photo.id);
  await Promise.all([repo().deleteBlob(photo.blobKey), repo().deleteBlob(photo.thumbKey)]);
  forgetBlobUrl(photo.blobKey);
  forgetBlobUrl(photo.thumbKey);
}
