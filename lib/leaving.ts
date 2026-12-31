/**
 * How something laid over the app goes away (components/ui/leave.ts). React takes it off the page at once, so a
 * picture of it is left behind for a moment to show the leaving. This decides where that picture goes and what it does.
 */

/** The way it came in: from the right edge, up from the bottom, or a fade with a small rise */
export type LeaveWay = "right" | "down" | "fade";

export interface LeaveCase {
  /** A full page (Profile, Travellers), not a sheet or a question over a dimmed screen */
  page: boolean;
  way: LeaveWay;
  /** Less motion is on */
  reduced: boolean;
  /** A trip's photo is growing into its page (or back) at this moment: that is the movement to watch */
  morph: boolean;
  /** A wide window, where pages and sheets stand in the middle */
  wide: boolean;
  /** Another page or sheet it was opened over is still there */
  under: boolean;
  /** What was opened in the same moment */
  next: "page" | "sheet" | null;
}

export interface LeavePlan {
  /** In front of what is still open, or behind whatever opens next */
  above: boolean;
  /** "still": it stands where it was until the next page has covered it */
  move: LeaveWay | "still";
}

/** Null: it is simply gone, with nothing to show. */
export function leavePlan({ page, way, reduced, morph, wide, under, next }: LeaveCase): LeavePlan | null {
  if (reduced || morph) return null;
  // It would have to stand between the two, and only the new one is worth watching
  if (under && next) return null;
  // One page straight after another: the second arrives over the first, and the screen behind never flashes through
  if (page && next === "page") return { above: false, move: "still" };
  return { above: under, move: wide ? "fade" : way };
}
