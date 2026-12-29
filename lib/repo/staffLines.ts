import type { ChecklistItem, Trip } from "../types";

/**
 * Where a checklist line is kept in the cloud. A line for the agency's own people ("Print rooming list") lies with the
 * trip's payments in trips/{id}/private, which the security rules open only to whoever runs the trip: a server rule
 * can't leave single lines out of a list every member may read. Every other line is in trips/{id}/checklist.
 */
export const staffLineId = (id: string): string => `line-${id}`;

export type LineHome = "shared" | "staff";
/** On a trip that isn't known yet, a line marked for the agency goes to the agency's own place: never by mistake where all can read it. */
export const lineHome = (item: Pick<ChecklistItem, "staff">, trip: Pick<Trip, "agency"> | null): LineHome => (item.staff && (!trip || trip.agency) ? "staff" : "shared");

/** Both places as one list. While a line moves from one to the other it may be in both: the agency's own place wins. */
export function mergeLines(shared: ChecklistItem[], staff: ChecklistItem[]): ChecklistItem[] {
  const own = new Set(staff.map((x) => x.id));
  return [...shared.filter((x) => !own.has(x.id)), ...staff];
}
