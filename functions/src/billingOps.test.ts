import type { Firestore } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { accountTag, PRODUCTS } from "../../lib/plans";
import { BillingError, billingOps, tokenHash } from "./billingOps";
import type { PlayApi, ProductPurchase, SubscriptionPurchase } from "./play";

/** Just enough of the admin Firestore API for billingOps, in memory. */
class FakeDb {
  store = new Map<string, Record<string, unknown>>();
  collection(name: string) {
    return { doc: (id: string) => new FakeRef(this, `${name}/${id}`) };
  }
  async runTransaction<T>(fn: (tx: FakeTx) => Promise<T>): Promise<T> {
    return fn(new FakeTx());
  }
}

class FakeRef {
  constructor(
    readonly db: FakeDb,
    readonly path: string,
  ) {}
  async get() {
    const d = this.db.store.get(this.path);
    return { exists: !!d, data: () => (d ? structuredClone(d) : undefined) };
  }
  async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
    this.db.store.set(this.path, opts?.merge ? { ...(this.db.store.get(this.path) ?? {}), ...data } : structuredClone(data));
  }
  async update(data: Record<string, unknown>) {
    const cur = this.db.store.get(this.path);
    if (!cur) throw new Error("NOT_FOUND");
    this.db.store.set(this.path, { ...cur, ...data });
  }
}

class FakeTx {
  get(ref: FakeRef) {
    return ref.get();
  }
  set(ref: FakeRef, data: Record<string, unknown>, opts?: { merge?: boolean }) {
    void ref.set(data, opts);
  }
  update(ref: FakeRef, data: Record<string, unknown>) {
    void ref.update(data);
  }
}

const NOW = 1_800_000_000_000;

class FakePlay implements PlayApi {
  products = new Map<string, ProductPurchase>();
  subs = new Map<string, SubscriptionPurchase>();
  acks: string[] = [];
  async getProduct(_id: string, token: string) {
    const p = this.products.get(token);
    if (!p) throw new Error("404");
    return p;
  }
  async acknowledgeProduct(_id: string, token: string) {
    this.acks.push(token);
  }
  async getSubscription(token: string) {
    const s = this.subs.get(token);
    if (!s) throw new Error("404");
    return s;
  }
  async acknowledgeSubscription(_id: string, token: string) {
    this.acks.push(token);
  }
}

let db: FakeDb;
let play: FakePlay;
let ops: ReturnType<typeof billingOps>;

beforeEach(() => {
  db = new FakeDb();
  play = new FakePlay();
  ops = billingOps(db as unknown as Firestore, play, () => NOW);
});

const ent = (uid: string) => db.store.get(`entitlements/${uid}`);

describe("claimTrip", () => {
  it("gives the first trip free, then asks for payment", async () => {
    expect(await ops.claimTrip("u1", "t1")).toEqual({ plan: "free" });
    expect(db.store.get("tripSlots/t1")).toMatchObject({ uid: "u1", plan: "free" });
    await expect(ops.claimTrip("u1", "t2")).rejects.toMatchObject({ reason: "payment-required" });
  });
  it("is idempotent for the same trip and refuses someone else's id", async () => {
    await ops.claimTrip("u1", "t1");
    expect(await ops.claimTrip("u1", "t1")).toEqual({ plan: "free" });
    await expect(ops.claimTrip("u2", "t1")).rejects.toBeInstanceOf(BillingError);
  });
  it("uses a Trip Pass after the free trip", async () => {
    db.store.set("entitlements/u1", { freeTripUsed: true, passCredits: 1 });
    expect(await ops.claimTrip("u1", "t2")).toEqual({ plan: "pass" });
    expect(ent("u1")).toMatchObject({ passCredits: 0 });
  });
});

describe("verifyPurchase", () => {
  it("adds one Trip Pass per purchase, once", async () => {
    play.products.set("tok", { purchaseState: 0, acknowledgementState: 0, obfuscatedExternalAccountId: await accountTag("u1") });
    await ops.verifyPurchase("u1", PRODUCTS.tripPass, "tok");
    await ops.verifyPurchase("u1", PRODUCTS.tripPass, "tok");
    expect(ent("u1")).toMatchObject({ passCredits: 1 });
    expect(db.store.get(`purchases/${tokenHash("tok")}`)).toMatchObject({ uid: "u1" });
    expect(play.acks).toContain("tok");
  });
  it("refuses a purchase made by another account", async () => {
    play.products.set("tok", { purchaseState: 0, obfuscatedExternalAccountId: await accountTag("u2") });
    await expect(ops.verifyPurchase("u1", PRODUCTS.tripPass, "tok")).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("waits on pending payments", async () => {
    play.products.set("tok", { purchaseState: 2 });
    await expect(ops.verifyPurchase("u1", PRODUCTS.tripPass, "tok")).rejects.toMatchObject({ reason: "pending" });
  });
  it("turns on Pro until the subscription's expiry", async () => {
    const expiry = new Date(NOW + 30 * 86_400_000).toISOString();
    play.subs.set("sub", { subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING", lineItems: [{ productId: PRODUCTS.pro, expiryTime: expiry, offerDetails: { basePlanId: "yearly" } }] });
    await ops.verifyPurchase("u1", PRODUCTS.pro, "sub");
    expect(ent("u1")).toMatchObject({ proUntil: Date.parse(expiry), proPlan: "yearly" });
    expect(await ops.claimTrip("u1", "t9")).toEqual({ plan: "pro" });
  });
});

describe("notifications", () => {
  it("ends Pro when Google Play says the subscription expired", async () => {
    const expiry = new Date(NOW + 86_400_000).toISOString();
    play.subs.set("sub", { subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", lineItems: [{ productId: PRODUCTS.pro, expiryTime: expiry }] });
    await ops.verifyPurchase("u1", PRODUCTS.pro, "sub");
    play.subs.set("sub", { subscriptionState: "SUBSCRIPTION_STATE_EXPIRED", lineItems: [{ productId: PRODUCTS.pro, expiryTime: expiry }] });
    await ops.handleNotification({ subscriptionNotification: { purchaseToken: "sub" } });
    expect(ent("u1")).toMatchObject({ proUntil: 0 });
  });
  it("takes back an unused pass that was refunded", async () => {
    play.products.set("tok", { purchaseState: 0 });
    await ops.verifyPurchase("u1", PRODUCTS.tripPass, "tok");
    await ops.handleNotification({ voidedPurchaseNotification: { purchaseToken: "tok" } });
    expect(ent("u1")).toMatchObject({ passCredits: 0 });
  });
});

describe("Pro features in a trip", () => {
  it("allows two AI imports in a free trip, any number in a paid one", async () => {
    db.store.set("trips/f", { memberUserIds: ["u1"], plan: "free" });
    db.store.set("trips/p", { memberUserIds: ["u1"], plan: "pass" });
    expect([await ops.takeAiImport("u1", "f"), await ops.takeAiImport("u1", "f"), await ops.takeAiImport("u1", "f")]).toEqual([true, true, false]);
    expect(await ops.takeAiImport("u1", "p")).toBe(true);
    await expect(ops.takeAiImport("u2", "f")).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("unlocks a free trip with a pass", async () => {
    db.store.set("trips/f", { memberUserIds: ["u1", "u2"], plan: "free" });
    await expect(ops.unlockTrip("u2", "f")).rejects.toMatchObject({ reason: "payment-required" });
    db.store.set("entitlements/u2", { passCredits: 1 });
    expect(await ops.unlockTrip("u2", "f")).toEqual({ plan: "pass" });
    expect(await ops.tripIsPro("u1", "f")).toBe(true);
  });
});
