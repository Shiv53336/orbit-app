"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { CurrencyCode, ExpenseCategory, VaultCategory } from "./types";

/**
 * Per-trip view state (selected day, filters, sub-tabs) shared across tabs so
 * one screen can hand a filter to another ("Schedule →" on a route card, a
 * stop's ticket chip opening the Vault). In-memory only: it resets on reload,
 * which is what you want for filters.
 */
export type PhotoView = "day-stop" | "liked";
export type ExpenseView = "expenses" | "balances" | "breakdown";
export type VaultScope = "all" | "shared" | "private";
/** The trip page's sliding tabs under the cover photo */
export type PlanView = "plan" | "map" | "photos" | "notes";

export interface TripUI {
  /** Plan: the day pill. null or "all" = every day card, number = only that day */
  day: number | "all" | null;
  /** The trip menu's "Import a plan": the Plan tab opens the import, then clears this */
  importOpen: boolean;
  /** A new trip named after a place: the Plan tab opens "Pick your places" once, then clears this */
  pickPlaces: boolean;
  /** Route map focus; null = whole trip */
  mapDay: number | null;
  photoView: PhotoView;
  photoDay: number | "all";
  /** Photos: only this member's uploads; null = everyone */
  photoBy: string | null;
  expView: ExpenseView;
  expCategory: "All" | ExpenseCategory;
  /** Which currency's balances to show; null = the trip's main currency */
  expCurrency: CurrencyCode | null;
  vaultScope: VaultScope;
  /** Vault → "Import to Plan": the Plan tab opens the import with this doc */
  importDocId: string | null;
  vaultCategory: "All" | VaultCategory;
  /** A stop's "Add expense here": the Expenses tab opens Add expense for this stop, then clears it */
  addExpenseAt: string | null;
  /** Which of Plan / Map / Photos / Notes the trip page shows */
  planView: PlanView;
  /** Photos under the cover: only this stop's photos; null = all */
  planPhotoStop: string | null;
  /** The dock's "Add a stop": the plan opens the stop sheet for this day, then clears it */
  addStopDay: number | null;
  /** Plan has scrolled to today's card once this session (it doesn't jump there again on every visit) */
  landedToday: boolean;
}

const DEFAULT_UI: TripUI = {
  day: null,
  importOpen: false,
  pickPlaces: false,
  mapDay: null,
  photoView: "day-stop",
  photoDay: "all",
  photoBy: null,
  expView: "expenses",
  expCategory: "All",
  expCurrency: null,
  vaultScope: "all",
  importDocId: null,
  vaultCategory: "All",
  addExpenseAt: null,
  landedToday: false,
  planView: "plan",
  planPhotoStop: null,
  addStopDay: null,
};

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

/**
 * Where each tab was scrolled to, per trip, so switching tabs and coming back
 * returns to the same place. Kept outside the TripUI store: saving it on every
 * scroll must not re-render anything.
 */
const scrollTops = new Map<string, number>();

export function savedScroll(tripId: string, tab: string): number {
  return scrollTops.get(`${tripId}:${tab}`) ?? 0;
}

export function saveScroll(tripId: string, tab: string, top: number) {
  scrollTops.set(`${tripId}:${tab}`, top);
}
