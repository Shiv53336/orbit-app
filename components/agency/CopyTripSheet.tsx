"use client";

import { useEffect } from "react";
import type { AppUser, Trip, TripAgency } from "@/lib/types";
import { openNewTrip } from "./newtrip/open";

/**
 * The same plan for new dates: the stops, bookings to make, checklists, price, contacts and hotels come along;
 * travellers, tickets and what was paid don't. "Copy as template" on a trip's Manage tab and on a finished trip
 * open New client trip with that trip already picked, so the dates are the first thing asked. Draws nothing
 * itself: the page stands beside the screens (newtrip/open.tsx).
 */
export function CopyTripSheet({ user, stamp, trips, from, onClose }: { user: AppUser; stamp: TripAgency; trips: Trip[]; from?: string; onClose: () => void }) {
  useEffect(() => {
    openNewTrip({ uid: user.id, stamp, trips, start: { copy: trips.some((t) => t.id === from) ? from : trips[0]?.id } });
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
