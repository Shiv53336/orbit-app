/**
 * Undo for a change to a trip. It takes back what that one change did and nothing else: whatever was done since,
 * by this person or by someone else, stays. So an undo is worked out on the trip as it is now, never by writing
 * back the trip as it was: that would also throw away the room given to the next person a second later.
 */
import { applyChange, same } from "./merge";
import { currentTrip } from "./ops";
import { EMPTY_RECORD } from "./people";
import { repo } from "./repo";
import type { Trip } from "./types";

/** One change that was saved: the parts of the trip it touched, as they were and as they became */
export interface Step {
  before: Partial<Trip>;
  after: Partial<Trip>;
}

export function stepOf(trip: Trip, patch: Partial<Trip>): Step {
  return { before: Object.fromEntries((Object.keys(patch) as (keyof Trip)[]).map((k) => [k, trip[k]])), after: patch };
}

/** What to save on `now` so that these changes, the last one first, are undone. */
export function takenBack(now: Trip, steps: Step[]): Partial<Trip> {
  let trip = now;
  const out: Partial<Trip> = {};
  for (const { before, after } of [...steps].reverse()) {
    const { people: peopleWere, ...was } = before;
    const { people: peopleAre, ...is } = after;
    const patch = applyChange({ before: is, after: was }, trip);
    if (peopleAre) {
      // Records are kept per person and per field, and a record once made is emptied, not deleted (lib/agencyPrivate.ts)
      const people = { ...trip.people };
      for (const [id, made] of Object.entries(peopleAre)) {
        const old = { ...EMPTY_RECORD, ...peopleWere?.[id] };
        if (same(peopleWere?.[id], made)) continue;
        const cur = { ...EMPTY_RECORD, ...(trip.people?.[id] ?? made) };
        const mine = (k: keyof typeof cur) => cur[k] === made[k] && made[k] !== old[k];
        people[id] = { ...cur, ...Object.fromEntries((Object.keys(cur) as (keyof typeof cur)[]).filter(mine).map((k) => [k, old[k]])) };
      }
      patch.people = people;
    }
    // A list the trip did not have before is empty again, not missing: a change that waits for a signal is kept as
    // text on the phone, where a missing field is lost and the hotel would stay
    for (const k of Object.keys(patch) as (keyof Trip)[]) if (patch[k] === undefined && Array.isArray(is[k as keyof typeof is])) Object.assign(patch, { [k]: [] });
    Object.assign(out, patch);
    trip = { ...trip, ...patch };
  }
  return out;
}

export async function takeBack(tripId: string, steps: Step[]): Promise<void> {
  const now = await currentTrip(tripId);
  if (!now) throw new Error("This trip is no longer here");
  await repo().updateTrip(tripId, takenBack(now, steps), now);
}
