/**
 * Orbit's paid plans, shared by the app and the billing Cloud Function.
 *
 *   - The first trip each person creates is free. Joining someone else's trip is always free.
 *   - Trip Pass (one-time, about ₹99): one more trip, with the Pro features for everyone in it.
 *   - Orbit Pro (monthly or yearly): any number of trips, all with the Pro features.
 *
 * A trip's `plan` is set by the server, when it's created or unlocked. A Trip Pass keeps its trip
 * unlocked for good. A Pro trip has the Pro features while its creator has Pro (`proUntil`, which the
 * server moves with each renewal); after that the plan, tickets, photos and expenses stay open and
 * only the Pro features lock. Trips from before paid plans have no plan and stay fully unlocked.
 */

export type TripPlan = "free" | "pass" | "pro";

/** Play Console product ids. Create them with exactly these ids (see store/BILLING.md). */
export const PRODUCTS = {
  /** One-time, consumable: one Trip Pass */
  tripPass: "trip_pass",
  /** Subscription with two base plans */
  pro: "orbit_pro",
} as const;

export const PRO_BASE_PLANS = { monthly: "monthly", yearly: "yearly" } as const;

/** AI imports a free trip gets before the Pro features are needed. */
export const FREE_AI_IMPORTS_PER_TRIP = 2;

/** A free trip deleted within this time, with nobody else on it, gives the free trip back. */
export const FREE_TRIP_RETURN_MS = 24 * 60 * 60_000;

/** entitlements/{uid}: written only by the billing function, readable by its user. */
export interface Entitlement {
  /** The free first trip has been used */
  freeTripUsed?: boolean;
  /** Trip Passes bought and not used yet */
  passCredits?: number;
  /** Orbit Pro is active until this time (ms); 0 or missing = no Pro */
  proUntil?: number;
  proPlan?: "monthly" | "yearly" | null;
  updatedAt?: number;
}

export function isProActive(ent: Entitlement | null | undefined, now = Date.now()): boolean {
  return !!ent?.proUntil && ent.proUntil > now;
}

/** Does this trip have the Pro features now? Old trips without a plan do, and Pro trips made before `proUntil` was kept. */
export function tripHasPro(trip: { plan?: TripPlan | null; proUntil?: number | null } | null | undefined, now = Date.now()): boolean {
  if (!trip?.plan) return true;
  if (trip.plan === "pro") return trip.proUntil == null || trip.proUntil > now;
  return trip.plan === "pass";
}

export type ClaimDecision = { ok: true; plan: TripPlan; next: Entitlement } | { ok: false; reason: "payment-required" };

/**
 * What creating one more trip uses up: Pro first (uses nothing), then the free
 * first trip, then a Trip Pass. Nothing left: the paywall.
 */
export function decideClaim(ent: Entitlement | null | undefined, now = Date.now()): ClaimDecision {
  const cur: Entitlement = { ...(ent ?? {}) };
  if (isProActive(cur, now)) return { ok: true, plan: "pro", next: cur };
  if (!cur.freeTripUsed) return { ok: true, plan: "free", next: { ...cur, freeTripUsed: true } };
  const credits = Math.max(0, Math.floor(cur.passCredits ?? 0));
  if (credits > 0) return { ok: true, plan: "pass", next: { ...cur, passCredits: credits - 1 } };
  return { ok: false, reason: "payment-required" };
}

export type UnlockDecision = { ok: true; plan: TripPlan; next: Entitlement } | { ok: false; reason: "payment-required" };

/** Upgrading a free trip: with Pro it becomes a Pro trip, otherwise it uses a Trip Pass. */
export function decideUnlock(ent: Entitlement | null | undefined, now = Date.now()): UnlockDecision {
  const cur: Entitlement = { ...(ent ?? {}) };
  if (isProActive(cur, now)) return { ok: true, plan: "pro", next: cur };
  const credits = Math.max(0, Math.floor(cur.passCredits ?? 0));
  if (credits > 0) return { ok: true, plan: "pass", next: { ...cur, passCredits: credits - 1 } };
  return { ok: false, reason: "payment-required" };
}

/** Play subscription states that still give Pro until the expiry time. */
const PRO_STATES = new Set(["SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED"]);

/** Pro end time from a Play subscriptionsv2 state and expiry; 0 when it gives no Pro. */
export function proUntilFrom(state: string | undefined, expiryMs: number, now = Date.now()): number {
  if (!state || !PRO_STATES.has(state) || !Number.isFinite(expiryMs) || expiryMs <= now) return 0;
  return expiryMs;
}

/**
 * Ties a purchase to an Orbit account: the app sends this with the order and Google Play returns
 * it with the purchase, so a token taken from someone else's phone can't be claimed. Not secret.
 */
export async function accountTag(uid: string): Promise<string> {
  const bytes = new TextEncoder().encode(`orbit:${uid}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}
