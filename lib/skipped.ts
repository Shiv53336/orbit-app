import type { Stop } from "./types";

/**
 * A stop the group left out today (Running late, "Skip it"). It stays in the day, struck through, so that it can be put
 * back. It is saved as done too: an app that doesn't know skipped stops yet then takes it as behind the group, and does
 * not send anyone there. Unticked there, it is a stop like any other again.
 */
export const isSkipped = (s: Pick<Stop, "done" | "skipped">): boolean => !!s.done && !!s.skipped;

/** The stops the group goes to: for km, counts, times and everything else that is worked out from a day */
export const going = <T extends Pick<Stop, "done" | "skipped">>(stops: T[]): T[] => (stops.some(isSkipped) ? stops.filter((s) => !isSkipped(s)) : stops);

/** What to save on a stop for it to be skipped, and for it to be back in the day */
export const SKIP: Partial<Stop> = { done: true, skipped: true };
export const PUT_BACK: Partial<Stop> = { done: false, skipped: undefined };
