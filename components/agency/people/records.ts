"use client";

/**
 * Saving what the agency keeps about a traveller, one person at a time and always onto the trip as it is now:
 * several IDs ticked off in a row, each a moment after the last, must not put back what the one before changed.
 */
import { useLayoutEffect, useRef } from "react";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import { stepOf, takeBack, type Step } from "@/lib/takeBack";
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

/** Saves it, and gives back what an Undo has to take back; null when it could not be saved. */
export async function saveRecord(trip: Trip, memberId: string, patch: Partial<TravellerRecord>, name?: string): Promise<Step | null> {
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return null;
  const change: Partial<Trip> = {
    people: { ...trip.people, [memberId]: { ...recordOf(trip, memberId), ...patch } },
    ...(name && name !== member.name ? { members: trip.members.map((m) => (m.id === memberId ? { ...m, name } : m)) } : {}),
  };
  try {
    await repo().updateTrip(trip.id, change, trip);
    return stepOf(trip, change);
  } catch (e) {
    toastError((e as Error).message || "Couldn't save");
    return null;
  }
}

/** The run of an Undo button: takes back these changes and nothing that was done since (lib/takeBack.ts). */
export const undoing = (tripId: string, steps: Step[]) => () => void takeBack(tripId, steps).catch((e: Error) => toastError(e.message || "Couldn't undo that"));
