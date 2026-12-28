import { repo } from "./repo";
import { newShareId, sharedView, type SharedTrip, type ShareState } from "./shareLink";
import { readJSON, writeJSON } from "./storage";
import type { Trip, UserId } from "./types";

/**
 * View-only links without a server (NEXT_PUBLIC_REPO_PROVIDER=local): everything is on this one
 * device, so a link opens only in the browser that made it. Which link is on is kept beside the
 * trips; the copy is made from the trip each time the link is opened, so it is never out of date.
 */

const KEY = "orbit.share.v1";
const listeners = new Set<() => void>();

const all = (): Record<string, ShareState> => readJSON<Record<string, ShareState>>(KEY, {});

export function localShare(tripId: string): ShareState | null {
  return all()[tripId] ?? null;
}

export function setLocalShare(tripId: string, uid: UserId, on: boolean): ShareState | null {
  const next = { ...all() };
  if (on) next[tripId] ??= { id: newShareId(), byUid: uid, at: Date.now() };
  else delete next[tripId];
  writeJSON(KEY, next);
  listeners.forEach((l) => l());
  return next[tripId] ?? null;
}

export function listenLocalShare(tripId: string, cb: (s: ShareState | null) => void): () => void {
  const run = () => cb(localShare(tripId));
  // Another tab turned it on or off
  const onStorage = (e: StorageEvent) => e.key === KEY && run();
  listeners.add(run);
  window.addEventListener("storage", onStorage);
  run();
  return () => {
    listeners.delete(run);
    window.removeEventListener("storage", onStorage);
  };
}

/** The plan behind a link id on this device. null: no such link (never made, or turned off). */
export async function localShared(id: string): Promise<SharedTrip | null> {
  const tripId = Object.entries(all()).find(([, s]) => s.id === id)?.[0];
  if (!tripId) return null;
  const trip = await new Promise<Trip | null>((resolve) => {
    let stop: (() => void) | null = null;
    let done = false;
    stop = repo().listenTrip(tripId, (t) => {
      done = true;
      stop?.();
      resolve(t);
    });
    if (done) stop();
  });
  return trip ? sharedView(trip, trip.updatedAt) : null;
}
