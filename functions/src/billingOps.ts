import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { accountTag, decideBig, decideClaim, decideNewTrip, decideUnlock, keepUntilFrom, OLD_APPS_UNTIL, TERMS, FREE_AI_IMPORTS_PER_TRIP, FREE_TRIP_RETURN_MS, PRODUCTS, proUntilFrom, tripHasPro, type Entitlement, type TripPlan } from "../../lib/plans";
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
  ownerId?: string;
  memberUserIds?: string[];
  plan?: TripPlan;
  proUntil?: number;
  /** Who unlocked it with their Pro, when that wasn't the creator */
  proBy?: string;
  terms?: number;
  big?: boolean;
  keepUntil?: number;
  startDate?: string;
  days?: unknown[];
}

/** What a trip gets: its plan and, for a Pro trip, how long the creator's Pro runs. */
export interface TripGrant {
  plan: TripPlan;
  proUntil?: number;
  terms?: number;
  big?: boolean;
}

/** The end of a trip's last day (UTC), or now when its dates don't read. */
export function tripEndMs(trip: { startDate?: string; days?: unknown[] }, now: number): number {
  const start = Date.parse(`${trip.startDate}T00:00:00Z`);
  return Number.isFinite(start) ? start + Math.max(1, trip.days?.length ?? 1) * 86_400_000 : now;
}

const isBigProduct = (id: string | undefined) => id === PRODUCTS.bigGroup;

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

  /**
   * A purchase belongs to the Orbit account it was made from: Google Play keeps the account's tag with it.
   * One with no tag is from an app version that did not send it; those are taken until older versions stop
   * working (OLD_APPS_UNTIL). After that a purchase nobody can be shown to have made is refused, or the
   * first account to report a token would still get it.
   */
  async function checkAccount(uid: string, tag: string | undefined, record: FirebaseFirestore.DocumentReference) {
    if (!tag) {
      // Already on this person's books (bought before tags were sent): theirs, as it was
      if (((await record.get()).data() as { uid?: string } | undefined)?.uid === uid) return;
      if (now() >= OLD_APPS_UNTIL) throw new BillingError("permission-denied", "This purchase isn't tied to an Orbit account. Update Orbit and tap Restore purchases.");
      return;
    }
    if (tag !== (await accountTag(uid))) throw new BillingError("permission-denied", "This purchase belongs to another Orbit account");
  }

  const grant = (plan: TripPlan, ent: Entitlement): TripGrant => (plan === "pro" && ent.proUntil ? { plan, proUntil: ent.proUntil } : { plan });

  /** The person's Pro was renewed or ended: the trips they made with it follow. */
  async function syncProTrips(uid: string, until: number) {
    const [created, unlocked] = await Promise.all([db.collection("trips").where("ownerId", "==", uid).get(), db.collection("trips").where("proBy", "==", uid).get()]);
    const refs = new Map(
      [...created.docs, ...unlocked.docs]
        .filter((d) => {
          const t = d.data() as TripLike;
          return t.plan === "pro" && (t.proBy ?? uid) === uid && t.proUntil !== until;
        })
        .map((d) => [d.id, d.ref] as const),
    );
    await Promise.all([...refs.values()].map((ref) => ref.update({ proUntil: until })));
  }

  return {
    /**
     * Before a new trip is saved: reserves its id with the plan it gets. Calling again for the same
     * trip returns the same plan. An app that doesn't send `terms` is an older version: it gets the
     * old deal (one free trip, then a pass) until OLD_APPS_UNTIL.
     */
    async claimTrip(uid: string, tripId: string, opts: { terms?: number; agency?: boolean } = {}): Promise<TripGrant> {
      const current = (opts.terms ?? 0) >= TERMS;
      if (!current && now() >= OLD_APPS_UNTIL) throw new BillingError("failed-precondition", "Update Orbit to create a trip");
      return db.runTransaction(async (tx) => {
        const slot = await tx.get(slotRef(tripId));
        if (slot.exists) {
          const s = slot.data() as { uid: string } & TripGrant;
          if (s.uid !== uid) throw new BillingError("permission-denied", "That trip id is taken");
          return { plan: s.plan, ...(s.proUntil ? { proUntil: s.proUntil } : {}), ...(s.terms ? { terms: s.terms } : {}), ...(s.big ? { big: true } : {}) };
        }
        const trip = await tx.get(tripRef(tripId));
        if (trip.exists) throw new BillingError("failed-precondition", "That trip already exists");
        const ent = await tx.get(entRef(uid));
        if (current) {
          const d = decideNewTrip(ent.data() as Entitlement | undefined, !!opts.agency, now());
          if (!d.ok) throw new BillingError("failed-precondition", "Your free client trip is used. Each new one needs a Big Group Pass.", "payment-required");
          const given: TripGrant = { ...grant(d.plan, d.next), terms: TERMS, ...(d.big ? { big: true } : {}) };
          // Whether this one used up the agency's free client trip: a try-out deleted the same day gives it back
          const freeOne = !!opts.agency && !(ent.data() as Entitlement | undefined)?.agencyTripUsed && !!d.next.agencyTripUsed;
          tx.set(slotRef(tripId), { uid, ...given, agency: !!opts.agency, ...(freeOne ? { freeOne } : {}), at: now() });
          tx.set(entRef(uid), { ...d.next, updatedAt: now() }, { merge: true });
          return given;
        }
        const decision = decideClaim(ent.data() as Entitlement | undefined, now());
        if (!decision.ok) throw new BillingError("failed-precondition", "Your free trip is used. Get a Trip Pass or Orbit Pro to create another.", "payment-required");
        const given = grant(decision.plan, decision.next);
        tx.set(slotRef(tripId), { uid, ...given, at: now() });
        tx.set(entRef(uid), { ...decision.next, updatedAt: now() }, { merge: true });
        return given;
      });
    },

    /**
     * Deletes a free trip made by mistake or to try Orbit out, and gives the free trip back: only within
     * a day, and only while nobody else is on it. The app has already removed what was inside.
     */
    async returnFreeTrip(uid: string, tripId: string): Promise<{ returned: true }> {
      return db.runTransaction(async (tx) => {
        const slot = await tx.get(slotRef(tripId));
        const snap = await tx.get(tripRef(tripId));
        const s = slot.data() as { uid: string; plan: TripPlan; at: number; freeOne?: boolean } | undefined;
        const trip = snap.data() as TripLike | undefined;
        const tryOut = s?.uid === uid && now() - s.at < FREE_TRIP_RETURN_MS && (!trip || (trip.ownerId === uid && trip.memberUserIds?.length === 1));
        const ownFree = tryOut && s!.plan === "free" && !(s as TripGrant).terms;
        // An agency's free client trip, made to try things out and deleted the same day before anyone joined:
        // it comes back too. It used to be gone for good after one test.
        const agencyFree = tryOut && !!s!.freeOne;
        if (!ownFree && !agencyFree) throw new BillingError("failed-precondition", "This trip can't be swapped for a new free one");
        tx.delete(slotRef(tripId));
        if (snap.exists) tx.delete(tripRef(tripId));
        tx.set(entRef(uid), { ...(agencyFree ? { agencyTripUsed: false } : { freeTripUsed: false }), updatedAt: now() }, { merge: true });
        return { returned: true as const };
      });
    },

    /** Unlocks a trip with Pro or one Trip Pass, or with a Big Group Pass (`big`). Any member can do it. */
    async unlockTrip(uid: string, tripId: string, big = false): Promise<TripGrant> {
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(tripRef(tripId));
        const trip = snap.data() as TripLike | undefined;
        if (!snap.exists || !trip) throw new BillingError("not-found", "That trip doesn't exist anymore");
        if (!trip.memberUserIds?.includes(uid)) throw new BillingError("permission-denied", "You're not in this trip");
        // Trips from before limits have nothing a Big Group Pass could add
        const useBig = big && (trip.terms ?? 0) >= TERMS;
        if (useBig ? trip.big : tripHasPro(trip, now())) return { plan: trip.plan ?? "pro" };
        const ent = await tx.get(entRef(uid));
        // Unlocking starts the longer time its photos are kept, from the trip's end as it is now
        const keep = trip.keepUntil ? { keepUntil: Math.max(trip.keepUntil, keepUntilFrom("pass", tripEndMs(trip, now()), now())) } : {};
        if (useBig) {
          const d = decideBig(ent.data() as Entitlement | undefined);
          if (!d.ok) throw new BillingError("failed-precondition", "Get a Big Group Pass for this trip.", "payment-required");
          // A running Pro trip stays one, with room for more people
          const stays = trip.plan === "pro" && tripHasPro(trip, now());
          tx.update(tripRef(tripId), { big: true, ...(stays ? {} : { plan: "pass", proUntil: null, proBy: null }), ...keep });
          tx.set(entRef(uid), { ...d.next, updatedAt: now() }, { merge: true });
          return { plan: stays ? "pro" : "pass", big: true };
        }
        const decision = decideUnlock(ent.data() as Entitlement | undefined, now());
        if (!decision.ok) throw new BillingError("failed-precondition", "Get a Trip Pass or Orbit Pro to unlock this trip.", "payment-required");
        // Unlocked with someone's Pro: it follows their Pro from now on, also when they aren't the creator
        const given = grant(decision.plan, decision.next);
        tx.update(tripRef(tripId), { plan: given.plan, proUntil: given.proUntil ?? null, proBy: given.plan === "pro" ? uid : null, ...keep });
        tx.set(entRef(uid), { ...decision.next, updatedAt: now() }, { merge: true });
        return given;
      });
    },

    /** Checks a Google Play purchase with Google, then adds a Trip Pass or turns on Pro. */
    async verifyPurchase(uid: string, productId: string, token: string): Promise<{ entitlement: Entitlement }> {
      const hash = tokenHash(token);
      if (productId === PRODUCTS.tripPass || isBigProduct(productId)) {
        const p = await play.getProduct(productId, token);
        if (p.purchaseState === 2) {
          // A slow payment (cash at a shop, a bank transfer): remembered with its buyer, so Google Play's
          // notice that it went through can credit it without waiting for the app to be opened again
          await checkAccount(uid, p.obfuscatedExternalAccountId, db.collection("purchases").doc(hash));
          const rec = db.collection("purchases").doc(hash);
          if (!(await rec.get()).exists) await rec.set({ uid, productId, pending: true, at: now() });
          throw new BillingError("failed-precondition", "The payment is still pending with Google Play", "pending");
        }
        if (p.purchaseState !== 0) throw new BillingError("failed-precondition", "Google Play says this purchase was cancelled");
        await checkAccount(uid, p.obfuscatedExternalAccountId, db.collection("purchases").doc(hash));
        const qty = Math.max(1, Math.floor(p.quantity ?? 1));
        const entitlement = await db.runTransaction(async (tx) => {
          const rec = await tx.get(db.collection("purchases").doc(hash));
          const ent = ((await tx.get(entRef(uid))).data() ?? {}) as Entitlement;
          const known = rec.data() as { uid: string; pending?: boolean } | undefined;
          if (known && known.uid !== uid) throw new BillingError("permission-denied", "This purchase belongs to another Orbit account");
          // Credited already; one only noted as pending is credited now
          if (known && !known.pending) return ent;
          const field = isBigProduct(productId) ? "bigCredits" : "passCredits";
          const next = { ...ent, [field]: Math.max(0, ent[field] ?? 0) + qty, updatedAt: now() };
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
        await checkAccount(uid, s.externalAccountIdentifiers?.obfuscatedExternalAccountId, db.collection("subscriptions").doc(hash));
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
        if (entitlement.proUntil) await syncProTrips(uid, entitlement.proUntil);
        if (until && s.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING") await play.acknowledgeSubscription(PRODUCTS.pro, token).catch(() => undefined);
        return { entitlement };
      }
      throw new BillingError("invalid-argument", "Unknown product");
    },

    /** A Real-time developer notification from Google Play (Pub/Sub). Keeps Pro in step with renewals and cancellations. */
    async handleNotification(message: {
      subscriptionNotification?: { purchaseToken?: string };
      voidedPurchaseNotification?: { purchaseToken?: string; productType?: number };
      oneTimeProductNotification?: { purchaseToken?: string; sku?: string; notificationType?: number };
    }): Promise<void> {
      // A pass whose payment was pending has gone through (type 1) or was dropped (type 2). It used to be
      // ignored here, so the pass arrived only when the buyer next opened the app.
      const once = message.oneTimeProductNotification;
      if (once?.purchaseToken) {
        const recRef = db.collection("purchases").doc(tokenHash(once.purchaseToken));
        const rec = (await recRef.get()).data() as { uid?: string | null; productId?: string; pending?: boolean } | undefined;
        if (!rec?.pending || !rec.uid) return; // credited already, or the app hasn't reported it: verifyPurchase will
        if (once.notificationType === 2) return void (await recRef.delete());
        try {
          await this.verifyPurchase(rec.uid, rec.productId ?? once.sku ?? "", once.purchaseToken);
        } catch (e) {
          // Still pending: the next notice, or the app, tries again. Anything else is for the caller to retry.
          if (!(e instanceof BillingError && e.reason === "pending")) throw e;
        }
        return;
      }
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
        const basePlan = item?.offerDetails?.basePlanId === "yearly" ? "yearly" : "monthly";
        await subRef.set({ uid, productId: PRODUCTS.pro, basePlan, state: s.subscriptionState ?? null, expiry, at: now() }, { merge: true });
        // The person's best subscription decides: an old token expiring after a plan change must not end the new one
        const all = await db.collection("subscriptions").where("uid", "==", uid).get();
        const best = all.docs
          .map((d) => d.data() as { state?: string; expiry?: number; basePlan?: "monthly" | "yearly" })
          .map((x) => ({ until: proUntilFrom(x.state, x.expiry ?? 0, now()), plan: x.basePlan ?? "monthly" }))
          .reduce((a, b) => (b.until > a.until ? b : a));
        await entRef(uid).set({ proUntil: best.until, proPlan: best.until ? best.plan : null, updatedAt: now() }, { merge: true });
        // An ended Pro locks its trips at once; 1 rather than 0, so it can't read as "not known"
        await syncProTrips(uid, best.until || 1);
        return;
      }
      const voided = message.voidedPurchaseNotification?.purchaseToken;
      if (voided) {
        const recRef = db.collection("purchases").doc(tokenHash(voided));
        await db.runTransaction(async (tx) => {
          const rec = await tx.get(recRef);
          const data = rec.data() as { uid: string | null; productId?: string; quantity?: number; voided?: boolean; pending?: boolean } | undefined;
          if (!data || data.voided) return;
          // Never paid for: no pass was given, so there is none to take back
          if (data.pending) return void tx.update(recRef, { voided: true, pending: false });
          // The buyer deleted their account (accountOps): there are no passes left to take back
          if (!data.uid) return void tx.update(recRef, { voided: true });
          const ent = ((await tx.get(entRef(data.uid))).data() ?? {}) as Entitlement;
          // Take back the passes if they're still unused; a trip already made keeps its plan.
          const field = isBigProduct(data.productId) ? "bigCredits" : "passCredits";
          tx.set(entRef(data.uid), { [field]: Math.max(0, (ent[field] ?? 0) - (data.quantity ?? 1)), updatedAt: now() }, { merge: true });
          tx.update(recRef, { voided: true });
        });
      }
    },

    /** May this trip read a plan with AI? Free trips get FREE_AI_IMPORTS_PER_TRIP, then need Pro. Counts nothing. */
    async canAiImport(uid: string, tripId: string): Promise<boolean> {
      if (tripHasPro(await memberTrip(uid, tripId), now())) return true;
      const used = Number(((await db.collection("tripUsage").doc(tripId).get()).data() as { aiImports?: number } | undefined)?.aiImports ?? 0);
      return used < FREE_AI_IMPORTS_PER_TRIP;
    },

    /** Counts one AI import, after it gave the person a plan: a failed one costs nothing. */
    async countAiImport(uid: string, tripId: string): Promise<void> {
      if (tripHasPro(await memberTrip(uid, tripId), now())) return;
      const ref = db.collection("tripUsage").doc(tripId);
      await db.runTransaction(async (tx) => {
        const used = Number(((await tx.get(ref)).data() as { aiImports?: number } | undefined)?.aiImports ?? 0);
        tx.set(ref, { aiImports: used + 1, updatedAt: now() }, { merge: true });
      });
    },

    /** Does this trip have the Pro features (for AI Running late advice)? */
    async tripIsPro(uid: string, tripId: string): Promise<boolean> {
      return tripHasPro(await memberTrip(uid, tripId), now());
    },
  };
}
