/**
 * Orbit's paid plans, shared by the app and the billing Cloud Function.
 *
 *   - Creating and joining trips is free, any number of them. A free trip shares up to 30 photos.
 *   - Trip Pass (one-time, about ₹99, for the whole group): the Pro features and 200 photos on one trip.
 *   - Big Group Pass (one-time, about ₹499): the same, for a bigger group (PEOPLE_LIMIT.big). Agency trips
 *     need it; an agency's first client trip is free.
 *   - Orbit Pro (monthly or yearly): every trip the person makes has the Pro features, 1,500 photos in all.
 *
 * These are the terms of trips with `terms: 2`. Trips made before keep what they were promised: no limits on
 * photos or people, and their photos stay.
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
  /** One-time, consumable: one Big Group Pass */
  bigGroup: "big_group_pass",
  /** Subscription with two base plans */
  pro: "orbit_pro",
} as const;

export const PRO_BASE_PLANS = { monthly: "monthly", yearly: "yearly" } as const;

/** The terms new trips are made under (Trip.terms) */
export const TERMS = 2;

/** App versions from before these terms may make trips the old way until then (firestore.rules has the same date). */
export const OLD_APPS_UNTIL = Date.UTC(2027, 1, 15);

export const PHOTO_LIMIT = { free: 30, pass: 200, pro: 1500 } as const;
/**
 * Every people limit, in this one place: how many people a trip may share photos between.
 *
 *   normal  a free trip, a Trip Pass and Orbit Pro
 *   big     a trip unlocked with a Big Group Pass (every client trip of an agency)
 *
 * Which plan gets which size, and what a bigger size costs, is the owners' decision: change these two numbers and
 * nothing else. The app, the terms page, the upgrade screen and the security rules follow them; the rules
 * (firebase/firestore.rules roomForPhoto) and store/BILLING.md cannot import this file, so lib/plans.test.ts
 * fails until they say the same.
 *
 * `big` may not go above what lib/groups/size.test.ts measures: a trip keeps its travellers, rooms, groups and
 * roll call in one record, which Firestore caps at 1 MiB. Measured with a heavy 14-day plan: 150 travellers use
 * 40% of that, 250 use 46%. 150 is also as far as the screens were tried by hand.
 */
export const PEOPLE_LIMIT = { normal: 15, big: 150 } as const;

const DAY = 86_400_000;
/** How long a trip's photos stay online after it ends */
export const KEEP_DAYS = { free: 90, pass: 183, proAfter: 90 } as const;

/** AI imports a free trip gets before the Pro features are needed. */
export const FREE_AI_IMPORTS_PER_TRIP = 2;

/** AI imports one person can make in a day on a trip that has the Pro features: the server's own limit (functions/src/index.ts). */
export const AI_IMPORTS_PER_DAY = 25;

/** A free trip deleted within this time, with nobody else on it, gives the free trip back. */
export const FREE_TRIP_RETURN_MS = 24 * 60 * 60_000;

/** entitlements/{uid}: written only by the billing function, readable by its user. */
export interface Entitlement {
  /** The free first trip has been used */
  freeTripUsed?: boolean;
  /** Trip Passes bought and not used yet */
  passCredits?: number;
  /** Big Group Passes bought and not used yet */
  bigCredits?: number;
  /** The agency's free first client trip has been used */
  agencyTripUsed?: boolean;
  /** Photos on all this person's Pro trips together, counted by the server */
  proPhotos?: number;
  /** Orbit Pro is active until this time (ms); 0 or missing = no Pro */
  proUntil?: number;
  proPlan?: "monthly" | "yearly" | null;
  updatedAt?: number;
}

/**
 * What "Restore purchases" found, in words, from the person's purchases before and after. The button said
 * "Checked Google Play for your purchases" whatever happened, which read as success when nothing came back.
 * It also says what a restore can't do, since that is what people try it for.
 */
export function restoreResult(before: Entitlement | null | undefined, after: Entitlement | null | undefined, now = Date.now()): { found: boolean; text: string } {
  const pro = isProActive(after, now) && !isProActive(before, now);
  const passes = Math.max(0, (after?.passCredits ?? 0) - (before?.passCredits ?? 0)) + Math.max(0, (after?.bigCredits ?? 0) - (before?.bigCredits ?? 0));
  const got = [pro ? "Orbit Pro" : "", passes ? `${passes} unused ${passes === 1 ? "pass" : "passes"}` : ""].filter(Boolean);
  if (got.length) return { found: true, text: `Restored: ${got.join(" and ")}.` };
  if (isProActive(after, now)) return { found: false, text: "Nothing new: Orbit Pro is already on this account." };
  return { found: false, text: "Google Play has nothing to restore for this account. A pass already used stays with its trip, and Orbit Pro stays with the Orbit account that bought it." };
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

export interface PlanTrip {
  plan?: TripPlan | null;
  proUntil?: number | null;
  terms?: number | null;
  /** Unlocked with a Big Group Pass */
  big?: boolean | null;
  keepUntil?: number | null;
}

/** How many photos and people this trip may share between. null: no limits (made before these terms). */
export function tripLimits(trip: PlanTrip, now = Date.now()): { photos: number; people: number } | null {
  if ((trip.terms ?? 0) < TERMS) return null;
  const pro = trip.plan === "pro" && tripHasPro(trip, now);
  return { photos: pro ? PHOTO_LIMIT.pro : trip.plan === "pass" || trip.big ? PHOTO_LIMIT.pass : PHOTO_LIMIT.free, people: trip.big ? PEOPLE_LIMIT.big : PEOPLE_LIMIT.normal };
}

/** Why one more photo can't be shared, or null when it can. */
export function photoStop(trip: PlanTrip & { memberUserIds: string[] }, shared: number, now = Date.now()): "people" | "photos" | null {
  const limits = tripLimits(trip, now);
  if (!limits) return null;
  if (trip.memberUserIds.length > limits.people) return "people";
  return shared >= limits.photos ? "photos" : null;
}

/** The date photos are kept until, from the trip's end. Set once, with the first photo or when the trip is unlocked, so moving the dates later doesn't move it. */
export function keepUntilFrom(plan: TripPlan | null | undefined, endMs: number, now = Date.now()): number {
  // An end date years away doesn't keep photos for years
  const end = Math.min(Math.max(endMs, now), now + 365 * DAY);
  return end + (plan === "free" ? KEEP_DAYS.free : KEEP_DAYS.pass) * DAY;
}

/** When the online photos go, or null for never (or not decided yet: no photos shared). Pro keeps them 90 days past its end. */
export function photosKeptUntil(trip: PlanTrip): number | null {
  if ((trip.terms ?? 0) < TERMS || !trip.keepUntil) return null;
  return trip.plan === "pro" && trip.proUntil ? Math.max(trip.keepUntil, trip.proUntil + KEEP_DAYS.proAfter * DAY) : trip.keepUntil;
}

export type ClaimDecision = { ok: true; plan: TripPlan; next: Entitlement } | { ok: false; reason: "payment-required" };

export type TermsDecision = { ok: true; plan: TripPlan; big: boolean; next: Entitlement } | { ok: false; reason: "payment-required" };

/** Creating a trip under the current terms: always possible, except a client trip after the agency's free one, which needs a Big Group Pass. */
export function decideNewTrip(ent: Entitlement | null | undefined, agency: boolean, now = Date.now()): TermsDecision {
  const cur: Entitlement = { ...(ent ?? {}) };
  if (!agency) return { ok: true, plan: isProActive(cur, now) ? "pro" : "free", big: false, next: cur };
  if (!cur.agencyTripUsed) return { ok: true, plan: "pass", big: true, next: { ...cur, agencyTripUsed: true } };
  return useBig(cur);
}

function useBig(cur: Entitlement): TermsDecision {
  const credits = Math.max(0, Math.floor(cur.bigCredits ?? 0));
  if (credits > 0) return { ok: true, plan: "pass", big: true, next: { ...cur, bigCredits: credits - 1 } };
  return { ok: false, reason: "payment-required" };
}

/** A Big Group Pass on a trip that exists. */
export function decideBig(ent: Entitlement | null | undefined): TermsDecision {
  return useBig({ ...(ent ?? {}) });
}

/**
 * App versions from before `terms: 2`. What creating one more trip uses up: Pro first (uses nothing), then the free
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
