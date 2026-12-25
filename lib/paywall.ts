"use client";

import { useSyncExternalStore } from "react";

/**
 * Opens the "Unlock this trip" paywall from anywhere inside a trip (AI import, Running late,
 * trip video). PaywallHost in TripScreen shows it.
 */

export type ProFeature = "ai_import" | "late_ai" | "video_hd" | "photos" | "people" | "menu";

let current: { tripId: string; feature: ProFeature } | null = null;
const subs = new Set<() => void>();

function emit() {
  for (const fn of subs) fn();
}

export function openUnlock(tripId: string, feature: ProFeature) {
  current = { tripId, feature };
  emit();
}

export function closeUnlock() {
  current = null;
  emit();
}

export function useUnlockRequest() {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => current,
    () => null,
  );
}
