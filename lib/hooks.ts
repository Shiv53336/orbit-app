"use client";

import { onZonesReady } from "./tripClock";
import { loadZones } from "./zones";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { auth } from "./auth";
import { normalizeCode } from "./ids";
import type { InvitePeek } from "./invites";
import { peekInvite } from "./peek";
import { repo } from "./repo";
import type { PendingFiles } from "./repo/types";
import type { AppUser, CollectionMap, CollectionName, Photo, Trip } from "./types";
import { subscribeWaiting, waitingPhotos } from "./waitingPhotos";
import { subscribeWaitingPlans, waitingPlan, type WaitingNow } from "./waitingPlan";

const noopSubscribe = () => () => {};

/** false during prerender + hydration, true afterwards. Gates everything that reads device storage. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

export function useAuthUser(): AppUser | null {
  const [user, setUser] = useState<AppUser | null>(() => auth().current());
  useEffect(() => auth().onChange(setUser), []);
  return user;
}

/** null while loading, and while there's no answer from the server and nothing on this phone. `attempt`: ask again. */
export function useMyTrips(userId: string, attempt = 0): Trip[] | null {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  useEffect(() => repo().listenMyTrips(userId, setTrips), [userId, attempt]);
  return trips;
}

/** undefined while loading, null when missing. `attempt`: ask again. */
export function useTrip(tripId: string, attempt = 0): Trip | null | undefined {
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  useEffect(() => repo().listenTrip(tripId, setTrip), [tripId, attempt]);
  return trip;
}

/** True once something has been loading for too long, so the screen can say so instead of pulsing for ever. */
export function useStuck(waiting: boolean, attempt = 0, ms = 8000): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    setStuck(false);
    if (!waiting) return;
    const t = setTimeout(() => setStuck(true), ms);
    return () => clearTimeout(t);
  }, [waiting, attempt, ms]);
  return stuck && waiting;
}

export function useCollection<K extends CollectionName>(tripId: string, name: K): CollectionMap[K][] {
  const [items, setItems] = useState<CollectionMap[K][]>([]);
  useEffect(() => repo().listen(tripId, name, setItems), [tripId, name]);
  return items;
}

/** Like useCollection, but null until the first answer: for screens where "none" and "not loaded yet" say different things. */
export function useLoadedCollection<K extends CollectionName>(tripId: string, name: K): CollectionMap[K][] | null {
  const [items, setItems] = useState<CollectionMap[K][] | null>(null);
  useEffect(() => repo().listen(tripId, name, setItems), [tripId, name]);
  return items;
}

/** Re-renders on an interval so "Happening now" stays live. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    // Once the table of time zones is in, draw again: a trip's clock is read where the trip is (lib/tripClock.ts)
    const zones = onZonesReady(() => setNow(new Date()));
    void loadZones();
    const onVisible = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      zones();
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}

// ---------- blob object URLs (photos, vault files) ----------

const urlCache = new Map<string, Promise<string | null>>();

function loadUrl(key: string): Promise<string | null> {
  let p = urlCache.get(key);
  if (!p) {
    p = repo()
      .getBlob(key)
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null);
    urlCache.set(key, p);
    // A file another phone hasn't finished uploading: look again next time instead of caching the miss.
    void p.then((u) => {
      if (!u && urlCache.get(key) === p) urlCache.delete(key);
    });
  }
  return p;
}

export function forgetBlobUrl(key: string) {
  const p = urlCache.get(key);
  urlCache.delete(key);
  p?.then((u) => u && URL.revokeObjectURL(u));
}

/** Files a screen wants and couldn't get. They are asked for again when the signal is back, and now and then while Orbit is in front. */
const missingNow = new Map<string, number>();
const missSubs = new Set<() => void>();
const again = new Set<() => void>();
let knock: ReturnType<typeof setInterval> | null = null;
const askAgain = () => [...again].forEach((f) => f());

function wantAgain(key: string, retry: () => void): () => void {
  if (!again.size) {
    window.addEventListener("online", askAgain);
    knock = setInterval(() => navigator.onLine !== false && document.visibilityState === "visible" && askAgain(), 45_000);
  }
  again.add(retry);
  missingNow.set(key, (missingNow.get(key) ?? 0) + 1);
  missSubs.forEach((f) => f());
  return () => {
    again.delete(retry);
    const n = (missingNow.get(key) ?? 1) - 1;
    if (n) missingNow.set(key, n);
    else missingNow.delete(key);
    missSubs.forEach((f) => f());
    if (again.size) return;
    window.removeEventListener("online", askAgain);
    if (knock) clearInterval(knock);
  };
}

/** How many of the files on this screen aren't on the phone and couldn't be fetched */
export function useMissingFiles(): number {
  return useSyncExternalStore(
    (cb) => {
      missSubs.add(cb);
      return () => void missSubs.delete(cb);
    },
    () => missingNow.size,
    () => 0,
  );
}

/** Like useBlobUrl, and also says when the file couldn't be loaded (so a placeholder can stop pulsing). */
export function useBlobUrlState(key: string | null | undefined): { url: string | null; missing: boolean } {
  const [state, setState] = useState<{ url: string | null; missing: boolean }>({ url: null, missing: false });
  useEffect(() => {
    let alive = true;
    let stop: (() => void) | null = null;
    setState({ url: null, missing: false });
    const load = (k: string) =>
      void loadUrl(k).then((u) => {
        if (!alive) return;
        setState({ url: u, missing: !u });
        if (u) {
          stop?.();
          stop = null;
        } else stop ??= wantAgain(k, () => load(k));
      });
    if (key) load(key);
    return () => {
      alive = false;
      stop?.();
    };
  }, [key]);
  return state;
}

export function useBlobUrl(key: string | null | undefined): string | null {
  return useBlobUrlState(key).url;
}

/** The file only if this phone has it: nothing is fetched. */
export function useBlobUrlHere(key: string | null | undefined): string | null {
  const [have, setHave] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setHave(null);
    if (key)
      void repo()
        .getBlob(key, { here: true })
        .then((b) => alive && b && setHave(key));
    return () => {
      alive = false;
    };
  }, [key]);
  return useBlobUrl(have === key ? have : null);
}

export function useStorageEstimate(deps: unknown[] = []): { usage: number; quota: number } | null {
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => {
    let alive = true;
    navigator.storage
      ?.estimate?.()
      .then((e) => alive && setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return est;
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** navigator.onLine, live. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** Whether a media query holds, live. */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof window !== "undefined" && (window.matchMedia?.(query).matches ?? false));
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const change = () => setOn(m.matches);
    change();
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, [query]);
  return on;
}

export type InviteState =
  | { status: "none"; code: null; trip: null }
  | { status: "loading"; code: string; trip: null }
  | { status: "missing"; code: string; trip: null }
  /** Signed out: only a preview, and none until it arrives */
  | { status: "signin"; code: string; trip: null; peek?: InvitePeek }
  /** No signal, or the server was busy: the code may be fine */
  | { status: "error"; code: string; trip: null }
  | { status: "found"; code: string; trip: Trip };

/** Resolve an invite code to its trip and keep it live (approval status, members). */
export function useInviteTrip(code: string | null, uid: string | null, /** One more to look again, after it couldn't be checked */ attempt = 0): InviteState {
  const [state, setState] = useState<InviteState>(() => (code ? { status: "loading", code, trip: null } : { status: "none", code: null, trip: null }));
  useEffect(() => {
    if (!code) {
      setState({ status: "none", code: null, trip: null });
      return;
    }
    const r = repo();
    if (r.kind === "firebase" && !uid) {
      setState({ status: "signin", code, trip: null });
      let on = true;
      peekInvite(code).then(
        (peek) => on && setState(peek ? { status: "signin", code, trip: null, peek } : { status: "missing", code, trip: null }),
        () => undefined,
      );
      return () => {
        on = false;
      };
    }
    let off: (() => void) | undefined;
    let alive = true;
    setState({ status: "loading", code, trip: null });
    r.findTripByCode(normalizeCode(code))
      .then((t) => {
        if (!alive) return;
        if (!t) {
          setState({ status: "missing", code, trip: null });
          return;
        }
        // With cloud sync a non-member only gets the preview; keep it when the live trip isn't readable.
        setState({ status: "found", code, trip: t });
        off = r.listenTrip(t.id, (live) => {
          if (live) setState({ status: "found", code, trip: live });
          else if (r.kind === "local") setState({ status: "missing", code, trip: null });
        });
      })
      .catch(() => alive && setState({ status: "error", code, trip: null }));
    return () => {
      alive = false;
      off?.();
    };
  }, [code, uid, attempt]);
  return state;
}

/** Approval-only trips this user has asked to join and is waiting on. */
export function useMyJoinRequests(userId: string): Trip[] {
  const [trips, setTrips] = useState<Trip[]>([]);
  useEffect(() => repo().listenMyJoinRequests(userId, setTrips), [userId]);
  return trips;
}

const NONE: Photo[] = [];

/** This person's photos of the trip that are only on this phone so far. */
export function useWaitingPhotos(tripId: string): Photo[] {
  const all = useSyncExternalStore(subscribeWaiting, waitingPhotos, () => NONE);
  return useMemo(() => all.filter((p) => p.tripId === tripId), [all, tripId]);
}

/** The itinerary this person still has to read into the trip, or null. */
export function useWaitingPlan(tripId: string, uid: string): WaitingNow | null {
  return useSyncExternalStore(subscribeWaitingPlans, () => waitingPlan(tripId, uid), () => null);
}

/** The trip's photos added on this phone that are still uploading to the group. */
export function usePendingPhotos(tripId: string): PendingFiles {
  const [pending, setPending] = useState<PendingFiles>({ count: 0, held: 0 });
  useEffect(() => repo().onPendingUploads(setPending, tripId), [tripId]);
  return pending;
}
