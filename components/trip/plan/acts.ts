import type { LatLng, Stop, TripDoc } from "@/lib/types";

/**
 * What the Plan's cards can ask for. The object never changes (usePlanSheets), so a card that did not change
 * skips re-rendering; the sheets it opens stand over the ticket, the days, the map and the notes alike.
 */
export interface PlanActs {
  /** Add a stop to a day */
  addStop: (day: number) => void;
  /** The stop's own sheet: Navigate, Mark done and the everyday changes */
  openStop: (stop: Stop, day: number) => void;
  /** All of a stop's details. `pin`: its pin looks wrong, so its place on the map comes first; `timing`: its stay and travel times do */
  editStop: (stop: Stop, day: number, at?: { pin?: boolean; timing?: boolean }) => void;
  viewDoc: (d: TripDoc) => void;
  /** Tick or untick a stop, with Undo. The stop on the ticket tears it. */
  toggleDone: (stop: Stop) => void;
  /** A stop that Running late skipped is in the day again, with Undo */
  putBack: (stop: Stop) => void;
  /** Running late: shift today, or a preview for another day */
  late: (day: number) => void;
  /** The timing check of a day that does not fit */
  fit: (day: number) => void;
  /** Everything else about a day */
  dayMenu: (day: number) => void;
  /** What the plan says for the whole day: warnings, the night stay, leaving late */
  dayNotes: (day: number) => void;
  /** Well-known places around a spot, to tick and add to some days */
  pick: (p: { title: string; at: LatLng; range?: { from: number; to: number } }) => void;
  /** Open a day in the list and bring it into view */
  showDay: (day: number) => void;
  map: (day: number | null) => void;
  /** This day's photos, in the Photos section */
  photos: (day: number) => void;
  importPlan: () => void;
}

export const NO_DOCS: TripDoc[] = [];

export { AUTO_TITLE as DEFAULT_TITLE } from "@/lib/planText";
