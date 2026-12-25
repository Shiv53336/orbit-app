"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { auth } from "./auth";
import { normalizeCode } from "./ids";
import { repo } from "./repo";
import type { AppUser, CollectionMap, CollectionName, Trip } from "./types";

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

/** null while loading */
export function useMyTrips(userId: string): Trip[] | null {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  useEffect(() => repo().listenMyTrips(userId, setTrips), [userId]);
  return trips;
}

/** undefined while loading, null when missing */
export function useTrip(tripId: string): Trip | null | undefined {
  const [trip, setTrip] = useState<Trip | null | undefined>(undefined);
  useEffect(() => repo().listenTrip(tripId, setTrip), [tripId]);
  return trip;
}

export function useCollection<K extends CollectionName>(tripId: string, name: K): CollectionMap[K][] {
  const [items, setItems] = useState<CollectionMap[K][]>([]);
  useEffect(() => repo().listen(tripId, name, setItems), [tripId, name]);
  return items;
}

/** Re-renders on an interval so "Happening now" stays live. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    const onVisible = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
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

/** Like useBlobUrl, and also says when the file couldn't be loaded (so a placeholder can stop pulsing). */
export function useBlobUrlState(key: string | null | undefined): { url: string | null; missing: boolean } {
  const [state, setState] = useState<{ url: string | null; missing: boolean }>({ url: null, missing: false });
  useEffect(() => {
    let alive = true;
    setState({ url: null, missing: false });
    if (key) loadUrl(key).then((u) => alive && setState({ url: u, missing: !u }));
    return () => {
      alive = false;
    };
  }, [key]);
  return state;
}

export function useBlobUrl(key: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (key) loadUrl(key).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [key]);
  return url;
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

export type InviteState =
  | { status: "none"; code: null; trip: null }
  | { status: "loading"; code: string; trip: null }
  | { status: "missing"; code: string; trip: null }
  /** Signed out: the server only opens a code for someone signed in */
  | { status: "signin"; code: string; trip: null }
  /** No signal, or the server was busy: the code may be fine */
  | { status: "error"; code: string; trip: null }
  | { status: "found"; code: string; trip: Trip };

/** Resolve an invite code to its trip and keep it live (approval status, members). */
export function useInviteTrip(code: string | null, uid: string | null): InviteState {
  const [state, setState] = useState<InviteState>(() => (code ? { status: "loading", code, trip: null } : { status: "none", code: null, trip: null }));
  useEffect(() => {
    if (!code) {
      setState({ status: "none", code: null, trip: null });
      return;
    }
    const r = repo();
    if (r.kind === "firebase" && !uid) {
      setState({ status: "signin", code, trip: null });
      return;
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
  }, [code, uid]);
  return state;
}

/** Approval-only trips this user has asked to join and is waiting on. */
export function useMyJoinRequests(userId: string): Trip[] {
  const [trips, setTrips] = useState<Trip[]>([]);
  useEffect(() => repo().listenMyJoinRequests(userId, setTrips), [userId]);
  return trips;
}

/** Photos and files saved on this phone that are still uploading to the group. */
export function usePendingUploads(): number {
  const [pending, setPending] = useState(0);
  useEffect(() => repo().onPendingUploads(setPending), []);
  return pending;
}
