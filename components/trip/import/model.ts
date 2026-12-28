import type { DraftStop } from "@/lib/import/draft";
import type { LatLng, TripDoc } from "@/lib/types";

/** What was handed over to be read. Several photos are the pages of one plan. */
export type Source = { kind: "pdf"; file: Blob; name: string; doc?: TripDoc } | { kind: "image"; files: Blob[]; name: string } | { kind: "text"; text: string };
export type PdfSource = Extract<Source, { kind: "pdf" }>;

export type PinState = "looking" | "found" | "none" | "offline";

/** A stop that was read, while it is being checked */
export interface ReviewStop extends DraftStop {
  key: string;
  /** Its day in the plan that was read (index into draft.days) */
  dayIdx: number;
  /** Moved by hand to this day of the trip */
  onDay?: number;
  included: boolean;
  /** Somebody has opened it: it no longer asks for a look */
  seen?: boolean;
  coords: LatLng | null;
  pin: PinState;
}

/** What went wrong, and what can still be done with the file */
export interface Trouble {
  message: string;
  /** A PDF that can wait in the Vault until it can be read */
  saveable?: PdfSource;
  /** A photo, a PDF or text: what to try again with */
  kind?: Source["kind"];
}

/** Why a stop asks for a look, or null. */
export function askFor(s: ReviewStop): string | null {
  if (s.seen) return null;
  if (s.noTime) return s.pin === "none" ? "No time or place found. Tap to check" : "No time in the plan. Tap to set one";
  if (s.estimated) return s.pin === "none" ? "No time or place found. Tap to check" : "No time given, so Orbit picked one";
  return null;
}

/** At most this much of a plan's text is shown with its lines marked */
export const MAX_LINES = 400;
