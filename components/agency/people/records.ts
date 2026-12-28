"use client";

/**
 * Saving what the agency keeps about a traveller, one person at a time and always onto the trip as it is now:
 * several IDs ticked off in a row, each a moment after the last, must not put back what the one before changed.
 */
import { useLayoutEffect, useRef } from "react";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { TravellerRecord, Trip } from "@/lib/types";
import { toastError } from "../../ui/Toast";

/** The latest trip, for a button that acts a moment after it was drawn (an Undo, a row sliding away). */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

export function saveRecord(trip: Trip, memberId: string, patch: Partial<TravellerRecord>, name?: string): Promise<void> {
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return Promise.resolve();
  return repo()
    .updateTrip(
      trip.id,
      {
        people: { ...trip.people, [memberId]: { ...recordOf(trip, memberId), ...patch } },
        ...(name && name !== member.name ? { members: trip.members.map((m) => (m.id === memberId ? { ...m, name } : m)) } : {}),
      },
      trip,
    )
    .catch((e: Error) => toastError(e.message || "Couldn't save"));
}
