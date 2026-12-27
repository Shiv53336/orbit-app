"use client";

import { useSyncExternalStore } from "react";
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
  // Home -> a trip's Plan (and back): the trip card's photo grows into the trip's photo header
  const from = parseHash(window.location.hash);
  if (from.name === "hub" && r.name === "trip" && r.tab === "itinerary") {
    tripOpening = true;
    const ok = viewMorph({
      from: document.querySelector(`[data-trip-photo="${r.tripId}"]`),
      name: "trip-photo",
      update: () => go(hash, opts),
      to: () => document.querySelector(`[data-trip-hero="${r.tripId}"]`),
    });
    if (ok) {
      // Only for the Plan that this open shows, not one shown later
      setTimeout(() => (tripOpening = false), 1500);
      return;
    }
    tripOpening = false;
  } else if (from.name === "trip" && from.tab === "itinerary" && r.name === "hub") {
    const hero = document.querySelector(`[data-trip-hero="${from.tripId}"]`);
    // Only while the photo header is on screen; scrolled away, a plain switch reads better
    if (hero && hero.getBoundingClientRect().bottom > 80 && viewMorph({ from: hero, name: "trip-photo", update: () => go(hash, opts), to: () => document.querySelector(`[data-trip-photo="${from.tripId}"]`) })) return;
  }
  go(hash, opts);
}

function go(hash: string, opts: { replace?: boolean }) {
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

/** Set when a trip opens from its card on Home: the Plan's day cards then rise in one after another */
let tripOpening = false;
/** Read once by the Plan when it first shows: was it opened from a trip card? */
export function takeTripOpening(): boolean {
  const was = tripOpening;
  tripOpening = false;
  return was;
}

type ViewTransitionLike = { finished: Promise<void> };
type DocWithVT = Document & { startViewTransition?: (cb: () => Promise<void> | void) => ViewTransitionLike };

/** Whether shared-element transitions can run: the View Transitions API is there and motion isn't reduced */
export function canMorph(): boolean {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  if (typeof (document as DocWithVT).startViewTransition !== "function") return false;
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A shared-element transition (View Transitions API): `from` is captured under `name`, `update` changes the
 * screen, and the element `to` returns (waited for up to `wait` ms while React renders) takes the name, so
 * the browser morphs one into the other. Returns false, doing nothing, where it can't run (old WebViews,
 * reduced motion, `from` missing); the caller then just updates.
 */
export function viewMorph({ from, name, update, to, wait = 600 }: { from: Element | null; name: string; update: () => void; to: () => Element | null; wait?: number }): boolean {
  if (!canMorph() || !(from instanceof HTMLElement || from instanceof SVGElement)) return false;
  const doc = document as DocWithVT;
  let target: HTMLElement | SVGElement | null = null;
  from.style.viewTransitionName = name;
  document.documentElement.dataset.morph = name;
  try {
    const vt = doc.startViewTransition!(async () => {
      from.style.viewTransitionName = "";
      update();
      const t0 = performance.now();
      let el = to();
      while (!el && performance.now() - t0 < wait) {
        await new Promise((r) => setTimeout(r, 16));
        el = to();
      }
      if (el instanceof HTMLElement || el instanceof SVGElement) {
        target = el;
        target.style.viewTransitionName = name;
      }
    });
    const clear = () => {
      if (target) target.style.viewTransitionName = "";
      delete document.documentElement.dataset.morph;
    };
    vt.finished.then(clear, clear);
    return true;
  } catch {
    from.style.viewTransitionName = "";
    delete document.documentElement.dataset.morph;
    return false;
  }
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

/**
 * WhatsApp-friendly invite: the link on its own line (so it's tappable), the code as a fallback.
 * A client trip's invite says which agency it comes from, so the traveller knows who is writing.
 */
export function inviteMessage(name: string, code: string, link: string, agency?: string | null): string {
  const lead = agency?.trim() ? `${agency.trim()} invites you to “${name}” on Orbit, where your plan, tickets and updates for the trip are:` : `Join our private trip circle “${name}” on Orbit:`;
  return `${lead}\n${link}\n\nInvite code: ${code}`;
}

/** Invite code in a link (…/join/ORB-X from the site or the app's own scheme, older …#join-ORB-X), or null. */
export function codeFromLink(url: string): string | null {
  const m = url.match(/join[-/](ORB-?[A-Z0-9]{2,12})(?![A-Z0-9])/i);
  return m ? normalizeCode(m[1]) : null;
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
