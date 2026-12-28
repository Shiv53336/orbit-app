import { onDocumentWritten } from "firebase-functions/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import { makeLimiter } from "../../lib/invites";
import type { Trip } from "../../lib/types";
import { db } from "./db";
import { shareAffected, ShareError, shareOps, tripArg } from "./shareOps";

/**
 * share: a view-only link to a trip's plan, for the people who run the trip.
 *
 *   on  {tripId}   turns the link on and returns its id (the same one if it is already on)
 *   off {tripId}   turns it off; the link shows nothing from then on, and "on" makes a new one
 *
 * What the link shows is a cleaned copy (lib/shareLink.ts sharedView): the plan, with no names,
 * numbers, money, photos or tickets. Anyone holding the link reads that copy straight from
 * Firestore (firebase/firestore.rules: sharedTrips), so this function is not called to view it.
 */

const changes = makeLimiter(30, 10 * 60_000);

export const share = onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 30, maxInstances: 5 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to share a trip's plan");
  const data = (req.data ?? {}) as Record<string, unknown>;
  if (changes.hit(uid)) throw new HttpsError("resource-exhausted", "Too many changes — wait a few minutes");
  const ops = shareOps(db());
  try {
    if (data.op === "on") return await ops.on(uid, tripArg(data.tripId));
    if (data.op === "off") return await ops.off(uid, tripArg(data.tripId));
    throw new ShareError("invalid-argument", "Unknown share action");
  } catch (e) {
    if (e instanceof ShareError) throw new HttpsError(e.code, e.message);
    throw e;
  }
});

/** Keeps a shared plan's copy in step with its trip, and removes it with the trip. */
export const shareSync = onDocumentWritten({ region: "asia-south1", memory: "256MiB", maxInstances: 5, document: "trips/{tripId}" }, async (event) => {
  const before = event.data?.before.data() as Trip | undefined;
  const after = event.data?.after.data() as Trip | undefined;
  if (!shareAffected(before, after)) return;
  await shareOps(db()).sync(event.params.tripId);
});
