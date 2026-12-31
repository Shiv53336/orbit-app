"use client";

import { useSyncExternalStore } from "react";
import { findCode, normalizeCode } from "./ids";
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

/** The picture of the trip that was opened from Home last */
let tapped: { tripId: string; src: string } | null = null;
/** The picture that was tapped on Home to open this trip, or null */
export const tappedPicture = (tripId: string): string | null => (tapped?.tripId === tripId ? tapped.src : null);

/** `replace`: take the current screen's place in the history. `tab`: a move between a trip's tabs (see historyMove). */
type NavOpts = { replace?: boolean; tab?: boolean };

export function navigate(r: Route, opts: NavOpts = {}) {
  const hash = routeHash(r);
  if (window.location.hash === hash) return;
  // Home -> a trip's Plan (and back): the trip card's photo grows into the trip's photo header
  const from = parseHash(window.location.hash);
  if (from.name === "hub" && r.name === "trip") {
    const src = typeof document === "undefined" ? null : document.querySelector(`[data-trip-photo="${r.tripId}"] img`)?.getAttribute("src");
    tapped = src ? { tripId: r.tripId, src } : null;
  }
  if (from.name === "hub" && r.name === "trip" && r.tab === "itinerary" && tripScreen.here) {
    tripOpening = true;
    const ok = viewMorph({
      from: document.querySelector(`[data-trip-photo="${r.tripId}"]`),
      name: "trip-photo",
      update: () => go(hash, opts),
      to: () => document.querySelector(`[data-trip-hero="${r.tripId}"]`),
      over: overPhoto,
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
    if (hero && hero.getBoundingClientRect().bottom > 80 && viewMorph({ from: hero, name: "trip-photo", update: () => go(hash, opts), to: () => document.querySelector(`[data-trip-photo="${from.tripId}"]`), over: overPhoto })) return;
  }
  go(hash, opts);
}

/* ---------- Browser history: Back and Forward (the browser's buttons, Android's back button) ---------- */

/**
 * What Orbit notes on a history entry (history.state.orbit):
 *   below  the address of the entry under this one, when Orbit put this one on top of it. Going back there
 *          takes this entry off instead of adding a copy, so Back and Forward keep their meaning.
 *   sheet  this entry stands for an open sheet, at the same address as its screen: Back closes the sheet.
 */
interface Mark {
  below?: string | null;
  sheet?: boolean;
}

function mark(): Mark {
  try {
    return (window.history.state as { orbit?: Mark } | null)?.orbit ?? {};
  } catch {
    return {};
  }
}

/** The current address, spelled the one way routeHash spells it ("" and "#orbits" are both Home) */
const here = () => routeHash(parseHash(window.location.hash));

/** The address of the history entry under this one, or null when Orbit didn't put this one there */
export function belowHash(): string | null {
  return mark().below ?? null;
}

export type HistoryMove = "push" | "replace" | "pop";

/**
 * How going from one screen to another lands in the history.
 *   to the screen underneath        pop      (Home -> trip -> "Back to Home" leaves just Home)
 *   Plan -> another tab             push     (Back returns to the Plan)
 *   a tab -> another tab            replace  (one entry over the Plan, however many tabs were visited)
 *   a tab -> Plan                   pop when the Plan is underneath, else replace
 *   anything else                   push, or replace when the caller asks
 * So Back from a tab is the trip's Plan, Back from the Plan is where the trip was opened from, and Forward
 * retraces both. `below` is belowHash().
 */
export function historyMove(from: Route, to: Route, below: string | null, opts: NavOpts = {}): HistoryMove {
  const target = routeHash(to);
  // The same screen under another spelling of its address: tidy it, add nothing
  if (opts.replace || routeHash(from) === target) return "replace";
  if (below !== null && routeHash(parseHash(below)) === target) return "pop";
  if (opts.tab && from.name === "trip" && to.name === "trip" && from.tripId === to.tripId && from.tab !== "itinerary") return "replace";
  return "push";
}

/** Above zero while Orbit itself is writing the address (see guardAddress) */
let ours = 0;

function write(kind: "push" | "replace", m: Mark, hash?: string) {
  // Whatever else is kept on the entry (the framework's own notes) stays
  const data = { ...((window.history.state as object | null) ?? {}), orbit: m };
  ours++;
  try {
    if (kind === "push") window.history.pushState(data, "", hash);
    else window.history.replaceState(data, "", hash);
  } finally {
    ours--;
  }
}

/**
 * The address to write instead of `url` so that the screen on show stays: the same page with the hash
 * that is in the address bar now (`at` is location.href). Null when `url` is another page, or already
 * has that hash, and so can be written as asked.
 */
export function keptAddress(url: string | URL | null | undefined, at: string): string | null {
  if (url === null || url === undefined) return null;
  try {
    const now = new URL(at);
    const to = new URL(String(url), at);
    if (to.origin !== now.origin || to.pathname !== now.pathname || to.search !== now.search || to.hash === now.hash) return null;
    return to.pathname + to.search + now.hash;
  } catch {
    return null;
  }
}

type HistoryLike = Pick<History, "replaceState"> & { orbitGuard?: true };

/**
 * Next.js notes the address as it starts and writes it back a moment later. A link that arrives in
 * between (a notification tap or an invite link as the app opens) was wiped by that write, and the app
 * landed on Home. Orbit's screens all live in the hash and only Orbit moves between them, so a write
 * that isn't Orbit's own keeps the hash that is in the address bar.
 */
export function guardAddress(win: { history: HistoryLike; location: { href: string } }) {
  const h = win.history;
  if (h.orbitGuard) return;
  const replace = h.replaceState;
  h.replaceState = function (this: History, data: unknown, unused: string, url?: string | URL | null) {
    const kept = ours > 0 ? null : keptAddress(url, win.location.href);
    return replace.call(this, data, unused, kept ?? url);
  };
  h.orbitGuard = true;
}

// As the app's code loads, before the framework's first write
if (typeof window !== "undefined") {
  try {
    guardAddress(window);
  } catch {
    /* a frame that refuses: links at start behave as they did before */
  }
}

/** pushState and replaceState change the address silently: tell useRoute */
const announce = () => window.dispatchEvent(new HashChangeEvent("hashchange"));

/**
 * A step back that Orbit itself asked for. history.back() only lands a moment later, so whatever must
 * happen after it waits here (as does any navigation asked for in the meantime).
 */
let stepping: { then: (() => void)[]; timer: ReturnType<typeof setTimeout> } | null = null;

function whenIdle(fn: () => void) {
  if (stepping) stepping.then.push(fn);
  else fn();
}

function landed() {
  const s = stepping;
  if (!s) return;
  stepping = null;
  clearTimeout(s.timer);
  window.removeEventListener("popstate", landed);
  for (const fn of s.then) whenIdle(fn);
}

function stepBack(then?: () => void) {
  // The timer is for a browser that never answers (nothing underneath after all)
  stepping = { then: then ? [then] : [], timer: setTimeout(landed, 500) };
  window.addEventListener("popstate", landed);
  window.history.back();
}

function go(hash: string, opts: NavOpts) {
  whenIdle(() => {
    try {
      const m = mark();
      // A sheet's entry is on top: step off it first, so the new screen takes the place of the old one
      if (m.sheet) return stepBack(() => go(hash, opts));
      const move = historyMove(parseHash(window.location.hash), parseHash(hash), m.below ?? null, opts);
      if (move === "pop") {
        return stepBack(() => {
          if (here() === hash) return;
          // The entry underneath had changed its address since: go there the plain way
          write("push", { below: here() }, hash);
          announce();
        });
      }
      write(move, { below: move === "push" ? here() : (m.below ?? null) }, hash);
      announce();
    } catch {
      // Sandboxed frames may refuse history edits
      window.location.hash = hash;
    }
  });
}

/**
 * Sheets and the browser's Back button (the Android app has its own handler, lib/native.ts).
 * While a sheet, dialog or full-screen page is open, one extra history entry sits on top of its screen:
 *   Back        closes the top sheet and leaves the screen where it is (one sheet per press)
 *   closing it  any other way takes that entry off again, so the next Back is the previous screen
 *   Forward     onto the entry of a sheet that has closed steps straight off it
 * `overlays` counts what is open; `closeTop` closes the top one (sheets all listen for Escape).
 * Call `changed` whenever that count may have changed.
 */
export function sheetHistory({ overlays, closeTop }: { overlays: () => number; closeTop: () => void }): { changed: () => void; off: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The address of the screen on show */
  let shown = window.location.hash;
  const sync = () =>
    whenIdle(() => {
      try {
        const open = overlays() > 0;
        const m = mark();
        if (open && !m.sheet) write("push", { sheet: true, below: here() });
        else if (!open && m.sheet) stepBack();
      } catch {
        /* history edits refused: Back behaves as it did before */
      }
    });
  // Not at once: one sheet often closes as the next opens, and a screen change takes its sheets with it
  const soon = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(sync, ms);
  };
  const onPop = () => {
    if (stepping) return soon(60); // Orbit's own step back
    const open = overlays() > 0;
    const m = mark();
    if (open && !m.sheet) {
      closeTop();
      // A sheet may stay (unsaved changes, or another one under it): it gets its entry back
      soon(400);
    } else if (!open && m.sheet) {
      // Forward onto the entry of a sheet that has closed. Its screen may have moved to another tab since:
      // the entry takes the address on show, so stepping over it never flashes the old screen
      if (window.location.hash !== shown) write("replace", m, shown);
      sync();
    }
  };
  const onHash = () => {
    shown = window.location.hash;
    soon(400);
  };
  window.addEventListener("popstate", onPop);
  window.addEventListener("hashchange", onHash);
  sync(); // reloaded while a sheet was open: its entry has nothing to show
  return {
    changed: () => soon(60),
    off: () => {
      clearTimeout(timer);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onHash);
    },
  };
}

/** sheetHistory for the app's overlay root (components/ui/Sheet.tsx): everything open is a child of it. */
export function installSheetHistory(overlayRootId: string): () => void {
  const root = document.getElementById(overlayRootId);
  if (!root || typeof MutationObserver === "undefined") return () => {};
  const sheets = sheetHistory({
    overlays: () => root.childElementCount,
    closeTop: () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
  });
  const seen = new MutationObserver(sheets.changed);
  seen.observe(root, { childList: true });
  return () => {
    seen.disconnect();
    sheets.off();
  };
}

/** Whether the trip's screen is loaded (components/late.tsx). Until then there is no picture for a card's photo to grow into */
export const tripScreen = { here: false };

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

/** The top and foot of something on the page, as getBoundingClientRect gives them */
type Edges = Pick<DOMRect, "top" | "bottom">;
/** The card that lies over the foot of a picture: the first one its lower edge runs through */
export function cardOver<T extends { getBoundingClientRect(): Edges }>(photo: Edges, cards: Iterable<T>): T | null {
  for (const card of cards) {
    const { top, bottom } = card.getBoundingClientRect();
    if (top < photo.bottom && bottom > photo.bottom) return card;
  }
  return null;
}

/**
 * What stands in front of a trip's photo, on Home as in the trip: the ticket at its foot, the buttons over it and the row
 * of tabs. The browser lifts a photo that is on its way above the whole page, so these are lifted with it, one step
 * higher (globals.css), or they would be cut off by it and jump into place at the end. The words on the photo travel by
 * themselves: as a part of it the old name and the new one were seen over each other at two heights.
 */
function overPhoto(photo: Element): Record<string, Element | null> {
  return {
    "trip-hello": photo.querySelector(".pp-greet"),
    "trip-words": photo.querySelector("[data-hero-words]"),
    // Not a ticket that has the photo on it
    "trip-card": cardOver(photo.getBoundingClientRect(), Array.from(document.querySelectorAll("[data-ticket]")).filter((el) => !el.contains(photo))),
    "trip-bar": document.querySelector("[data-trip-bar]"),
    "trip-tabs": document.querySelector("[data-trip-tabs]"),
  };
}

/** Nothing moves on the screen while a transition waits: only this long, in ms, for a picture that is on its way */
const PICTURE_WAIT = 300;
/** The picture in `el` can be shown, or has had its time. The old one stays in view until then, not an empty block. */
export async function pictureIn(el: { querySelector(what: "img"): Pick<HTMLImageElement, "decode" | "loading"> | null }, most = PICTURE_WAIT): Promise<void> {
  const img = el.querySelector("img");
  // One that waits to be scrolled to is not fetched while the screen stands still
  if (img?.loading === "lazy") img.loading = "eager";
  const ready = img?.decode?.();
  if (!ready) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([ready.catch(() => {}), new Promise((r) => (timer = setTimeout(r, most)))]);
  clearTimeout(timer);
}

/** The names that are on the old screen and on the new one: these change from one into the other, the rest come or go (globals.css, data-both) */
export const onBoth = (was: string[], now: string[]): string => was.filter((name) => now.includes(name)).join(" ");

type Styled = HTMLElement | SVGElement;
const isStyled = (el: Element | null): el is Styled => el instanceof HTMLElement || el instanceof SVGElement;

/**
 * A shared-element transition (View Transitions API): `from` is captured under `name`, `update` changes the
 * screen, and the element `to` returns (waited for up to `wait` ms while React renders) takes the name, so
 * the browser morphs one into the other. `over`: what stands in front of it, each under a name of its own.
 * Returns false, doing nothing, where it can't run (old WebViews, reduced motion, `from` missing); the caller
 * then just updates.
 */
export function viewMorph({ from, name, update, to, over, wait = 600 }: { from: Element | null; name: string; update: () => void; to: () => Element | null; over?: (el: Element) => Record<string, Element | null>; wait?: number }): boolean {
  if (!canMorph() || !isStyled(from)) return false;
  const doc = document as DocWithVT;
  // A name used twice stops the whole transition: the old screen gives its names back before the new one takes them
  let named: Styled[] = [];
  const lift = (el: Styled): string[] => {
    const names: string[] = [];
    for (const [as, it] of [[name, el], ...Object.entries(over?.(el) ?? {})] as [string, Element | null][]) {
      if (!isStyled(it)) continue;
      it.style.viewTransitionName = as;
      named.push(it);
      names.push(as);
    }
    return names;
  };
  const drop = () => {
    for (const el of named) el.style.viewTransitionName = "";
    named = [];
  };
  const was = lift(from);
  document.documentElement.dataset.morph = name;
  try {
    const vt = doc.startViewTransition!(async () => {
      drop();
      update();
      const t0 = performance.now();
      let el = to();
      while (!el && performance.now() - t0 < wait) {
        await new Promise((r) => setTimeout(r, 16));
        el = to();
      }
      if (el) await pictureIn(el);
      if (isStyled(el)) document.documentElement.dataset.both = onBoth(was, lift(el));
    });
    const clear = () => {
      drop();
      delete document.documentElement.dataset.morph;
      delete document.documentElement.dataset.both;
    };
    vt.finished.then(clear, clear);
    return true;
  } catch {
    drop();
    delete document.documentElement.dataset.morph;
    return false;
  }
}

/**
 * What the Android back button does once no sheet is open (lib/native.ts):
 *   a trip tab other than Plan -> that trip's Plan
 *   a trip's Plan, or an invite -> Home
 *   Home                        -> leave the app
 * The browser's Back button follows the same order through the history (historyMove): a tab sits in one
 * entry over the Plan, so Back never walks through every tab that was visited.
 */
export function backTarget(r: Route): Route | "exit" {
  if (r.name === "trip" && r.tab !== "itinerary") return { name: "trip", tripId: r.tripId, tab: "itinerary" };
  if (r.name === "trip" || r.name === "join") return { name: "hub" };
  return "exit";
}

/**
 * One press of Android's back button:
 *   "close"  a sheet is open: close the top one, the screen stays
 *   "exit"   Home with nothing open: leave the app
 *   a screen to go to. `pop`: it is the entry underneath, so step back to it; otherwise it takes this one's place.
 */
export function backStep(sheetOpen: boolean, r: Route, below: string | null): "close" | "exit" | { to: Route; pop: boolean } {
  if (sheetOpen) return "close";
  const to = backTarget(r);
  if (to === "exit") return "exit";
  return { to, pop: historyMove(r, to, below) === "pop" };
}

/** Switching tabs inside a trip: one history entry over the trip's Plan (see historyMove). */
export function switchTab(tripId: string, tab: TabKey) {
  navigate({ name: "trip", tripId, tab }, { tab: true });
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
 * Invite code from whatever was typed or pasted: a bare code ("orb-goa7k", "goa7k") or a whole message with an
 * invite link or a code in it. "" when there is no code in it.
 */
export function codeFromInput(input: string): string {
  return codeFromLink(input) ?? findCode(input) ?? "";
}
