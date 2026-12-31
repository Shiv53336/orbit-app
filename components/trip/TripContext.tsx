"use client";

import { memberNow } from "@/lib/money";
import { createContext, useContext } from "react";
import type { PinSearch } from "./usePinSearch";
import type { AppUser, Booking, ChecklistItem, Expense, Member, Payment, Photo, Trip, TripDoc } from "@/lib/types";

export interface TripData {
  trip: Trip;
  user: AppUser;
  /** The signed-in user's member record in THIS trip */
  me: Member;
  isOwner: boolean;
  /** May change the plan: everyone on a friends' trip, only the agency and its tour leaders on an agency trip */
  canEdit: boolean;
  photos: Photo[];
  /** How many photos the trip shares: also those of people this person has hidden, which count against its room */
  photoCount: number;
  expenses: Expense[];
  /** The expenses are still on their way: nothing is known about them yet */
  expensesLoading?: boolean;
  payments: Payment[];
  /** Shared docs + this user's private ones (others' private docs never reach the UI) */
  docs: TripDoc[];
  bookings: Booking[];
  checklist: ChecklistItem[];
  /** Road routes being fetched in the background */
  roadsBusy?: boolean;
  /** The days whose roads are on their way (useRoadRoutes.ts): their distances are left out till then */
  roadsComing: ReadonlySet<number>;
  /** Stops whose place on the map is still being looked for (usePinSearch.ts) */
  pinSearch?: PinSearch | null;
  pendingRequests: number;
  openSettings: () => void;
}

const Ctx = createContext<TripData | null>(null);

export const TripProvider = Ctx.Provider;

export function useTripData(): TripData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTripData must be used inside <TripProvider>");
  return v;
}

export function memberName(trip: Trip, id: string): string {
  // Also the person who had this id as a name on the list before being linked to their account
  return memberNow(trip.members, id)?.name ?? "Former member";
}
