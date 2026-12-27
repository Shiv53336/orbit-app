import { doc, onSnapshot } from "firebase/firestore";
import { callFunction } from "./cloud";
import { firebaseDb } from "./firebase";
import { canShareLink, firstShare, SHARE_ID, type ShareState } from "./shareLink";
import { listenLocalShare, setLocalShare } from "./shareLocal";
import type { Trip, UserId } from "./types";

/**
 * The organiser's side of a view-only link: is it on, and turning it on and off.
 *
 * With cloud sync the `share` function does the work (functions/src/share.ts) and tripShares/{tripId}
 * says which link is on. Without a server (local mode) it all lives on this device (lib/shareLocal.ts).
 */

const local = () => process.env.NEXT_PUBLIC_REPO_PROVIDER === "local";

/**
 * Follows a trip's link. The callback gets the link that is on, null when it is off, and
 * undefined while that isn't known (no answer from the server yet and nothing saved on this phone).
 */
export function listenShare(tripId: string, cb: (state: ShareState | null | undefined) => void): () => void {
  if (local()) return listenLocalShare(tripId, cb);
  return onSnapshot(
    doc(firebaseDb(), "tripShares", tripId),
    (snap) => {
      const d = snap.data() as ShareState | undefined;
      // Nothing in this phone's own store only means "not seen yet"
      if (!d && snap.metadata.fromCache) return cb(undefined);
      cb(d && SHARE_ID.test(d.id) ? d : null);
    },
    () => cb(undefined),
  );
}

/**
 * The trip's link as it is now, for a message about to go out: the link, or null when it is off, when this
 * person doesn't run the trip (only they can see it), or when the server hasn't said within `ms`.
 */
export function shareNow(trip: Pick<Trip, "id" | "ownerId" | "agency" | "memberUserIds">, uid: UserId | null | undefined, ms = 1200): Promise<ShareState | null> {
  if (!canShareLink(trip, uid)) return Promise.resolve(null);
  return firstShare((cb) => listenShare(trip.id, cb), ms);
}

/** Turns a trip's link on or off. Returns the link's id when it is on. Throws, with a message to show, when it can't. */
export async function setShare(tripId: string, uid: UserId, on: boolean): Promise<string | null> {
  if (local()) return setLocalShare(tripId, uid, on)?.id ?? null;
  const res = await callFunction<{ id?: string }>("share", { op: on ? "on" : "off", tripId }, 20_000);
  return on ? (res.id ?? null) : null;
}
