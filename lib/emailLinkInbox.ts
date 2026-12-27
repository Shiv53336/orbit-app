"use client";

import { useSyncExternalStore } from "react";
import { parseEmailLink, pendingStillGood, withoutLinkParams, type EmailLink, type PendingEmail } from "./authEmail";
import { isNative } from "./native";
import { readJSON, removeKey, writeJSON } from "./storage";

/**
 * The browser side of email-link sign-in: the address a link was sent to from this phone,
 * and the sign-in link this page (or the Android app) was opened with.
 */

const PENDING_KEY = "orbit.v1.emailLink";
const LAUNCH_KEY = "orbit.emailLinkLaunchHandled";

export function readPendingEmail(now = Date.now()): PendingEmail | null {
  const p = readJSON<PendingEmail | null>(PENDING_KEY, null);
  if (pendingStillGood(p, now)) return p;
  // Too old to be waited for: the address doesn't stay on the phone
  if (p) removeKey(PENDING_KEY);
  return null;
}

export function savePendingEmail(p: PendingEmail) {
  writeJSON(PENDING_KEY, p);
}

export function clearPendingEmail() {
  removeKey(PENDING_KEY);
}

/** undefined: the page's address hasn't been looked at yet */
let incoming: EmailLink | null | undefined;
const listeners = new Set<() => void>();
let watching = false;

function set(next: EmailLink | null) {
  incoming = next;
  listeners.forEach((l) => l());
}

function read(): EmailLink | null {
  if (incoming === undefined) {
    incoming = typeof window === "undefined" ? null : parseEmailLink(window.location.href);
    if (!watching && typeof window !== "undefined") {
      watching = true;
      void watchAppLinks();
    }
  }
  return incoming;
}

/** Sign-in links that open the Android app: the one it was launched with (once), then any that arrive while it runs. */
async function watchAppLinks() {
  if (!isNative()) return;
  try {
    const { App } = await import("@capacitor/app");
    await App.addListener("appUrlOpen", ({ url }) => {
      const link = parseEmailLink(url);
      if (link) set(link);
    });
    const launch = await App.getLaunchUrl();
    if (launch?.url && sessionStorage.getItem(LAUNCH_KEY) !== launch.url) {
      const link = parseEmailLink(launch.url);
      if (link) {
        sessionStorage.setItem(LAUNCH_KEY, launch.url);
        set(link);
      }
    }
  } catch {
    /* no launch link, or sessionStorage blocked */
  }
}

/** The sign-in link waiting to be finished, or null. */
export function useIncomingEmailLink(): EmailLink | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    read,
    () => null,
  );
}

/** The link is dealt with (signed in, or given up on): forget it and take it out of the address bar. */
export function clearIncomingEmailLink() {
  set(null);
  if (typeof window === "undefined" || isNative()) return;
  try {
    if (parseEmailLink(window.location.href)) history.replaceState(history.state, "", withoutLinkParams(window.location.href));
  } catch {
    /* sandboxed frames may refuse history edits */
  }
}
