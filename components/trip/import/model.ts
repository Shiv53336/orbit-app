import type { DraftStop } from "@/lib/import/draft";
import type { CheckedStop } from "@/lib/import/review";
import type { TripDoc } from "@/lib/types";

/** What was handed over to be read. Several photos are the pages of one plan. */
export type Source = { kind: "pdf"; file: Blob; name: string; doc?: TripDoc } | { kind: "image"; files: Blob[]; name: string } | { kind: "text"; text: string };
export type PdfSource = Extract<Source, { kind: "pdf" }>;

export type PinState = "looking" | "found" | "none" | "offline" | "later";

/** A stop that was read, while it is being checked */
export interface ReviewStop extends DraftStop, CheckedStop {
  placeEn?: string;
  /** Somebody has opened it: it no longer asks for a look */
  seen?: boolean;
  /** later: the time for looking here was up; Orbit goes on once the stop is in the plan */
  pin: PinState;
  /** Only this town was found: the pin stands on it */
  town?: string;
}

/** What went wrong, and what can still be done with the file */
export interface Trouble {
  message: string;
  /** A PDF that can wait in the Vault until it can be read */
  saveable?: PdfSource;
  /** A photo, a PDF or text: what to try again with */
  kind?: Source["kind"];
  /**
   * It is not about this file: Orbit's AI can't be asked. "today": not again today (the day's imports are used, or
   * it is switched off); "soon": worth another try (busy, or no connection).
   */
  wait?: "today" | "soon";
}

/** Why a stop asks for a look, or null. */
export function askFor(s: ReviewStop): string | null {
  // It can't go in without one, looked at or not
  if (!s.place.trim()) return "It needs a name to go in. Tap to give it one";
  if (s.seen) return null;
  if (s.noTime) return s.pin === "none" ? "No time or place found. Tap to check" : "No time in the plan. Tap to set one";
  if (s.estimated) return s.pin === "none" ? "No time or place found. Tap to check" : "No time given, so Orbit picked one";
  return null;
}

/** At most this much of a plan's text is shown with its lines marked */
export const MAX_LINES = 400;
