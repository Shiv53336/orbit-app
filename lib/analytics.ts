"use client";

import { isNative } from "./native";

/**
 * Product analytics and crash reports, in the Android app only (Firebase Analytics and
 * Crashlytics through @capacitor-firebase). The web app sends nothing. No names, emails, trip
 * names or places go into an event: only what happened and coarse numbers.
 */

export type OrbitEvent =
  | "trip_created"
  | "trip_joined"
  | "ai_import_used"
  | "video_made"
  | "paywall_shown"
  | "purchase_started"
  | "purchase_done"
  | "purchase_failed"
  | "trip_unlocked"
  | "invite_sent"
  | "invite_opened"
  | "expense_added"
  | "photos_added"
  | "photos_downloaded"
  | "photo_limit_reached"
  | "pro_feature_blocked";

type Params = Record<string, string | number | boolean>;

export function track(name: OrbitEvent, params: Params = {}): void {
  if (!isNative()) return;
  void import("@capacitor-firebase/analytics")
    .then(({ FirebaseAnalytics }) => FirebaseAnalytics.logEvent({ name, params }))
    .catch(() => {
      /* analytics must never break the app */
    });
}

/**
 * One error as a line for the reports: what it was, and where in the code. A report used to carry the message
 * alone, so "Cannot read properties of undefined" could have come from anywhere. The first frames of the stack
 * that are Orbit's own are added, without the long bundle addresses.
 */
export function errorLine(err: unknown, context?: string): string {
  const e = err instanceof Error ? err : new Error(String((err as { message?: unknown })?.message ?? err));
  const frames = (e.stack ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^at |@/.test(l) && !/node_modules|react-dom|webpack-internal:.*\/next\//.test(l))
    .slice(0, 4)
    .map((l) => l.replace(/^at /, "").replace(/\(?(?:https?|capacitor|file):\/\/[^/\s)]+\/(?:_next\/static\/chunks\/)?/g, "(").replace(/\?[^:)\s]*/g, ""));
  return `${context ? `${context}: ` : ""}${e.name}: ${e.message}${frames.length ? ` | at ${frames.join(" < ")}` : ""}`.slice(0, 1000);
}

/** Sends a caught error to Crashlytics (native crashes are reported by the plugin itself). */
export function reportError(err: unknown, context?: string): void {
  // In a browser there is nowhere to send it, but the console keeps it for whoever is looking
  if (!isNative()) {
    if (typeof console !== "undefined") console.error(errorLine(err, context));
    return;
  }
  void import("@capacitor-firebase/crashlytics")
    .then(({ FirebaseCrashlytics }) => FirebaseCrashlytics.recordException({ message: errorLine(err, context) }))
    .catch(() => {
      /* never break the app */
    });
}

/** Uncaught errors and rejected promises in the app go to Crashlytics too. */
export function installErrorReporting(): () => void {
  if (!isNative() || typeof window === "undefined") return () => {};
  const onError = (ev: ErrorEvent) => reportError(ev.error ?? ev.message, "uncaught");
  const onRejection = (ev: PromiseRejectionEvent) => reportError(ev.reason, "unhandled promise");
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
