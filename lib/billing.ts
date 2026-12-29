"use client";

import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { auth } from "./auth";
import { callFunction } from "./cloud";
import { firebaseDb } from "./firebase";
import { newId } from "./ids";
import { TERMS, type Entitlement, type TripPlan } from "./plans";
import { readJSON, removeKey, writeJSON } from "./storage";

/** A new trip's plan and, with Pro, how long the creator's Pro runs. */
export interface TripGrant {
  plan: TripPlan;
  proUntil?: number;
  terms?: number;
  big?: boolean;
}

/**
 * The app's side of paid plans (lib/plans.ts). The billing Cloud Function decides; this asks.
 * Until that function is deployed, everything stays free and unlocked, so a test build works
 * before the Play products and the server are set up.
 */

/** The server said billing isn't deployed: stop asking for this session. */
let serverOff = false;

export function paidPlansEnabled(): boolean {
  if (serverOff) return false;
  if (process.env.NEXT_PUBLIC_REPO_PROVIDER === "local" || process.env.NEXT_PUBLIC_PAID_PLANS === "0") return false;
  return auth().provider === "google";
}

function statusOf(e: unknown): string {
  return String((e as { code?: string })?.code ?? "").replace(/^functions\//, "");
}

function reasonOf(e: unknown): string | undefined {
  return (e as { details?: { reason?: string } })?.details?.reason;
}

export class PaymentRequired extends Error {
  constructor(message = "This needs a pass.") {
    super(message);
  }
}

async function billingCall<T>(data: object): Promise<T | "off"> {
  try {
    return await callFunction<T>("billing", data);
  } catch (e) {
    const status = statusOf(e);
    if (status === "not-found" || status === "unimplemented") {
      serverOff = true;
      return "off";
    }
    if (reasonOf(e) === "payment-required") throw new PaymentRequired((e as Error).message);
    throw e;
  }
}

/**
 * Reserves a new trip's id and returns its plan: "free", or "pro" with Orbit Pro. A client trip is free once,
 * then uses a Big Group Pass. null: paid plans are off, create the trip without a plan. Throws PaymentRequired
 * for the paywall.
 */
export async function claimTrip(tripId: string, agency = false): Promise<TripGrant | null> {
  if (!paidPlansEnabled()) return null;
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("Connect to the internet to create a trip");
  const res = await billingCall<TripGrant>({ op: "claimTrip", tripId, terms: TERMS, agency });
  return res === "off" ? null : res;
}

/** A client trip and an ordinary one have different prices, so each keeps its own id. */
const reservedKey = (uid: string, agency: boolean) => `orbit.v1.reservedTrip.${uid}${agency ? ".agency" : ""}`;

/**
 * The id and plan for a trip about to be created. The id stays on the phone until `tripMade`, so closing
 * the form or the app after an error doesn't use up the free trip or a pass for nothing.
 */
export async function reserveTrip(uid: string, agency = false): Promise<{ id: string } & Partial<TripGrant>> {
  const id = readJSON<string | null>(reservedKey(uid, agency), null) ?? newId();
  writeJSON(reservedKey(uid, agency), id);
  return { id, ...((await claimTrip(id, agency)) ?? {}) };
}

/** The reserved trip exists now: the next one gets an id of its own. */
export function tripMade(uid: string, agency = false): void {
  removeKey(reservedKey(uid, agency));
}

/** Unlocks a trip with Pro or a Trip Pass, or with a Big Group Pass. Throws PaymentRequired. */
export async function unlockTrip(tripId: string, big = false): Promise<TripPlan | null> {
  const res = await billingCall<{ plan: TripPlan }>({ op: "unlockTrip", tripId, big });
  return res === "off" ? null : res.plan;
}

/** Unlocks these trips with the Pro that is running, one by one, at no cost. How many it managed; the rest can be unlocked from their own Trip info. */
export async function unlockWithPro(tripIds: string[]): Promise<number> {
  let done = 0;
  for (const id of tripIds) if (await unlockTrip(id).catch(() => null)) done++;
  return done;
}

/** Tells the server about a Google Play purchase; it checks it with Google and updates the entitlement. */
export async function verifyPurchase(productId: string, purchaseToken: string): Promise<Entitlement | null> {
  const res = await billingCall<{ entitlement: Entitlement }>({ op: "verify", productId, purchaseToken });
  return res === "off" ? null : res.entitlement;
}

/** The person's purchases as the server has them right now, read once. null when they can't be read. */
export async function readEntitlement(uid: string): Promise<Entitlement | null> {
  try {
    return ((await getDoc(doc(firebaseDb(), "entitlements", uid))).data() as Entitlement | undefined) ?? {};
  } catch {
    return null;
  }
}

/** The signed-in person's entitlement (free trip used, passes left, Pro), live. null while unknown or off. */
export function useEntitlement(uid: string | null | undefined): Entitlement | null {
  const [ent, setEnt] = useState<Entitlement | null>(null);
  useEffect(() => {
    if (!uid || !paidPlansEnabled()) return;
    return onSnapshot(
      doc(firebaseDb(), "entitlements", uid),
      (snap) => setEnt((snap.data() as Entitlement | undefined) ?? {}),
      () => setEnt(null),
    );
  }, [uid]);
  return ent;
}
