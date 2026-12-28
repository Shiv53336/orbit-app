import { forgetBlobUrl } from "./hooks";
import { same } from "./merge";
import { defaultBadge } from "./migrate";
import { currentTrip, UNDO_MS } from "./ops";
import { repo } from "./repo";
import type { Trip, TripBadge } from "./types";

/** What a cover change saves: the badge, and the trip's colours when it is an icon on a colour */
export type CoverPatch = Pick<Trip, "badge"> & { badge: TripBadge } & Partial<Pick<Trip, "theme">>;

const fileOf = (badge: TripBadge | undefined): string | null => (badge?.kind === "photo" ? badge.blobKey : null);

/** Covers let go of, whose file stays until their Undo is over; done at once if the app is closed */
const waiting = new Set<() => Promise<void>>();
if (typeof window !== "undefined") window.addEventListener("pagehide", () => waiting.forEach((drop) => void drop()));

/** Deletes a cover's file, unless the trip shows it (again) by now. */
async function dropFile(tripId: string, key: string | null) {
  if (!key || fileOf((await currentTrip(tripId))?.badge) === key) return;
  await repo()
    .deleteBlob(key)
    .catch(() => undefined);
  forgetBlobUrl(key);
}

/**
 * Changes the trip's cover for everyone. The cover before it keeps its file until the Undo is over: deleted with the
 * change, an uploaded picture was gone for good. Returns the way back: "back" when the earlier cover shows again,
 * "changed" when somebody has picked another one since (theirs stays), "late" when the time for it has passed.
 */
export async function swapCover(trip: Trip, patch: CoverPatch): Promise<() => Promise<"back" | "changed" | "late">> {
  const was: CoverPatch = { badge: trip.badge ?? defaultBadge(trip.theme), ...(patch.theme ? { theme: trip.theme } : {}) };
  await repo().updateTrip(trip.id, patch, trip);
  let settled = false;
  const drop = async () => {
    if (settled) return;
    settled = true;
    waiting.delete(drop);
    if (fileOf(was.badge) !== fileOf(patch.badge)) await dropFile(trip.id, fileOf(was.badge));
  };
  waiting.add(drop);
  setTimeout(() => void drop(), UNDO_MS + 1500);
  return async () => {
    if (settled) return "late";
    const now = await currentTrip(trip.id);
    if (now && !same(now.badge, patch.badge) && !same(now.badge, was.badge)) {
      await drop();
      return "changed";
    }
    if (settled) return "late";
    settled = true;
    waiting.delete(drop);
    // From what was just saved, not from the trip as it was before: only the difference is sent, and from there it is none
    await repo().updateTrip(trip.id, was, { ...trip, ...patch });
    if (fileOf(was.badge) !== fileOf(patch.badge)) await dropFile(trip.id, fileOf(patch.badge));
    return "back";
  };
}
