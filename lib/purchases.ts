"use client";

import { track } from "./analytics";
import { verifyPurchase } from "./billing";
import { isNative } from "./native";
import { accountTag, PRODUCTS, type Entitlement } from "./plans";

/**
 * Google Play Billing in the Android app, through cordova-plugin-purchase (window.CdvPurchase).
 * The app only starts the purchase and hands the token to the billing function, which checks it
 * with Google before anything unlocks. Nothing here is trusted on its own.
 */

/** The parts of the plugin's API Orbit uses (types in cordova-plugin-purchase/www/store.d.ts). */
interface PricingPhase {
  price: string;
  priceMicros: number;
  billingPeriod?: string;
  paymentMode?: string;
}
interface Offer {
  id: string;
  pricingPhases: PricingPhase[];
  canPurchase: boolean;
  order(additionalData?: { googlePlay?: { accountId?: string } }): Promise<{ code?: number; message?: string } | undefined>;
}
interface Product {
  id: string;
  offers: Offer[];
  getOffer(id?: string): Offer | undefined;
}
interface Transaction {
  products: { id: string }[];
  parentReceipt?: { purchaseToken?: string };
  nativePurchase?: { purchaseToken?: string };
  finish(): Promise<void>;
}
interface Store {
  obfuscator?: unknown;
  /** Whose purchase the next order is: Google Play keeps it with the purchase, and the server checks it */
  applicationUsername?: string | (() => string | undefined);
  register(p: { id: string; type: string; platform: string }[]): void;
  when(): { approved(cb: (t: Transaction) => void): unknown; productUpdated(cb: (p: Product) => void): unknown };
  initialize(platforms: string[]): Promise<unknown[]>;
  get(id: string, platform?: string): Product | undefined;
  restorePurchases(): Promise<unknown>;
}
interface Cdv {
  store: Store;
  ProductType: { CONSUMABLE: string; PAID_SUBSCRIPTION: string };
  Platform: { GOOGLE_PLAY: string };
  ErrorCode?: { PAYMENT_CANCELLED?: number };
}

export interface PlanPrices {
  pass: string | null;
  big: string | null;
  monthly: string | null;
  yearly: string | null;
  /** The yearly plan starts with a free trial */
  yearlyTrial: boolean;
}

export type PurchaseKind = "pass" | "big" | "monthly" | "yearly";

type Waiter = { resolve: (e: Entitlement | null) => void; reject: (e: Error) => void };
const waiting = new Map<string, Waiter>();

let ready: Promise<Cdv | null> | null = null;

function plugin(): Cdv | null {
  return (globalThis as unknown as { CdvPurchase?: Cdv }).CdvPurchase ?? null;
}

async function waitForPlugin(ms = 4000): Promise<Cdv | null> {
  const end = Date.now() + ms;
  while (!plugin() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
  return plugin();
}

async function onApproved(tx: Transaction) {
  const productId = tx.products?.[0]?.id ?? "";
  const token = tx.parentReceipt?.purchaseToken ?? tx.nativePurchase?.purchaseToken ?? "";
  const waiter = waiting.get(productId);
  if (!productId || !token) return;
  try {
    const ent = await verifyPurchase(productId, token);
    // Consumes the pass / acknowledges the subscription on the phone. Only after the server counted it.
    await tx.finish().catch(() => undefined);
    track("purchase_done", { product: productId });
    waiting.delete(productId);
    waiter?.resolve(ent);
  } catch (e) {
    // Not finished: Google Play gives it to us again on the next start, so it's never lost.
    track("purchase_failed", { product: productId, stage: "verify" });
    waiting.delete(productId);
    waiter?.reject(e as Error);
  }
}

/** Starts Google Play Billing once. null outside the Android app or when the plugin is missing. */
export function initPurchases(): Promise<Cdv | null> {
  if (!isNative()) return Promise.resolve(null);
  ready ??= (async () => {
    const cdv = await waitForPlugin();
    if (!cdv) return null;
    const { store, ProductType, Platform } = cdv;
    // Orbit sends its own account tag (lib/plans.ts accountTag), not a hash of it
    store.obfuscator = "disabled";
    store.register([
      { id: PRODUCTS.tripPass, type: ProductType.CONSUMABLE, platform: Platform.GOOGLE_PLAY },
      { id: PRODUCTS.bigGroup, type: ProductType.CONSUMABLE, platform: Platform.GOOGLE_PLAY },
      { id: PRODUCTS.pro, type: ProductType.PAID_SUBSCRIPTION, platform: Platform.GOOGLE_PLAY },
    ]);
    store.when().approved((tx) => void onApproved(tx));
    await store.initialize([Platform.GOOGLE_PLAY]);
    return cdv;
  })().catch(() => null);
  return ready;
}

function firstPaid(offer: Offer | undefined): PricingPhase | undefined {
  return offer?.pricingPhases.find((p) => p.paymentMode !== "FreeTrial" && p.priceMicros > 0) ?? offer?.pricingPhases[0];
}

function subOffer(product: Product | undefined, basePlan: "monthly" | "yearly"): Offer | undefined {
  const all = product?.offers.filter((o) => o.id === `${PRODUCTS.pro}@${basePlan}` || o.id.startsWith(`${PRODUCTS.pro}@${basePlan}@`)) ?? [];
  // The yearly plan's free trial is an offer on top of the base plan; Play only shows it to people who can have it
  return all.find((o) => o.pricingPhases.some((p) => p.paymentMode === "FreeTrial")) ?? all.find((o) => o.id === `${PRODUCTS.pro}@${basePlan}`) ?? all[0];
}

/** Prices as Google Play shows them in the person's currency. null for any product that isn't set up yet. */
export async function loadPrices(): Promise<PlanPrices | null> {
  const cdv = await initPurchases();
  if (!cdv) return null;
  const pass = cdv.store.get(PRODUCTS.tripPass, cdv.Platform.GOOGLE_PLAY);
  const big = cdv.store.get(PRODUCTS.bigGroup, cdv.Platform.GOOGLE_PLAY);
  const pro = cdv.store.get(PRODUCTS.pro, cdv.Platform.GOOGLE_PLAY);
  const yearly = subOffer(pro, "yearly");
  return {
    pass: firstPaid(pass?.getOffer())?.price ?? null,
    big: firstPaid(big?.getOffer())?.price ?? null,
    monthly: firstPaid(subOffer(pro, "monthly"))?.price ?? null,
    yearly: firstPaid(yearly)?.price ?? null,
    yearlyTrial: !!yearly?.pricingPhases.some((p) => p.paymentMode === "FreeTrial"),
  };
}

export class PurchaseCancelled extends Error {}

/**
 * Opens Google Play's purchase screen. Resolves once the server has checked the purchase and
 * updated the entitlement (a pass added, or Pro on).
 */
export async function buy(kind: PurchaseKind, uid: string): Promise<Entitlement | null> {
  const cdv = await initPurchases();
  if (!cdv) throw new Error("Purchases work in the Orbit app from Google Play");
  const productId = kind === "pass" ? PRODUCTS.tripPass : kind === "big" ? PRODUCTS.bigGroup : PRODUCTS.pro;
  const product = cdv.store.get(productId, cdv.Platform.GOOGLE_PLAY);
  const offer = kind === "pass" || kind === "big" ? product?.getOffer() : subOffer(product, kind);
  if (!offer) throw new Error("This isn't on sale yet. Try again later.");
  track("purchase_started", { product: productId, plan: kind });
  const done = new Promise<Entitlement | null>((resolve, reject) => waiting.set(productId, { resolve, reject }));
  // The purchase is tied to this Orbit account. The plugin reads the account from the store, not from the
  // order: passed with the order alone it was dropped (and said so in its log), so no purchase carried an
  // account and whichever account reported a token first was given it.
  const tag = await accountTag(uid);
  cdv.store.applicationUsername = tag;
  const err = await offer.order({ googlePlay: { accountId: tag } });
  if (err) {
    waiting.delete(productId);
    const cancelled = cdv.ErrorCode?.PAYMENT_CANCELLED !== undefined && err.code === cdv.ErrorCode.PAYMENT_CANCELLED;
    track("purchase_failed", { product: productId, stage: cancelled ? "cancelled" : "order" });
    if (cancelled) throw new PurchaseCancelled("Purchase cancelled");
    throw new Error(err.message || "Google Play couldn't start the purchase");
  }
  return done;
}

/** Asks Google Play for past purchases again (a new phone, or Pro bought before signing in here). */
export async function restorePurchases(): Promise<void> {
  const cdv = await initPurchases();
  await cdv?.store.restorePurchases();
}
