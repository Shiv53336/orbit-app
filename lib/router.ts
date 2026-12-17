"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { normalizeCode } from "./ids";
import { SITE_URL } from "./legal";
import type { TabKey } from "./types";

/**
 * Hash routes keep the app a single static page: trivially cacheable offline
 * by the service worker and deployable anywhere.
 *   #orbits                  -> My Orbits hub
 *   #trip-<id>               -> trip Plan
 *   #trip-<id>-<tab>         -> todo | photos | expenses | vault (old -polls links open To-do)
 *   #join-<CODE>             -> join screen for an invite (e.g. #join-ORB-HIM42)
 * Invites are shared as https://<site>/join/<CODE> (see inviteLink): the app opens
 * those directly, and the /join web page hands over to the app or #join-<CODE>.
 */
export type Route = { name: "hub" } | { name: "trip"; tripId: string; tab: TabKey } | { name: "join"; code: string };

const TABS: TabKey[] = ["manage", "itinerary", "todo", "photos", "expenses", "vault"];

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  const j = h.match(/^join-([A-Za-z0-9-]{3,20})$/);
  if (j) return { name: "join", code: j[1].toUpperCase() };
  const m = h.match(/^trip-([a-z0-9]+)(?:-([a-z]+))?$/);
  if (m) {
    // "-dashboard" links from v1 open the itinerary
    // "-polls" links from before the redesign open the To-do tab that replaced it
    const raw = m[2] === "polls" ? "todo" : m[2] ?? "";
    const tab = (TABS as string[]).includes(raw) ? (raw as TabKey) : "itinerary";
    return { name: "trip", tripId: m[1], tab };
  }
  return { name: "hub" };
}

export function routeHash(r: Route): string {
  if (r.name === "hub") return "#orbits";
  if (r.name === "join") return `#join-${r.code}`;
  return r.tab === "itinerary" ? `#trip-${r.tripId}` : `#trip-${r.tripId}-${r.tab}`;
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

/**
 * What the Android back button does once no sheet is open (lib/native.ts):
 *   a trip tab other than Plan -> that trip's Plan
 *   a trip's Plan, or an invite -> Home
 *   Home                        -> leave the app
 * Tab taps replace the hash instead of pushing it, so Back never walks
 * through every tab that was visited.
 */
export function backTarget(r: Route): Route | "exit" {
  if (r.name === "trip" && r.tab !== "itinerary") return { name: "trip", tripId: r.tripId, tab: "itinerary" };
  if (r.name === "trip" || r.name === "join") return { name: "hub" };
  return "exit";
}

/** Switching tabs inside a trip: replaces the current entry so the history holds one entry per trip. */
export function switchTab(tripId: string, tab: TabKey) {
  navigate({ name: "trip", tripId, tab }, { replace: true });
}

/**
 * Shareable invite URL. On a phone with Orbit installed it opens the app
 * (Android App Links); otherwise it shows the /join page with "Open in Orbit",
 * the Play Store and a web fallback. Always the public site, so links shared
 * from the Android app or a local build work for everyone.
 */
export function inviteLink(code: string): string {
  return `${SITE_URL}/join/${encodeURIComponent(code)}`;
}

/** WhatsApp-friendly invite: the link on its own line (so it's tappable), the code as a fallback. */
export function inviteMessage(name: string, code: string, link: string): string {
  return `Join our private trip circle “${name}” on Orbit:\n${link}\n\nInvite code: ${code}`;
}

/** Invite code in a link (…/join/ORB-X from the site or the app's own scheme, older …#join-ORB-X), or null. */
export function codeFromLink(url: string): string | null {
  const m = url.match(/join[-/](ORB-?[A-Z0-9]{2,12})(?![A-Z0-9])/i);
  return m ? normalizeCode(m[1]) : null;
}

const subs = new Set<() => void>();
let wired = false;
/** The hash the screens are showing: it moves on only when they are told, so a screen change can be animated as one step */
let shownHash = "";

function emit() {
  shownHash = window.location.hash;
  subs.forEach((cb) => cb());
}

/** Waits (at most 300 ms) for the new screen to have its content, so the move animates the real screen and not a loading state. */
function screenReady(): Promise<void> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const check = () => {
      if (document.querySelector("[data-screen-ready]") || performance.now() - t0 > 300) resolve();
      else setTimeout(check, 16);
    };
    check();
  });
}

/**
 * Going into a trip slides it in from the right and going back slides Home in from the left,
 * with the trip's cover growing from its card into the header (View Transitions).
 * Tab changes, old browsers and "reduce motion" switch at once, as before.
 */
function onHashChange() {
  const from = parseHash(shownHash);
  const to = parseHash(window.location.hash);
  const kind = from.name === to.name ? null : to.name === "hub" ? "back" : from.name === "hub" ? "forward" : null;
  const doc = document as Document & { startViewTransition?: (cb: () => void | Promise<void>) => { finished: Promise<void> } };
  if (!kind || !doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    emit();
    return;
  }
  const root = document.documentElement;
  root.dataset.nav = kind;
  try {
    const t = doc.startViewTransition(async () => {
      flushSync(emit);
      await screenReady();
    });
    t.finished.catch(() => {}).finally(() => delete root.dataset.nav);
  } catch {
    delete root.dataset.nav;
    emit();
  }
}

function subscribe(cb: () => void) {
  if (!wired) {
    wired = true;
    shownHash = window.location.hash;
    window.addEventListener("hashchange", onHashChange);
  }
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    subscribe,
    () => (wired ? shownHash : window.location.hash),
    () => "",
  );
  return parseHash(hash);
}

/**
 * Invite code from whatever was pasted: a bare code ("orb-goa7k", "goa7k") or a
 * WhatsApp message containing an invite link ("…/#join-ORB-GOA7K").
 */
export function codeFromInput(input: string): string {
  const link = codeFromLink(input);
  if (link) return link;
  const bare = input.match(/\bORB-?[A-Z0-9]{2,12}\b/i);
  return normalizeCode(bare ? bare[0] : input);
}
