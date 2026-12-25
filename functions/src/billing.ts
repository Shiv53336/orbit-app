import { HttpsError, onCall } from "firebase-functions/https";
import { onMessagePublished } from "firebase-functions/pubsub";
import { makeLimiter } from "../../lib/invites";
import { BillingError, billingOps } from "./billingOps";
import { db } from "./db";
import { PACKAGE_NAME, PlayError, playApi } from "./play";

/**
 * billing: paid plans (lib/plans.ts). One callable, `op` picks the action:
 *
 *   claimTrip  {tripId, terms, agency?}       before creating a trip: free or Pro; a client trip is free once, then a Big Group Pass
 *   returnFreeTrip {tripId}                   delete a free trip made today, not shared: the free trip comes back
 *   unlockTrip {tripId, big?}                 member: unlock a trip with Pro or a Trip Pass, or with a Big Group Pass
 *   verify     {productId, purchaseToken}     after a Google Play purchase: add a pass or turn on Pro
 */

const limiter = makeLimiter(40, 10 * 60_000);

function str(v: unknown, what: string): string {
  if (typeof v !== "string" || !v.trim() || v.length > 2000) throw new BillingError("invalid-argument", `Missing ${what}`);
  return v.trim();
}

export const billing = onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 30, maxInstances: 5 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first");
  if (limiter.hit(uid)) throw new HttpsError("resource-exhausted", "Too many tries — wait a few minutes");
  const data = (req.data ?? {}) as Record<string, unknown>;
  const ops = billingOps(db(), playApi);
  try {
    switch (data.op) {
      case "claimTrip":
        return await ops.claimTrip(uid, str(data.tripId, "trip"), { terms: Number(data.terms) || 0, agency: data.agency === true });
      case "returnFreeTrip":
        return await ops.returnFreeTrip(uid, str(data.tripId, "trip"));
      case "unlockTrip":
        return await ops.unlockTrip(uid, str(data.tripId, "trip"), data.big === true);
      case "verify":
        return await ops.verifyPurchase(uid, str(data.productId, "product"), str(data.purchaseToken, "purchase"));
      default:
        throw new BillingError("invalid-argument", "Unknown billing action");
    }
  } catch (e) {
    if (e instanceof BillingError) throw new HttpsError(e.code, e.message, e.reason ? { reason: e.reason } : undefined);
    if (e instanceof PlayError) {
      console.error("Google Play", e.status, e.message);
      throw new HttpsError("unavailable", "Couldn't check the purchase with Google Play — try again in a minute");
    }
    throw e;
  }
});

/**
 * Google Play Real-time developer notifications. Play Console → Monetisation setup points at the
 * Pub/Sub topic below (store/BILLING.md); renewals, cancellations and refunds arrive here.
 */
export const playNotifications = onMessagePublished({ topic: process.env.PLAY_RTDN_TOPIC || "play-billing", region: "asia-south1", memory: "256MiB", maxInstances: 3 }, async (event) => {
  let msg: { packageName?: string; testNotification?: unknown };
  try {
    msg = (event.data.message.json ?? {}) as typeof msg;
  } catch {
    return; // not JSON: not from Google Play
  }
  if (msg.testNotification || (msg.packageName && msg.packageName !== PACKAGE_NAME)) return;
  await billingOps(db(), playApi).handleNotification(msg as Parameters<ReturnType<typeof billingOps>["handleNotification"]>[0]);
});
