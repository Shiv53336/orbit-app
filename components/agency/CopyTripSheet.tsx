"use client";

import type { AppUser, Trip, TripAgency } from "@/lib/types";
import { NewClientTrip } from "./newtrip/NewClientTrip";

/**
 * The same plan for new dates: the stops, bookings to make, checklists, price, contacts and hotels come along;
 * travellers, tickets and what was paid don't. "Copy as template" on a trip's Manage tab and on a finished trip
 * open New client trip with that trip already picked, so the dates are the first thing asked.
 */
export function CopyTripSheet({ user, stamp, trips, from, onClose }: { user: AppUser; stamp: TripAgency; trips: Trip[]; from?: string; onClose: () => void }) {
  const start = { copy: trips.some((t) => t.id === from) ? from : trips[0]?.id };
  return <NewClientTrip user={user} stamp={stamp} trips={trips} start={start} onClose={onClose} />;
}
