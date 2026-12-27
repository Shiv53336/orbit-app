"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { toISODate } from "../dates";
import { isNative } from "../native";
import { freeData, onConnectionChange } from "../net";
import { repo } from "../repo";
import { PACK_SERVER } from "./config";
import type { PackState } from "./machine";
import { TripPack, type PackDeps, type PackInput } from "./pack";
import { forgetPack, loadPack, loadPacks, pastPacks, savePack, type PackRecord } from "./records";
import { packFiles } from "./store";

/** Fired on this window whenever a pack's record changes, so the map and the lists can look again. */
export const PACK_CHANGED = "orbit:pack-changed";
const tell = () => typeof window !== "undefined" && window.dispatchEvent(new Event(PACK_CHANGED));

const wait = (ms: number) => new Promise<undefined>((ok) => setTimeout(() => ok(undefined), ms));

/** On the web the map's drawing code is cached by the service worker the first time it is fetched: fetch it now. */
async function warmMapCode(): Promise<boolean> {
  // The browser may clear a site's storage when the phone runs low unless it is asked not to. No prompt in Chrome; harmless when refused.
  void navigator.storage?.persist?.().catch(() => false);
  if (isNative()) return true; // the files are inside the app
  try {
    const got = await Promise.all(["vendor/maplibre-gl.js", "vendor/maplibre-gl-worker.js"].map((f) => fetch(new URL(f, document.baseURI).href)));
    return got.every((r) => r.ok);
  } catch {
    return false;
  }
}

function realDeps(): PackDeps {
  const online = () => typeof navigator === "undefined" || navigator.onLine !== false;
  return {
    store: packFiles(),
    // The vault's reader answers from the phone at once. With no signal a file that is not here would
    // otherwise be waited for through every retry of the cloud library: give up on it quickly instead.
    getBlob: (key) => Promise.race([repo().getBlob(key), wait(online() ? 120_000 : 2500)]),
    fetch: (url, init) => fetch(url, init),
    server: PACK_SERVER,
    online,
    freeData: () => freeData(),
    now: () => Date.now(),
    room: async () => {
      try {
        const e = await navigator.storage?.estimate?.();
        return e?.quota != null && e.usage != null ? e.quota - e.usage : null;
      } catch {
        return null;
      }
    },
    warmMapCode,
    load: loadPack,
    save: (r) => (savePack(r), void tell()),
    forget: (id) => (forgetPack(id), void tell()),
  };
}

const packs = new Map<string, TripPack>();
let wired = false;

/** The one pack object for a trip on this phone. */
export function tripPack(tripId: string): TripPack {
  let p = packs.get(tripId);
  if (!p) {
    p = new TripPack(tripId, realDeps());
    packs.set(tripId, p);
  }
  if (!wired && typeof window !== "undefined") {
    wired = true;
    // Back online, or onto Wi-Fi: whatever was waiting for that carries on. Gone offline: a running download stops and waits.
    const go = () => packs.forEach((x) => x.connectionChanged());
    window.addEventListener("online", go);
    window.addEventListener("offline", go); // mid-download: stop cleanly and wait
    onConnectionChange(go);
  }
  return p;
}

/** A pack for a trip that is not open (the "finished trips" list): removes its files and record. */
export async function removePack(tripId: string): Promise<void> {
  await tripPack(tripId).remove();
  packs.delete(tripId);
}

/** The pack of the trip on screen: its state, and the object to act on. */
export function useTripPack(input: PackInput): { state: PackState; pack: TripPack } {
  const pack = useMemo(() => tripPack(input.trip.id), [input.trip.id]);
  const state = useSyncExternalStore(
    (cb) => pack.subscribe(cb),
    () => pack.state,
    () => pack.state,
  );
  // Tell the pack when the things it is made from change: the plan, the contacts, the list of files, the places
  const docsKey = input.docs.map((d) => `${d.id}:${d.file?.blobKey ?? ""}`).join("|");
  useEffect(() => {
    void pack.setInput(input);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack, input.trip, docsKey, input.marked]);
  return { state, pack };
}

/** Packs of finished trips that still take up room, other than `exceptTripId`. */
export function usePastPacks(exceptTripId?: string): PackRecord[] {
  const [list, setList] = useState<PackRecord[]>([]);
  useEffect(() => {
    const read = () => setList(pastPacks(loadPacks(), toISODate(new Date())).filter((r) => r.tripId !== exceptTripId));
    read();
    window.addEventListener(PACK_CHANGED, read);
    return () => window.removeEventListener(PACK_CHANGED, read);
  }, [exceptTripId]);
  return list;
}

/** False when the browser may clear this site's storage under pressure (not the Android app). Null while unknown. */
export function useKeptSafe(): boolean | null {
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => {
    if (isNative()) return setKept(true);
    navigator.storage
      ?.persisted?.()
      .then(setKept)
      .catch(() => setKept(null));
  }, []);
  return kept;
}
