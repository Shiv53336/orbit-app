"use client";

import { useSyncExternalStore } from "react";
import type { TabKey } from "./types";

/**
 * Hash routes keep the app a single static page: trivially cacheable offline
 * by the service worker and deployable anywhere.
 *   #orbits                  -> My Orbits hub
 *   #trip-<id>               -> trip dashboard
 *   #trip-<id>-<tab>         -> photos | expenses | vault
 */
export type Route = { name: "hub" } | { name: "trip"; tripId: string; tab: TabKey };

const TABS: TabKey[] = ["dashboard", "photos", "expenses", "vault"];

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  const m = h.match(/^trip-([a-z0-9]+)(?:-([a-z]+))?$/);
  if (m) {
    const tab = (TABS as string[]).includes(m[2] ?? "") ? (m[2] as TabKey) : "dashboard";
    return { name: "trip", tripId: m[1], tab };
  }
  return { name: "hub" };
}

export function routeHash(r: Route): string {
  if (r.name === "hub") return "#orbits";
  return r.tab === "dashboard" ? `#trip-${r.tripId}` : `#trip-${r.tripId}-${r.tab}`;
}

export function navigate(r: Route, opts: { replace?: boolean } = {}) {
  const hash = routeHash(r);
  if (window.location.hash === hash) return;
  if (opts.replace) {
    try {
      history.replaceState(history.state, "", hash);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      return;
    } catch {
      /* sandboxed frames may refuse history edits */
    }
  }
  window.location.hash = hash;
}

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  return parseHash(hash);
}
