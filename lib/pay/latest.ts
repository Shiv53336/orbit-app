/**
 * The payments of each trip as they stand now on this phone: what was last saved from it, or what has come in since.
 *
 * Saving writes only what changed (lib/agencyPrivate.ts payChange), so a change has to be worked out against the
 * record as it is, not as it was when a sheet was opened. "Undo" is tapped after its sheet has closed: set against
 * the sheet's own old copy it read as no change at all, and nothing was written.
 */
import type { TripPay } from "../types";

interface Known {
  /** The last copy the trip came with */
  seen: TripPay | null;
  now: TripPay | null;
}

const known = new Map<string, Known>();

/** The trip came with these payments. The same copy again says nothing new: a screen can draw once more before a save has gone round. */
export function sawPay(tripId: string, pay: TripPay | null): void {
  const k = known.get(tripId);
  if (!k || k.seen !== pay) known.set(tripId, { seen: pay, now: pay });
}

/** What was just saved from this phone. */
export function savedPay(tripId: string, pay: TripPay): void {
  known.set(tripId, { seen: known.get(tripId)?.seen ?? null, now: pay });
}

/** Saving it did not work: back to what the trip came with. */
export function lostPay(tripId: string, pay: TripPay): void {
  const k = known.get(tripId);
  if (k && k.now === pay) known.set(tripId, { ...k, now: k.seen });
}

export function latestPay(tripId: string): TripPay | null {
  return known.get(tripId)?.now ?? null;
}
