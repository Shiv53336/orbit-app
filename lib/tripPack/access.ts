import type { AppUser, Trip } from "../types";

/**
 * THE ONE SWITCH for who may save a trip pack.
 *
 * Who pays for offline maps (every traveller, only paid trips, only agency trips) is a pricing decision
 * the owners have not made. Until they do, everyone may. When they decide, change this function and
 * nothing else: the sheet asks it before offering the download and shows `reason` when it says no.
 * (Likely inputs: tripHasPro(trip) in lib/plans.ts, trip.agency, the user's own plan.)
 */
export interface PackAccess {
  allowed: boolean;
  /** Shown instead of the download button when not allowed. Never a price: prices come from the store. */
  reason?: string;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function packAccess(trip: Pick<Trip, "id" | "plan" | "agency" | "proUntil">, user: Pick<AppUser, "id">): PackAccess {
  return { allowed: true };
}

export function canDownloadPack(trip: Pick<Trip, "id" | "plan" | "agency" | "proUntil">, user: Pick<AppUser, "id">): boolean {
  return packAccess(trip, user).allowed;
}
