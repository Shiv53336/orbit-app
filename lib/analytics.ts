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

/** Sends a caught error to Crashlytics (native crashes are reported by the plugin itself). */
export function reportError(err: unknown, context?: string): void {
  if (!isNative()) return;
  const e = err instanceof Error ? err : new Error(String((err as { message?: unknown })?.message ?? err));
  void import("@capacitor-firebase/crashlytics")
    .then(({ FirebaseCrashlytics }) => FirebaseCrashlytics.recordException({ message: `${context ? `${context}: ` : ""}${e.name}: ${e.message}`.slice(0, 1000) }))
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
