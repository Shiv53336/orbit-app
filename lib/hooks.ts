"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { auth } from "./auth";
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
  }
  return p;
}

export function forgetBlobUrl(key: string) {
  const p = urlCache.get(key);
  urlCache.delete(key);
  p?.then((u) => u && URL.revokeObjectURL(u));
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
