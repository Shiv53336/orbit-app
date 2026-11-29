"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { ExpenseCategory } from "./types";

/**
 * Per-trip view state (selected day, filters) shared across tabs so
 * "Day Photos" / "Day Expenses" on the dashboard can hand a filter over.
 * In-memory only: it resets on reload, which is what you want for filters.
 */
export type PhotoMode = "all" | "day" | "uploader";

export interface TripUI {
  /** null = follow the clock (today's day while the trip is live) */
  day: number | null;
  photoMode: PhotoMode;
  /** "all" | day number as string | member id */
  photoVal: string;
  expCategory: "All" | ExpenseCategory;
  expDay: number | null;
}

const DEFAULT_UI: TripUI = { day: null, photoMode: "all", photoVal: "all", expCategory: "All", expDay: null };

const state = new Map<string, TripUI>();
const listeners = new Set<() => void>();

export function getTripUI(tripId: string): TripUI {
  return state.get(tripId) ?? DEFAULT_UI;
}

export function patchTripUI(tripId: string, patch: Partial<TripUI>) {
  state.set(tripId, { ...getTripUI(tripId), ...patch });
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useTripUI(tripId: string): [TripUI, (patch: Partial<TripUI>) => void] {
  const ui = useSyncExternalStore(
    subscribe,
    () => getTripUI(tripId),
    () => DEFAULT_UI,
  );
  const set = useCallback((patch: Partial<TripUI>) => patchTripUI(tripId, patch), [tripId]);
  return [ui, set];
}
