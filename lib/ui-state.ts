"use client";

import { useCallback, useSyncExternalStore } from "react";
import { readJSON, writeJSON } from "./storage";
import type { CurrencyCode, ExpenseCategory, VaultCategory } from "./types";

/**
 * Per-trip view state (selected day, filters, sub-tabs) shared across tabs so
 * one screen can hand a filter to another ("Schedule →" on a route card, a
 * stop's ticket chip opening the Vault). In-memory only: it resets on reload,
 * which is what you want for filters. (`nameFromPlan` is the exception, see below.)
 */
export type PhotoView = "day-stop" | "liked";
export type ExpenseView = "expenses" | "balances" | "breakdown";
export type VaultScope = "all" | "shared" | "private";
/** The Plan section's chip tabs under the cover photo: the days, the map, the notes.
 *  Photos are not here: they live only in the trip's bottom-bar Photos section. */
export type PlanView = "plan" | "map" | "notes";

export interface TripUI {
  /** Plan: the day pill. null or "all" = every day card, number = only that day */
  day: number | "all" | null;
  /** Plan: the day cards opened by hand, kept while the map or another tab is on show; null = as they start (today's) */
  openDays: number[] | null;
  /** Plan: the row of finished days is unfolded */
  pastOpen: boolean;
  /** Plan: how far into Days and Notes the page was when each was left (lib/planScroll.ts) */
  planPlace: Partial<Record<PlanView, number | null>>;
  /** Agency home's "Do today": the Manage tab opens this tool once, then clears it */
  manageOpen: "roll" | "pay" | "people" | "ids" | "feedback" | null;
  /** The trip menu's "Import a plan": the Plan tab opens the import, then clears this */
  importOpen: boolean;
  /** "Read it now" on the itinerary that waits for this trip (lib/waitingPlan.ts): the Plan tab opens the import on it, then clears this */
  readWaiting: boolean;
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
  /** Which of Days / Map / Notes the Plan section shows */
  planView: PlanView;
  /** Photos: only this stop's photos (the place tiles); null = every place */
  photoStop: string | null;
  /** The header's "Add" on the Plan: the plan opens the stop sheet for this day, then clears it */
  addStopDay: number | null;
  /** Open Trip info, or the trip video, once: from Trip settings, or from the finished trip's card on Home */
  infoOpen: boolean;
  videoOpen: boolean;
  /** A track file shared into the app: the trip opens its track sheet on it (lib/shareIn.ts holds the file), then clears this */
  trackOpen: boolean;
  /** "Save offline" in the trip's menu on Home: the trip opens its Trip pack, then clears this */
  packOpen: boolean;
  /** "See the bill" in Notifications: Expenses opens Settle up, then clears this */
  settleOpen: boolean;
  /** An alert that someone asked to join was tapped: Trip info opens, as soon as this phone has their request */
  askOpen: boolean;
  /** A line in Notifications about one expense or one paper: its tab opens it, then clears this */
  openExpense: string | null;
  openDoc: string | null;
  /** "Near this stop" is open for this stop, with the places pinned on the map behind it (MapView) */
  nearStop: string | null;
  /** Made by "Import a plan" on Home: the import gives this trip its name; closing it without one removes the trip */
  nameFromPlan: boolean;
  /**
   * "See it as a traveller": whoever runs an agency trip looks at it the way a client does, with nothing to
   * edit, no Manage tab and no agency work list. Off again from the bar at the top, or when the trip is left.
   */
  asTraveller: boolean;
}

const DEFAULT_UI: TripUI = {
  day: null,
  openDays: null,
  pastOpen: false,
  planPlace: {},
  manageOpen: null,
  importOpen: false,
  readWaiting: false,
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
  planView: "plan",
  photoStop: null,
  addStopDay: null,
  infoOpen: false,
  videoOpen: false,
  trackOpen: false,
  packOpen: false,
  settleOpen: false,
  askOpen: false,
  openExpense: null,
  openDoc: null,
  nearStop: null,
  nameFromPlan: false,
  asTraveller: false,
};

const state = new Map<string, TripUI>();

/**
 * The one thing kept when Orbit is closed: which trips still wait for the plan they were made for (`nameFromPlan`).
 * Such a trip opens on its import again, and takes the plan's name; Home takes away one that stayed empty.
 */
const IMPORTS = "orbit.v1.importTrips";
/** Those whose import was cut off because Orbit was closed */
export const interruptedImports = new Set<string>(typeof window === "undefined" ? [] : readJSON<string[]>(IMPORTS, []));
for (const id of interruptedImports) state.set(id, { ...DEFAULT_UI, importOpen: true, nameFromPlan: true });
function keepImports() {
  writeJSON(
    IMPORTS,
    [...state].filter(([, ui]) => ui.nameFromPlan).map(([id]) => id),
  );
}
const listeners = new Set<() => void>();

export function getTripUI(tripId: string): TripUI {
  return state.get(tripId) ?? DEFAULT_UI;
}

export function patchTripUI(tripId: string, patch: Partial<TripUI>) {
  const was = getTripUI(tripId);
  state.set(tripId, { ...was, ...patch });
  if (patch.nameFromPlan !== undefined && patch.nameFromPlan !== was.nameFromPlan) keepImports();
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
