"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { CurrencyCode, ExpenseCategory, IdeaCategory, VaultCategory } from "./types";

/**
 * Per-trip view state (selected day, filters, sub-tabs) shared across tabs so
 * one screen can hand a filter to another ("Schedule →" on a route card, a
 * stop's ticket chip opening the Vault). In-memory only: it resets on reload,
 * which is what you want for filters.
 */
export type ItinView = "route" | "schedule" | "prep";
export type PhotoView = "day-stop" | "liked";
export type ExpenseView = "expenses" | "balances" | "breakdown";
export type VaultScope = "all" | "shared" | "private";
export type PollFilter = "active" | "decided" | "all";
export type PollsView = "polls" | "ideas";

export interface TripUI {
  itinView: ItinView;
  /** Schedule day; "all" or null = complete trip schedule, number = focused day */
  day: number | "all" | null;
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
  pollFilter: PollFilter;
  /** Polls tab: the polls, or the shared Ideas wishlist */
  pollsView: PollsView;
  /** Vault → "Import to Itinerary": the itinerary tab opens the import with this doc */
  importDocId: string | null;
  ideaFilter: "All" | IdeaCategory;
  vaultCategory: "All" | VaultCategory;
}

const DEFAULT_UI: TripUI = {
  itinView: "route",
  day: null,
  mapDay: null,
  photoView: "day-stop",
  photoDay: "all",
  photoBy: null,
  expView: "expenses",
  expCategory: "All",
  expCurrency: null,
  vaultScope: "all",
  pollFilter: "active",
  pollsView: "polls",
  importDocId: null,
  ideaFilter: "All",
  vaultCategory: "All",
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
