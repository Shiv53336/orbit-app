import { guests } from "./agency";
import { repo } from "./repo";
import type { ChecklistItem, Trip, UserId } from "./types";

/**
 * Whose a checklist line is, and whose tick counts. On a trip with friends the list is one list for everyone. On an
 * agency trip forty strangers share it, so each person ticks it for themselves; the agency can keep jobs to itself
 * ("Print rooming list"), and what a traveller adds is theirs alone.
 */
type TripLike = Pick<Trip, "id" | "agency" | "ownerId" | "members">;

/** Added by one of the clients, not by the agency or its tour leaders */
const byGuest = (trip: TripLike, item: Pick<ChecklistItem, "createdBy">) => guests(trip).some((m) => m.userId === item.createdBy);

/** Each person ticks this one for themselves */
export const tickedApart = (trip: TripLike, item: Pick<ChecklistItem, "createdBy" | "staff">): boolean => !!trip.agency && !item.staff && !byGuest(trip, item);

/** The lines this person sees, each with their own tick in `done`. `runs`: they run the trip. */
export function linesFor(trip: TripLike, items: ChecklistItem[], uid: UserId, runs: boolean): ChecklistItem[] {
  if (!trip.agency) return items;
  return items.flatMap((item) => {
    if (byGuest(trip, item)) return item.createdBy === uid ? [item] : [];
    if (item.staff) return runs ? [item] : [];
    // Ticked by the agency before each person had a tick of their own: that was the agency's
    return [{ ...item, done: item.doneBy ? item.doneBy.includes(uid) : runs && item.done }];
  });
}

/** Whether this person may change its words or take it off: anything on a trip with friends, their own on an agency's. */
export const mayChangeLine = (trip: TripLike, item: Pick<ChecklistItem, "createdBy">, uid: UserId, runs: boolean): boolean => !trip.agency || runs || item.createdBy === uid;

export function tickLine(trip: TripLike, item: Pick<ChecklistItem, "id" | "createdBy" | "staff">, uid: UserId, done: boolean): Promise<void> {
  return tickedApart(trip, item) ? repo().setTick(trip.id, item.id, uid, done) : repo().update(trip.id, "checklist", item.id, { done });
}

/** "Done by 12 of 40": how many of the clients have ticked it, for whoever runs the trip. "" where one tick is for all. */
export function doneByWords(trip: TripLike, item: ChecklistItem): string {
  if (!tickedApart(trip, item)) return "";
  const all = guests(trip);
  const n = all.filter((m) => m.userId && item.doneBy?.includes(m.userId)).length;
  return all.length ? `Done by ${n} of ${all.length}` : "";
}

/** A line as it is saved again after an Undo: `done` on an agency's line is this person's view of it, not the line's own. */
export const lineToSave = (trip: TripLike, item: ChecklistItem): ChecklistItem => (tickedApart(trip, item) ? { ...item, done: false } : item);
