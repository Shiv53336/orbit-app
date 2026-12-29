import { adding, forgetTripAdding } from "./inbox";
import { readJSON, writeJSON } from "./storage";
import type { Photo } from "./types";
import { forgetWaitingPlan } from "./waitingPlan";

/**
 * Photos added on this phone that the group can't see yet: no signal, or the trip has no room for more.
 * Kept apart from the trip's own photos, per person, until the server has taken each one's record.
 * Their files are in the phone's blob store and aren't queued for upload.
 */
const KEY = "orbit.v1.waitingPhotos";
const EMPTY: Photo[] = [];
let cache: Photo[] | null = null;
const subs = new Set<() => void>();

export function waitingPhotos(): Photo[] {
  if (typeof window === "undefined") return EMPTY;
  return (cache ??= readJSON<Photo[]>(KEY, []));
}

function set(next: Photo[]) {
  cache = next;
  writeJSON(KEY, next);
  subs.forEach((f) => f());
}

export function keepWaiting(photo: Photo, why: NonNullable<Photo["waiting"]>) {
  const cur = waitingPhotos().find((p) => p.id === photo.id);
  if (cur?.waiting === why) return;
  const next = { ...photo, waiting: why };
  set(cur ? waitingPhotos().map((p) => (p.id === photo.id ? next : p)) : [...waitingPhotos(), next]);
}

export function doneWaiting(ids: string[]) {
  if (waitingPhotos().some((p) => ids.includes(p.id))) set(waitingPhotos().filter((p) => !ids.includes(p.id)));
}

/** Forgets what waits for a trip that's gone from this phone, its photos and an itinerary to read; returns the files to delete. */
export function forgetTripWaiting(tripId: string): string[] {
  const gone = waitingPhotos().filter((p) => p.tripId === tripId);
  doneWaiting(gone.map((p) => p.id));
  forgetTripAdding(tripId);
  return [...gone.flatMap(filesOf), ...forgetWaitingPlan(tripId)];
}

export function subscribeWaiting(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

/** Every file a photo has. */
export const filesOf = (p: Pick<Photo, "blobKey" | "thumbKey" | "originalKey">): string[] => [p.blobKey, p.thumbKey, ...(p.originalKey ? [p.originalKey] : [])];

/** Photos that would be lost if this phone's copy were cleared: not shared yet, or not even read */
export const hasWaitingPhotos = (): boolean => waitingPhotos().length > 0 || adding().some((a) => !a.lost);
