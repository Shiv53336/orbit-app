import type { Firestore } from "firebase-admin/firestore";
import { canShareLink, newShareId, parseShared, sameShared, sharedView, type ShareState } from "../../lib/shareLink";
import type { Trip } from "../../lib/types";

/**
 * View-only links, behind the `share` callable and the `shareSync` trigger (share.ts), on an
 * injected Firestore so tests can run them against a fake.
 *
 *   tripShares/{tripId}   -> { id, byUid, at }   the link that is on (the people who run the trip read it)
 *   sharedTrips/{id}      -> SharedTrip          the cleaned copy the link opens (lib/shareLink.ts)
 *
 * Only this code writes either. The copy is always made from the trip as it is on the server,
 * never from what a phone sends.
 */

export type ShareErrorCode = "invalid-argument" | "not-found" | "permission-denied";

export class ShareError extends Error {
  constructor(
    readonly code: ShareErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function tripArg(v: unknown): string {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{4,60}$/.test(v)) throw new ShareError("invalid-argument", "Missing trip");
  return v;
}

export function shareOps(db: Firestore, makeId: () => string = newShareId, now: () => number = Date.now) {
  const trips = () => db.collection("trips");
  const links = () => db.collection("tripShares");
  const copies = () => db.collection("sharedTrips");

  /** Turns the link on. Already on: the same link comes back, with its copy made again. */
  async function on(uid: string, tripId: string): Promise<{ id: string }> {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      if (!snap.exists) throw new ShareError("not-found", "This trip no longer exists");
      const t = snap.data() as Trip;
      if (!canShareLink(t, uid)) throw new ShareError("permission-denied", "Only the people who run this trip can share its plan");
      const current = await tx.get(links().doc(tripId));
      const id = current.exists ? (current.data() as ShareState).id : makeId();
      if (!current.exists) tx.set(links().doc(tripId), { id, byUid: uid, at: now() } satisfies ShareState);
      tx.set(copies().doc(id), sharedView(t, now()));
      return { id };
    });
  }

  /** Turns the link off: the copy is deleted, so the link shows nothing from this moment. */
  async function off(uid: string, tripId: string): Promise<{ ok: true }> {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      const current = await tx.get(links().doc(tripId));
      if (snap.exists && !canShareLink(snap.data() as Trip, uid)) throw new ShareError("permission-denied", "Only the people who run this trip can stop sharing its plan");
      if (!snap.exists && !current.exists) throw new ShareError("not-found", "This trip no longer exists");
      if (!current.exists) return;
      tx.delete(copies().doc((current.data() as ShareState).id));
      tx.delete(current.ref);
    });
    return { ok: true };
  }

  /**
   * The trip changed (or was deleted): make its copy again from the trip as it is now.
   * Reads the trip itself, so two changes arriving out of order still leave the newest plan.
   */
  async function sync(tripId: string): Promise<"none" | "same" | "updated" | "removed"> {
    return db.runTransaction(async (tx) => {
      const current = await tx.get(links().doc(tripId));
      if (!current.exists) return "none";
      const { id } = current.data() as ShareState;
      const snap = await tx.get(trips().doc(tripId));
      if (!snap.exists) {
        tx.delete(copies().doc(id));
        tx.delete(current.ref);
        return "removed";
      }
      const next = sharedView(snap.data() as Trip, now());
      const copy = await tx.get(copies().doc(id));
      const had = copy.exists ? parseShared(copy.data()) : null;
      if (had && sameShared(had, next)) return "same";
      tx.set(copies().doc(id), next);
      return "updated";
    });
  }

  return { on, off, sync };
}

/** Whether a change to a trip could change what its link shows. Lets the trigger skip ticks, payments and the like without a read. */
export function shareAffected(before: Trip | undefined, after: Trip | undefined): boolean {
  if (!before || !after) return true;
  return !sameShared(sharedView(before, 0), sharedView(after, 0));
}
