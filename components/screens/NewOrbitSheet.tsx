"use client";

import type { AppUser, BadgeColor, BadgeIcon, Photo, Trip, TripAgency } from "@/lib/types";
import { EditCoverSheet } from "./newtrip/EditCoverSheet";
import { NewTripFlow } from "./newtrip/NewTripFlow";

export { JoinOrbitSheet } from "./newtrip/JoinSheet";

/** A suggested trip that New trip starts from; nothing is created until the person taps Create trip. */
export type TripDraft = {
  name: string;
  start: string;
  end: string;
  icon: BadgeIcon;
  color: BadgeColor;
  hint?: string;
  /** Said with the dates while `start` and `end` are still the ones suggested here */
  datesHint?: string;
  /** Names to put on the new trip: the last trip's group */
  travelers?: string[];
  /** A place somebody has typed already ("Where to?" on an empty Home): it is on the ticket when New trip opens */
  place?: string;
};

/**
 * "New trip", or the cover of a trip that exists: New trip is three steps (newtrip/NewTripFlow.tsx), the cover a
 * sheet (newtrip/EditCoverSheet.tsx).
 */
export function OrbitEditorSheet({
  user,
  trip,
  photos = [],
  draft,
  agency,
  thenImport = false,
  onImport,
  onClose,
}: {
  user: AppUser;
  trip?: Trip;
  photos?: Photo[];
  draft?: TripDraft;
  /** An agency creating a trip for its clients */
  agency?: TripAgency;
  /** Open "Import a plan" as soon as the new trip opens */
  thenImport?: boolean;
  /** "Got a plan already?" in the first step: skips the rest, and takes the name and dates from the plan */
  onImport?: () => void;
  onClose: () => void;
}) {
  if (trip) return <EditCoverSheet trip={trip} photos={photos} onClose={onClose} />;
  return <NewTripFlow user={user} draft={draft} agency={agency} thenImport={thenImport} onImport={onImport} onClose={onClose} />;
}
