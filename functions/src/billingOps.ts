import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { accountTag, decideClaim, decideUnlock, FREE_AI_IMPORTS_PER_TRIP, PRODUCTS, proUntilFrom, tripHasPro, type Entitlement, type TripPlan } from "../../lib/plans";
import type { PlayApi } from "./play";

/**
 * The actions behind the `billing` callable (billing.ts) and the Google Play notifications, on an
 * injected Firestore and Play client so tests can run them against fakes. Throws BillingError;
 * the callable turns it into an HttpsError with the same code.
 *
 * Server-only collections (the security rules let no phone write them):
 *   entitlements/{uid}        what the person has: free trip used, Trip Passes left, Pro until
 *   tripSlots/{tripId}        a trip id the person may create, and with which plan
 *   purchases/{tokenHash}     each Trip Pass purchase, so one purchase is counted once
 *   subscriptions/{tokenHash} which account a Pro subscription belongs to
 *   tripUsage/{tripId}        AI imports used by a free trip
 */

export type BillingErrorCode = "invalid-argument" | "not-found" | "permission-denied" | "failed-precondition" | "unavailable";

export class BillingError extends Error {
  constructor(
    readonly code: BillingErrorCode,
    message: string,
    readonly reason?: "payment-required" | "pro-required" | "pending",
  ) {
    super(message);
  }
}

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

interface TripLike {
  memberUserIds?: string[];
  plan?: TripPlan;
}

export function billingOps(db: Firestore, play: PlayApi, now: () => number = Date.now) {
  const entRef = (uid: string) => db.collection("entitlements").doc(uid);
  const slotRef = (tripId: string) => db.collection("tripSlots").doc(tripId);
  const tripRef = (tripId: string) => db.collection("trips").doc(tripId);

  async function memberTrip(uid: string, tripId: string): Promise<TripLike> {
    const snap = await tripRef(tripId).get();
    const trip = snap.data() as TripLike | undefined;
    if (!snap.exists || !trip) throw new BillingError("not-found", "That trip doesn't exist anymore");
    if (!trip.memberUserIds?.includes(uid)) throw new BillingError("permission-denied", "You're not in this trip");
    return trip;
  }

  async function checkAccount(uid: string, tag: string | undefined) {
    if (tag && tag !== (await accountTag(uid))) throw new BillingError("permission-denied", "This purchase belongs to another Orbit account");
  }

  return {
    /**
     * Before a new trip is saved: reserves its id with the plan it gets (Pro, the free first
     * trip, or a Trip Pass). Calling again for the same trip returns the same plan.
     */
    async claimTrip(uid: string, tripId: string): Promise<{ plan: TripPlan }> {
      return db.runTransaction(async (tx) => {
        const slot = await tx.get(slotRef(tripId));
        if (slot.exists) {
          const s = slot.data() as { uid: string; plan: TripPlan };
          if (s.uid !== uid) throw new BillingError("permission-denied", "That trip id is taken");
          return { plan: s.plan };
        }
        const trip = await tx.get(tripRef(tripId));
        if (trip.exists) throw new BillingError("failed-precondition", "That trip already exists");
        const ent = await tx.get(entRef(uid));
        const decision = decideClaim(ent.data() as Entitlement | undefined, now());
        if (!decision.ok) throw new BillingError("failed-precondition", "Your free trip is used. Get a Trip Pass or Orbit Pro to create another.", "payment-required");
        tx.set(slotRef(tripId), { uid, plan: decision.plan, at: now() });
        tx.set(entRef(uid), { ...decision.next, updatedAt: now() }, { merge: true });
        return { plan: decision.plan };
      });
    },

    /** Gives a free trip the Pro features, with Pro or one Trip Pass. Any member can do it. */
    async unlockTrip(uid: string, tripId: string): Promise<{ plan: TripPlan }> {
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(tripRef(tripId));
        const trip = snap.data() as TripLike | undefined;
        if (!snap.exists || !trip) throw new BillingError("not-found", "That trip doesn't exist anymore");
        if (!trip.memberUserIds?.includes(uid)) throw new BillingError("permission-denied", "You're not in this trip");
        if (tripHasPro(trip)) return { plan: trip.plan ?? "pro" };
        const ent = await tx.get(entRef(uid));
        const decision = decideUnlock(ent.data() as Entitlement | undefined, now());
        if (!decision.ok) throw new BillingError("failed-precondition", "Get a Trip Pass or Orbit Pro to unlock this trip.", "payment-required");
        tx.update(tripRef(tripId), { plan: decision.plan });
        tx.set(entRef(uid), { ...decision.next, updatedAt: now() }, { merge: true });
        return { plan: decision.plan };
      });
    },

    /** Checks a Google Play purchase with Google, then adds a Trip Pass or turns on Pro. */
    async verifyPurchase(uid: string, productId: string, token: string): Promise<{ entitlement: Entitlement }> {
      const hash = tokenHash(token);
      if (productId === PRODUCTS.tripPass) {
        const p = await play.getProduct(productId, token);
        if (p.purchaseState === 2) throw new BillingError("failed-precondition", "The payment is still pending with Google Play", "pending");
        if (p.purchaseState !== 0) throw new BillingError("failed-precondition", "Google Play says this purchase was cancelled");
        await checkAccount(uid, p.obfuscatedExternalAccountId);
        const qty = Math.max(1, Math.floor(p.quantity ?? 1));
        const entitlement = await db.runTransaction(async (tx) => {
          const rec = await tx.get(db.collection("purchases").doc(hash));
          const ent = ((await tx.get(entRef(uid))).data() ?? {}) as Entitlement;
          if (rec.exists) {
            if ((rec.data() as { uid: string }).uid !== uid) throw new BillingError("permission-denied", "This purchase belongs to another Orbit account");
            return ent;
          }
          const next = { ...ent, passCredits: Math.max(0, ent.passCredits ?? 0) + qty, updatedAt: now() };
          tx.set(db.collection("purchases").doc(hash), { uid, productId, orderId: p.orderId ?? null, quantity: qty, at: now() });
          tx.set(entRef(uid), next, { merge: true });
          return next;
        });
        // Unacknowledged purchases are refunded by Google after 3 days. The app also consumes it.
        if (p.acknowledgementState === 0) await play.acknowledgeProduct(productId, token).catch(() => undefined);
        return { entitlement };
      }

      if (productId === PRODUCTS.pro) {
        const s = await play.getSubscription(token);
        await checkAccount(uid, s.externalAccountIdentifiers?.obfuscatedExternalAccountId);
        const item = s.lineItems?.find((l) => l.productId === PRODUCTS.pro) ?? s.lineItems?.[0];
        const expiry = item?.expiryTime ? Date.parse(item.expiryTime) : 0;
        const until = proUntilFrom(s.subscriptionState, expiry, now());
        if (s.subscriptionState === "SUBSCRIPTION_STATE_PENDING") throw new BillingError("failed-precondition", "The payment is still pending with Google Play", "pending");
        const basePlan = item?.offerDetails?.basePlanId === "yearly" ? "yearly" : "monthly";
        const entitlement = await db.runTransaction(async (tx) => {
          const subRef = db.collection("subscriptions").doc(hash);
          const sub = await tx.get(subRef);
          if (sub.exists && (sub.data() as { uid: string }).uid !== uid) throw new BillingError("permission-denied", "This subscription belongs to another Orbit account");
          const ent = ((await tx.get(entRef(uid))).data() ?? {}) as Entitlement;
          const next: Entitlement = { ...ent, updatedAt: now() };
          if (until > (ent.proUntil ?? 0)) Object.assign(next, { proUntil: until, proPlan: basePlan });
          tx.set(subRef, { uid, productId, basePlan, state: s.subscriptionState ?? null, expiry, linked: s.linkedPurchaseToken ? tokenHash(s.linkedPurchaseToken) : null, at: now() });
          tx.set(entRef(uid), next, { merge: true });
          return next;
        });
        if (until && s.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING") await play.acknowledgeSubscription(PRODUCTS.pro, token).catch(() => undefined);
        return { entitlement };
      }
      throw new BillingError("invalid-argument", "Unknown product");
    },

    /** A Real-time developer notification from Google Play (Pub/Sub). Keeps Pro in step with renewals and cancellations. */
    async handleNotification(message: {
      subscriptionNotification?: { purchaseToken?: string };
      voidedPurchaseNotification?: { purchaseToken?: string; productType?: number };
    }): Promise<void> {
      const sub = message.subscriptionNotification?.purchaseToken;
      if (sub) {
        const s = await play.getSubscription(sub);
        const hash = tokenHash(sub);
        const subRef = db.collection("subscriptions").doc(hash);
        let owner = (await subRef.get()).data() as { uid?: string } | undefined;
        // An upgrade or resubscribe has a new token linked to the old one
        if (!owner?.uid && s.linkedPurchaseToken) owner = (await db.collection("subscriptions").doc(tokenHash(s.linkedPurchaseToken)).get()).data() as { uid?: string } | undefined;
        const uid = owner?.uid;
        if (!uid) return; // the app hasn't reported it yet; verifyPurchase will
        const item = s.lineItems?.find((l) => l.productId === PRODUCTS.pro) ?? s.lineItems?.[0];
        const expiry = item?.expiryTime ? Date.parse(item.expiryTime) : 0;
        const until = proUntilFrom(s.subscriptionState, expiry, now());
        await subRef.set({ uid, productId: PRODUCTS.pro, state: s.subscriptionState ?? null, expiry, at: now() }, { merge: true });
        await entRef(uid).set({ proUntil: until, proPlan: until ? (item?.offerDetails?.basePlanId === "yearly" ? "yearly" : "monthly") : null, updatedAt: now() }, { merge: true });
        return;
      }
      const voided = message.voidedPurchaseNotification?.purchaseToken;
      if (voided) {
        const recRef = db.collection("purchases").doc(tokenHash(voided));
        await db.runTransaction(async (tx) => {
          const rec = await tx.get(recRef);
          const data = rec.data() as { uid: string; quantity?: number; voided?: boolean } | undefined;
          if (!data || data.voided) return;
          const ent = ((await tx.get(entRef(data.uid))).data() ?? {}) as Entitlement;
          // Take back the passes if they're still unused; a trip already made keeps its plan.
          tx.set(entRef(data.uid), { passCredits: Math.max(0, (ent.passCredits ?? 0) - (data.quantity ?? 1)), updatedAt: now() }, { merge: true });
          tx.update(recRef, { voided: true });
        });
      }
    },

    /** AI import in a trip: free trips get FREE_AI_IMPORTS_PER_TRIP, then need Pro. Counts one when allowed. */
    async takeAiImport(uid: string, tripId: string): Promise<boolean> {
      const trip = await memberTrip(uid, tripId);
      if (tripHasPro(trip)) return true;
      const ref = db.collection("tripUsage").doc(tripId);
      return db.runTransaction(async (tx) => {
        const used = Number(((await tx.get(ref)).data() as { aiImports?: number } | undefined)?.aiImports ?? 0);
        if (used >= FREE_AI_IMPORTS_PER_TRIP) return false;
        tx.set(ref, { aiImports: used + 1, updatedAt: now() }, { merge: true });
        return true;
      });
    },

    /** Does this trip have the Pro features (for AI Running late advice)? */
    async tripIsPro(uid: string, tripId: string): Promise<boolean> {
      return tripHasPro(await memberTrip(uid, tripId));
    },
  };
}
