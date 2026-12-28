"use client";

import { track } from "./analytics";
import { useSyncExternalStore } from "react";
import { dayForTimestamp, minutesOf, sortStops } from "./dates";
import { haversineKm } from "./geo";
import { auth } from "./auth";
import { forgetBlobUrl } from "./hooks";
import { removeWithUndo } from "./ops";
import { photoStop } from "./plans";
import { newId } from "./ids";
import { processImage, readExif } from "./image";
import { repo } from "./repo";
import type { LatLng, Member, Photo, Trip, UserId } from "./types";
import { doneWaiting, filesOf, keepWaiting, waitingPhotos } from "./waitingPhotos";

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
  /** Added, but only on this phone: the trip has no room for more */
  noRoom: number;
}

/** Bigger originals aren't shared (firebase/storage.rules has the same limit); the browsing copy still is. */
export const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024;

/** One file: EXIF -> day + stop -> browsing copy + original on this phone -> its record, once the server takes it -> files. */
export async function uploadOne(trip: Trip, uploader: Member, file: File): Promise<Photo> {
  const exif = await readExif(file);
  const processed = await processImage(file);
  const id = newId();
  const blobKey = `photo-${trip.id}-${id}`;
  const thumbKey = `${blobKey}-t`;
  const originalTooBig = processed.compressed && file.size >= MAX_ORIGINAL_BYTES;
  const originalKey = processed.compressed && !originalTooBig ? `${blobKey}-o` : undefined;
  await repo().putBlob(blobKey, processed.main, { phoneOnly: true });
  await repo().putBlob(thumbKey, processed.thumb, { phoneOnly: true });
  if (originalKey) await repo().putBlob(originalKey, file, { phoneOnly: true });
  const day = exif.takenAt === null ? null : dayForTimestamp(trip, exif.takenAt);
  const photo: Photo = {
    id,
    tripId: trip.id,
    day,
    stopId: day === null ? null : stopForPhoto(trip, day, exif.takenAt, exif.gps),
    uploaderMemberId: uploader.id,
    ...(uploader.userId ? { uploaderUid: uploader.userId } : {}),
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
    ...(originalKey ? { originalKey } : {}),
    ...(originalTooBig ? { originalTooBig } : {}),
    favBy: [],
    v: 2,
  };
  // On the list first: closing the app now loses nothing
  keepWaiting({ ...photo, by: auth().current()?.id }, "signal");
  await shareWaiting(trip.id, [photo.id]);
  return photo;
}

// ---------- sharing what waits on this phone ----------

/** Each open trip as last seen, with how many photos it shares: stops at the limit before the server has to. */
const seen = new Map<string, { trip: Trip; shared: number }>();

/** The trip as it is now. Photos waiting on this phone go up when there's room for them. */
export function noteTrip(trip: Trip, shared: number) {
  seen.set(trip.id, { trip, shared });
  if (!waitingPhotos().some((p) => p.tripId === trip.id)) return;
  const stop = photoStop(trip, shared);
  // Once, when the group reaches its limit, not on every redraw
  if (stop && waitingPhotos().some((p) => p.tripId === trip.id && p.waiting === "signal")) track("photo_limit_reached", { reason: stop });
  if (!stop) void shareWaiting(trip.id);
  else for (const p of waitingPhotos()) if (p.tripId === trip.id) keepWaiting(p, stop);
}

let sharing: Promise<void> = Promise.resolve();

/** Shares this phone's waiting photos, one at a time. Those with no room stay on the list. */
export function shareWaiting(tripId?: string, ids?: string[]): Promise<void> {
  sharing = sharing.then(async () => {
    const uid = auth().current()?.id;
    let added = 0;
    for (const p of [...waitingPhotos()]) {
      if ((tripId && p.tripId !== tripId) || (ids && !ids.includes(p.id)) || (p.by && p.by !== uid)) continue;
      const at = seen.get(p.tripId);
      const stop = at && photoStop(at.trip, at.shared);
      if (stop) {
        if (p.waiting === "signal") track("photo_limit_reached", { reason: stop });
        keepWaiting(p, stop);
        continue;
      }
      const { waiting: _w, by: _b, ...photo } = p;
      const answer = await repo().sharePhoto(photo);
      if (answer === "later") {
        retrySoon();
        break;
      }
      if (answer === "full") {
        if (p.waiting === "signal") track("photo_limit_reached", { reason: "photos" });
        keepWaiting(p, "photos");
        continue;
      }
      if (at) at.shared++;
      repo().sendBlob(p.thumbKey);
      repo().sendBlob(p.blobKey);
      if (p.originalKey) repo().sendBlob(p.originalKey, { big: true });
      doneWaiting([p.id]);
      added++;
    }
    if (added) track("photos_added", { count: added });
  }).catch(() => undefined);
  return sharing;
}

let retry: ReturnType<typeof setTimeout> | null = null;
function retrySoon() {
  retry ??= setTimeout(() => {
    retry = null;
    void shareWaiting();
  }, 60_000);
}
if (typeof window !== "undefined") window.addEventListener("online", () => void shareWaiting());

/** Takes a photo that was never shared off this phone's list. The gallery keeps its own. */
export async function dropWaiting(photos: Photo[]) {
  doneWaiting(photos.map((p) => p.id));
  for (const key of photos.flatMap(filesOf)) {
    await repo().deleteBlob(key);
    forgetBlobUrl(key);
  }
}

// ---------- upload queue (pause / resume, survives tab switches) ----------

export interface QueueState {
  tripId: string | null;
  total: number;
  done: number;
  failed: number;
  untagged: number;
  noRoom: number;
  paused: boolean;
  running: boolean;
  /** set when a batch finishes; cleared by the next batch */
  finished: UploadSummary | null;
}

const IDLE: QueueState = { tripId: null, total: 0, done: 0, failed: 0, untagged: 0, noRoom: 0, paused: false, running: false, finished: null };

let qs: QueueState = IDLE;
interface Job {
  trip: Trip;
  uploader: Member;
  file: File;
}
let pending: Job[] = [];
const qListeners = new Set<() => void>();

function setQ(patch: Partial<QueueState>) {
  qs = { ...qs, ...patch };
  qListeners.forEach((l) => l());
}

/** Photos shared since the last notification went out */
let batch: { tripId: string; last: string; count: number } | null = null;

async function pump() {
  if (qs.running) return;
  setQ({ running: true });
  while (pending.length && !qs.paused) {
    const job = pending.shift()!;
    try {
      const p = await uploadOne(job.trip, job.uploader, job.file);
      // Shared with the group now (not waiting for signal or room): it counts for the batch's one notification
      if (!waitingPhotos().some((w) => w.id === p.id)) batch = { tripId: p.tripId, last: p.id, count: (batch?.tripId === p.tripId ? batch.count : 0) + 1 };
      setQ({
        done: qs.done + 1,
        untagged: qs.untagged + (p.day === null ? 1 : 0),
        noRoom: qs.noRoom + (waitingPhotos().some((w) => w.id === p.id && w.waiting !== "signal") ? 1 : 0),
      });
    } catch {
      setQ({ done: qs.done + 1, failed: qs.failed + 1 });
    }
  }
  setQ({ running: false });
  if (!pending.length && batch) {
    // The others hear once per batch, not once per photo. Loaded here: lib/push pulls in the router.
    const told = batch;
    batch = null;
    void import("./push").then((m) => m.notifyTrip(told.tripId, "photos", { id: told.last, count: told.count })).catch(() => undefined);
  }
  if (!pending.length && qs.total > 0) {
    setQ({
      finished: { added: qs.done - qs.failed, failed: qs.failed, untagged: qs.untagged, noRoom: qs.noRoom },
    });
  }
}

/** Files are processed one at a time to keep phone memory flat. */
export function enqueueUploads(trip: Trip, uploader: Member, files: File[]) {
  if (!files.length) return;
  const fresh = !qs.running && !pending.length;
  pending.push(...files.map((file) => ({ trip, uploader, file })));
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
  // Only this person's own like is sent, never the list as this phone last saw it (repo setLike)
  const on = !(photo.favBy ?? []).includes(userId);
  await repo().setLike(photo.tripId, photo.id, userId, on);
  return on;
}

export async function tagPhotos(tripId: string, ids: string[], day: number | null, stopId: string | null) {
  for (const id of ids) await repo().update(tripId, "photos", id, { day, stopId });
}

/** Removes a photo now; its files go once the Undo window has passed. Returns `undo`. */
export function deletePhoto(photo: Photo) {
  return removeWithUndo(photo.tripId, "photos", photo, { blobs: filesOf(photo) });
}

/** The file's name when it's saved: the original's own, or .jpg for the browsing copy. */
export function photoName(p: Photo, original = false): string {
  return p.compressed && !original ? p.fileName.replace(/\.\w+$/, "") + ".jpg" : p.fileName;
}
