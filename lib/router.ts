"use client";

import { useSyncExternalStore } from "react";
import type { TabKey } from "./types";

/**
 * Hash routes keep the app a single static page: trivially cacheable offline
 * by the service worker and deployable anywhere.
 *   #orbits                  -> My Orbits hub
 *   #trip-<id>               -> trip dashboard
 *   #trip-<id>-<tab>         -> photos | expenses | vault
 *   #join-<CODE>             -> invite link (e.g. #join-ORB-HIM42), shared on WhatsApp
 */
export type Route = { name: "hub" } | { name: "trip"; tripId: string; tab: TabKey } | { name: "join"; code: string };

const TABS: TabKey[] = ["dashboard", "photos", "expenses", "vault"];

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  const j = h.match(/^join-([A-Za-z0-9-]{3,20})$/);
  if (j) return { name: "join", code: j[1].toUpperCase() };
  const m = h.match(/^trip-([a-z0-9]+)(?:-([a-z]+))?$/);
  if (m) {
    const tab = (TABS as string[]).includes(m[2] ?? "") ? (m[2] as TabKey) : "dashboard";
    return { name: "trip", tripId: m[1], tab };
  }
  return { name: "hub" };
}

export function routeHash(r: Route): string {
  if (r.name === "hub") return "#orbits";
  if (r.name === "join") return `#join-${r.code}`;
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

/** Shareable invite URL, or null where the app has no public address (localhost, the Android app). */
export function inviteLink(code: string): string | null {
  if (typeof window === "undefined") return null;
  const { protocol, hostname, origin, pathname } = window.location;
  if (!/^https?:$/.test(protocol) || hostname === "localhost" || hostname === "127.0.0.1") return null;
  return `${origin}${pathname}#join-${code}`;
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
