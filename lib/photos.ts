"use client";

import { track } from "./analytics";
import { useMemo, useSyncExternalStore } from "react";
import { dayForTimestamp } from "./dates";
import { auth } from "./auth";
import { forgetBlobUrl } from "./hooks";
import { currentTrip, removeWithUndo, UNDO_MS } from "./ops";
import { photoStop } from "./plans";
import { newId } from "./ids";
import { processImage, readExif } from "./image";
import { adding, doneAdding, keepAdding, subscribeAdding, takeOver, tripsLeft, type Adding } from "./inbox";
import { stopForPhoto, wallText } from "./photoDay";
import { repo } from "./repo";
import type { Member, Photo, Trip, UserId } from "./types";
import { doneWaiting, filesOf, keepWaiting, waitingPhotos } from "./waitingPhotos";

export { stopForPhoto };

export interface UploadSummary {
  /** The photos that were added, in the order they were */
  ids: string[];
  /** The names of the files that couldn't be read */
  failed: string[];
  untagged: number;
  /** Added, but only on this phone: the trip has no room for more */
  noRoom: number;
}

/** Bigger originals aren't shared (firebase/storage.rules has the same limit); the browsing copy still is. */
export const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024;

/** One file: EXIF -> day + stop -> browsing copy + original on this phone -> its record, once the server takes it -> files. */
export async function uploadOne(trip: Trip, uploader: Member, file: File, id: string = newId()): Promise<Photo> {
  const exif = await readExif(file);
  const processed = await processImage(file);
  const blobKey = `photo-${trip.id}-${id}`;
  const thumbKey = `${blobKey}-t`;
  const originalTooBig = processed.compressed && file.size >= MAX_ORIGINAL_BYTES;
  const originalKey = processed.compressed && !originalTooBig ? `${blobKey}-o` : undefined;
  await repo().putBlob(blobKey, processed.main, { phoneOnly: true });
  await repo().putBlob(thumbKey, processed.thumb, { phoneOnly: true });
  if (originalKey) await repo().putBlob(originalKey, file, { phoneOnly: true });
  // The camera wrote the time on the wall there; read as this phone's own, the numbers stay the same
  const wall = exif.takenAt === null ? null : new Date(exif.takenAt);
  const day = wall && dayForTimestamp(trip, wall);
  const photo: Photo = {
    id,
    tripId: trip.id,
    day,
    stopId: day === null ? null : stopForPhoto(trip, day, wall, exif.gps),
    uploaderMemberId: uploader.id,
    ...(uploader.userId ? { uploaderUid: uploader.userId } : {}),
    takenAt: exif.takenAt,
    ...(wall ? { takenLocal: wallText(wall) } : {}),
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
  doneAdding([id]);
  await shareWaiting(trip.id, [photo.id]);
  return photo;
}

// ---------- sharing what waits on this phone ----------

/** Each open trip as last seen, with how many photos it shares: stops at the limit before the server has to. */
const seen = new Map<string, { trip: Trip; shared: number }>();
/** Places of photos deleted a moment ago. They stay taken while Undo is on offer, or a waiting photo gets the place and Undo fails. */
const undoable = new Map<string, number>();
const stopNow = (at: { trip: Trip; shared: number }) => photoStop(at.trip, at.shared + (undoable.get(at.trip.id) ?? 0));

/** The trip as it is now. Photos waiting on this phone go up when there's room for them. */
export function noteTrip(trip: Trip, shared: number) {
  seen.set(trip.id, { trip, shared });
  if (!waitingPhotos().some((p) => p.tripId === trip.id)) return;
  const stop = stopNow({ trip, shared });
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
      const stop = at && stopNow(at);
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

// ---------- upload queue (pause / resume, survives tab switches and a restart) ----------

export interface QueueState {
  total: number;
  done: number;
  /** Names of the files that couldn't be read */
  failed: string[];
  untagged: number;
  noRoom: number;
  ids: string[];
  paused: boolean;
  /** Left over from when Orbit was closed in the middle */
  resumed: boolean;
  /** set when a batch finishes; cleared by the next batch */
  finished: UploadSummary | null;
}

const IDLE: QueueState = { total: 0, done: 0, failed: [], untagged: 0, noRoom: 0, ids: [], paused: false, resumed: false, finished: null };

/** One queue for each trip, so a pause in one doesn't hold back another. The files are still read one at a time. */
const queues = new Map<string, QueueState>();
interface Job {
  id: string;
  trip: Trip;
  uploader: Member;
  file: File;
}
let pending: Job[] = [];
let pumping = false;
const qListeners = new Set<() => void>();

const queueOf = (tripId: string): QueueState => queues.get(tripId) ?? IDLE;
function setQ(tripId: string, patch: Partial<QueueState>) {
  queues.set(tripId, { ...queueOf(tripId), ...patch });
  qListeners.forEach((l) => l());
}

/** Photos shared since the trip's last notification went out */
const batches = new Map<string, { last: string; count: number }>();

/** Files are processed one at a time to keep phone memory flat. */
async function pump() {
  if (pumping) return;
  pumping = true;
  for (;;) {
    const i = pending.findIndex((j) => !queueOf(j.trip.id).paused);
    if (i < 0) break;
    const [job] = pending.splice(i, 1);
    const tripId = job.trip.id;
    try {
      // The trip as it is now: its dates may have moved since the photos were picked
      const p = await uploadOne(seen.get(tripId)?.trip ?? job.trip, job.uploader, job.file, job.id);
      const waits = waitingPhotos().find((w) => w.id === p.id);
      // Shared with the group now (not waiting for signal or room): it counts for the batch's one notification
      if (!waits) batches.set(tripId, { last: p.id, count: (batches.get(tripId)?.count ?? 0) + 1 });
      const q = queueOf(tripId);
      setQ(tripId, { done: q.done + 1, ids: [...q.ids, p.id], untagged: q.untagged + (p.day === null ? 1 : 0), noRoom: q.noRoom + (waits && waits.waiting !== "signal" ? 1 : 0) });
    } catch {
      doneAdding([job.id]);
      const q = queueOf(tripId);
      setQ(tripId, { done: q.done + 1, failed: [...q.failed, job.file.name || "a photo"] });
    }
    if (!pending.some((j) => j.trip.id === tripId)) finish(tripId);
  }
  pumping = false;
}

function finish(tripId: string) {
  const told = batches.get(tripId);
  batches.delete(tripId);
  // The others hear once per batch, not once per photo. Loaded here: lib/push pulls in the router.
  if (told) void import("./push").then((m) => m.notifyTrip(tripId, "photos", { id: told.last, count: told.count })).catch(() => undefined);
  const q = queueOf(tripId);
  if (q.total) setQ(tripId, { paused: false, finished: { ids: q.ids, failed: q.failed, untagged: q.untagged, noRoom: q.noRoom } });
}

/** The same file: its name and its size */
const sameFile = (name: string, bytes: number) => `${name}|${bytes}`;

/**
 * Photos picked for a trip. One that is in the album already (`photos`), waits on this phone or was picked a moment ago
 * is left out: it would stand there twice and count twice. Returns how many were.
 */
export function enqueueUploads(trip: Trip, uploader: Member, files: File[], photos: Pick<Photo, "fileName" | "originalBytes">[] = []): { skipped: number } {
  const have = new Set([
    ...[...photos, ...waitingPhotos().filter((p) => p.tripId === trip.id)].map((p) => sameFile(p.fileName, p.originalBytes)),
    ...adding().filter((a) => a.tripId === trip.id && !a.lost).map((a) => sameFile(a.name, a.size)),
  ]);
  const by = auth().current()?.id;
  const jobs: Job[] = [];
  for (const file of files) {
    const key = sameFile(file.name, file.size);
    if (file.name && have.has(key)) continue;
    have.add(key);
    jobs.push({ id: newId(), trip, uploader, file });
  }
  // Asked for again after Orbit had closed on it: it isn't missing any more
  const names = new Set(jobs.map((j) => sameFile(j.file.name, j.file.size)));
  doneAdding(adding().filter((a) => a.lost && a.tripId === trip.id && names.has(sameFile(a.name, a.size))).map((a) => a.id));
  keepAdding(jobs.map((j) => ({ item: { id: j.id, tripId: trip.id, memberId: uploader.id, by, name: j.file.name, size: j.file.size, type: j.file.type, modified: j.file.lastModified }, file: j.file })));
  start(jobs, false);
  return { skipped: files.length - jobs.length };
}

function start(jobs: Job[], resumed: boolean) {
  if (!jobs.length) return;
  const tripId = jobs[0].trip.id;
  const q = queueOf(tripId);
  if (q.finished || !q.total) setQ(tripId, { ...IDLE, resumed, total: jobs.length });
  else setQ(tripId, { total: q.total + jobs.length });
  pending.push(...jobs);
  void pump();
}

/** Goes on with photos that were being added to this trip when Orbit was closed. */
export async function resumeAdding(trip: Trip): Promise<void> {
  const uid = auth().current()?.id;
  const uploader = trip.members.find((m) => m.userId === uid);
  if (!uid || !uploader) return;
  const left = await takeOver(trip.id, uid);
  const there = new Set(waitingPhotos().map((p) => p.id));
  doneAdding(left.filter((x) => there.has(x.item.id)).map((x) => x.item.id));
  start(
    left.filter((x) => !there.has(x.item.id)).map(({ item, file }) => ({ id: item.id, trip, uploader, file })),
    true,
  );
}

/** The same for every trip, when Orbit starts. Returns the trips with photos that have to be picked again. */
export async function resumeAll(): Promise<{ trip: Trip; lost: number }[]> {
  const uid = auth().current()?.id;
  if (!uid) return [];
  const out: { trip: Trip; lost: number }[] = [];
  for (const tripId of tripsLeft(uid)) {
    const trip = await currentTrip(tripId);
    if (!trip) continue; // not here yet: opening the trip goes on with them
    const before = lostOf(tripId).length;
    await resumeAdding(trip);
    const lost = lostOf(tripId).length - before;
    if (lost > 0) out.push({ trip, lost });
  }
  return out;
}

const lostOf = (tripId: string): Adding[] => {
  const uid = auth().current()?.id;
  return adding().filter((a) => a.lost && a.tripId === tripId && (!a.by || a.by === uid));
};

/** Photos Orbit never got to copy before it was closed: they have to be picked again. */
export function useLostPhotos(tripId: string): Adding[] {
  const all = useSyncExternalStore(subscribeAdding, adding, () => NO_ADDING);
  return useMemo(() => (all.length ? lostOf(tripId) : NO_ADDING), [all, tripId]);
}
const NO_ADDING: Adding[] = [];

export function setQueuePaused(tripId: string, paused: boolean) {
  setQ(tripId, { paused });
  if (!paused) void pump();
}

export function dismissQueue(tripId: string) {
  if (queueOf(tripId).finished) {
    queues.delete(tripId);
    qListeners.forEach((l) => l());
  }
}

export function useUploadQueue(tripId: string): QueueState {
  return useSyncExternalStore(
    (cb) => {
      qListeners.add(cb);
      return () => {
        qListeners.delete(cb);
      };
    },
    () => queueOf(tripId),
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

/** Runs `each` over the list, a few at a time, and says how far it is */
async function several<T>(list: T[], each: (x: T) => Promise<unknown>, onStep?: (done: number) => void) {
  let at = 0;
  let done = 0;
  const next = async (): Promise<void> => {
    while (at < list.length) {
      await each(list[at++]);
      onStep?.(++done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, next));
}

/** Puts photos on a day and a stop. Returns the undo: each one back where it was. */
export async function tagPhotos(photos: Photo[], day: number | null, stopId: string | null, onStep?: (done: number) => void): Promise<() => Promise<void>> {
  await several(photos, (p) => repo().update(p.tripId, "photos", p.id, { day, stopId }), onStep);
  return () => several(photos, (p) => repo().update(p.tripId, "photos", p.id, { day: p.day, stopId: p.stopId ?? null }));
}

/**
 * Removes photos now; their files go once the Undo window has passed. Returns `undo`, which says how many could not be
 * put back in the shared album because it is full: those are kept on this phone, on the waiting list.
 */
export async function deletePhotos(photos: Photo[], onStep?: (done: number) => void): Promise<() => Promise<{ full: number }>> {
  const undos: (() => Promise<void>)[] = [];
  let full = 0;
  await several(
    photos,
    async (p) => {
      undoable.set(p.tripId, (undoable.get(p.tripId) ?? 0) + 1);
      const restore = async () => {
        const answer = await repo().sharePhoto(p);
        if (answer === "later") return repo().add(p.tripId, "photos", p);
        if (answer === "ok") return;
        full++;
        keepWaiting({ ...p, by: auth().current()?.id }, "photos");
      };
      undos.push(await removeWithUndo(p.tripId, "photos", p, { blobs: filesOf(p), restore }));
    },
    onStep,
  );
  setTimeout(() => {
    for (const p of photos) undoable.set(p.tripId, Math.max(0, (undoable.get(p.tripId) ?? 0) - 1));
    for (const id of new Set(photos.map((p) => p.tripId))) {
      const at = seen.get(id);
      if (at) noteTrip(at.trip, at.shared); // the place is free now
    }
  }, UNDO_MS + 1500);
  return async () => {
    await several(undos, (u) => u());
    return { full };
  };
}

/** The file's name when it's saved: the original's own, or .jpg for the browsing copy. */
export function photoName(p: Photo, original = false): string {
  return p.compressed && !original ? p.fileName.replace(/\.\w+$/, "") + ".jpg" : p.fileName;
}
