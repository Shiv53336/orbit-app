import type { Repository } from "./repo/types";
import type { Trip, UserId } from "./types";

/** The stand-in name of a trip that "Import a plan" on Home makes, until the plan gives it its own */
export const IMPORT_NAME = "My trip";

/**
 * True for a trip that was made only to import into and still is as it was made: one empty day, nobody else on it.
 * One that a Trip Pass was spent on is kept: the pass would be gone for nothing.
 */
export function isLeftover(trip: Pick<Trip, "name" | "days" | "ownerId" | "members" | "joinRequests" | "plan" | "agency">, uid: UserId): boolean {
  return trip.name === IMPORT_NAME && trip.ownerId === uid && trip.plan !== "pass" && !trip.agency && trip.days.length === 1 && !trip.days[0].stops.length && trip.members.length === 1 && !trip.joinRequests?.length;
}

/**
 * Deletes such a trip, but only on the server's own word that it is still empty: what this phone holds can be old.
 * "kept" when there is something in it, "unknown" when nobody could say in time; then nothing is touched.
 */
export async function removeLeftover(repo: Pick<Repository, "tripIfBare" | "deleteTrip">, tripId: string, uid: UserId, patience = 8000): Promise<"gone" | "kept" | "unknown"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("no answer")), patience)));
    const trip = await Promise.race([repo.tripIfBare(tripId), late]);
    if (!trip || !isLeftover(trip, uid)) return "kept";
    await repo.deleteTrip(tripId);
    return "gone";
  } catch {
    return "unknown";
  } finally {
    clearTimeout(timer);
  }
}
