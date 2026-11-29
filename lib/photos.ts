"use client";

import { useSyncExternalStore } from "react";
import { dayForTimestamp, minutesOf, sortStops } from "./dates";
import { haversineKm } from "./geo";
import { forgetBlobUrl } from "./hooks";
import { newId } from "./ids";
import { processImage, readExif, type ExifInfo } from "./image";
import { repo } from "./repo";
import type { LatLng, Member, Photo, Trip, UserId } from "./types";

/** GPS within this distance of a stop counts as "taken there". */
const NEAR_KM = 30;

/**
 * Which stop a photo belongs to:
 *  1. GPS: the nearest stop of that day with coordinates (within 30 km)
 *  2. else time: the latest stop that had started when it was taken (or the day's first stop)
 */
export function stopForPhoto(trip: Pick<Trip, "days">, day: number, takenAt: number | null, gps: LatLng | null): string | null {
  const stops = sortStops(trip.days[day - 1]?.stops ?? []);
  if (!stops.length) return null;
  if (gps) {
    let best: { id: string; km: number } | null = null;
    for (const s of stops) {
      if (!s.coords) continue;
      const km = haversineKm(gps, s.coords);
      if (!best || km < best.km) best = { id: s.id, km };
    }
    if (best && best.km <= NEAR_KM) return best.id;
  }
  if (takenAt === null) return stops[0].id;
  const d = new Date(takenAt);
  const min = d.getHours() * 60 + d.getMinutes();
  let pick = stops[0].id;
  for (const s of stops) if (minutesOf(s.time) <= min) pick = s.id;
  return pick;
}

export interface UploadSummary {
  added: number;
  failed: number;
  untagged: number;
  originalBytes: number;
  storedBytes: number;
}

/** One file through the real pipeline: EXIF -> day + stop -> on-device compression -> blob store -> record. */
export async function uploadOne(trip: Trip, uploader: Member, file: File, compress: boolean, exifOverride?: ExifInfo): Promise<Photo> {
  const exif = exifOverride ?? (await readExif(file));
  const processed = await processImage(file, compress);
  const id = newId();
  const blobKey = `photo-${trip.id}-${id}`;
  const thumbKey = `${blobKey}-t`;
  await repo().putBlob(blobKey, processed.main);
  await repo().putBlob(thumbKey, processed.thumb);
  const day = exif.takenAt === null ? null : dayForTimestamp(trip, exif.takenAt);
  const photo: Photo = {
    id,
    tripId: trip.id,
    day,
    stopId: day === null ? null : stopForPhoto(trip, day, exif.takenAt, exif.gps),
    uploaderMemberId: uploader.id,
    takenAt: exif.takenAt,
    gps: exif.gps,
    uploadedAt: Date.now(),
    fileName: file.name || `${id}.jpg`,
    originalBytes: file.size,
    storedBytes: processed.main.size,
    width: processed.width,
    height: processed.height,
    compressed: processed.compressed,
    blobKey,
    thumbKey,
    favBy: [],
  };
  await repo().add(trip.id, "photos", photo);
  return photo;
}

// ---------- upload queue (pause / resume, survives tab switches) ----------

export interface QueueState {
  tripId: string | null;
  total: number;
  done: number;
  failed: number;
  untagged: number;
  originalBytes: number;
  storedBytes: number;
  paused: boolean;
  running: boolean;
  /** set when a batch finishes; cleared by the next batch */
  finished: UploadSummary | null;
}

const IDLE: QueueState = { tripId: null, total: 0, done: 0, failed: 0, untagged: 0, originalBytes: 0, storedBytes: 0, paused: false, running: false, finished: null };

let qs: QueueState = IDLE;
interface Job {
  trip: Trip;
  uploader: Member;
  file: File;
  compress: boolean;
  /** demo photos carry their capture time/GPS here instead of in EXIF */
  exif?: ExifInfo;
}
let pending: Job[] = [];
const qListeners = new Set<() => void>();

function setQ(patch: Partial<QueueState>) {
  qs = { ...qs, ...patch };
  qListeners.forEach((l) => l());
}

async function pump() {
  if (qs.running) return;
  setQ({ running: true });
  while (pending.length && !qs.paused) {
    const job = pending.shift()!;
    try {
      const p = await uploadOne(job.trip, job.uploader, job.file, job.compress, job.exif);
      setQ({
        done: qs.done + 1,
        untagged: qs.untagged + (p.day === null ? 1 : 0),
        originalBytes: qs.originalBytes + p.originalBytes,
        storedBytes: qs.storedBytes + p.storedBytes,
      });
    } catch {
      setQ({ done: qs.done + 1, failed: qs.failed + 1 });
    }
  }
  setQ({ running: false });
  if (!pending.length && qs.total > 0) {
    setQ({
      finished: { added: qs.done - qs.failed, failed: qs.failed, untagged: qs.untagged, originalBytes: qs.originalBytes, storedBytes: qs.storedBytes },
    });
  }
}

/** Files are processed one at a time to keep phone memory flat. */
export function enqueueUploads(trip: Trip, uploader: Member, files: File[], compress: boolean, exif?: (ExifInfo | undefined)[]) {
  if (!files.length) return;
  const fresh = !qs.running && !pending.length;
  pending.push(...files.map((file, i) => ({ trip, uploader, file, compress, exif: exif?.[i] })));
  if (fresh) setQ({ ...IDLE, tripId: trip.id, total: files.length });
  else setQ({ total: qs.total + files.length });
  void pump();
}

export function setQueuePaused(paused: boolean) {
  setQ({ paused });
  if (!paused) void pump();
}

export function dismissQueue() {
  if (!qs.running && !pending.length) setQ(IDLE);
}

export function useUploadQueue(): QueueState {
  return useSyncExternalStore(
    (cb) => {
      qListeners.add(cb);
      return () => {
        qListeners.delete(cb);
      };
    },
    () => qs,
    () => IDLE,
  );
}

// ---------- edits ----------

export async function toggleFavorite(photo: Photo, userId: UserId) {
  const favBy = photo.favBy ?? [];
  const next = favBy.includes(userId) ? favBy.filter((u) => u !== userId) : [...favBy, userId];
  await repo().update(photo.tripId, "photos", photo.id, { favBy: next });
  return next.includes(userId);
}

export async function tagPhotos(tripId: string, ids: string[], day: number | null, stopId: string | null) {
  for (const id of ids) await repo().update(tripId, "photos", id, { day, stopId });
}

export async function deletePhoto(photo: Photo) {
  await repo().remove(photo.tripId, "photos", photo.id);
  await Promise.all([repo().deleteBlob(photo.blobKey), repo().deleteBlob(photo.thumbKey)]);
  forgetBlobUrl(photo.blobKey);
  forgetBlobUrl(photo.thumbKey);
}

export function photoName(p: Photo): string {
  return p.compressed ? p.fileName.replace(/\.\w+$/, "") + ".jpg" : p.fileName;
}
