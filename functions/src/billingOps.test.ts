import type { Firestore } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { TERMS, accountTag, PRODUCTS } from "../../lib/plans";
import { BillingError, billingOps, tokenHash } from "./billingOps";
import type { PlayApi, ProductPurchase, SubscriptionPurchase } from "./play";

/** Just enough of the admin Firestore API for billingOps, in memory. */
class FakeDb {
  store = new Map<string, Record<string, unknown>>();
  collection(name: string) {
    return {
      doc: (id: string) => new FakeRef(this, `${name}/${id}`),
      where: (f: string, _op: string, v: unknown) => ({
        get: async () => ({
          docs: [...this.store]
            .filter(([k, d]) => k.startsWith(`${name}/`) && d[f] === v)
            .map(([k, d]) => ({ id: k.split("/")[1], ref: new FakeRef(this, k), data: () => structuredClone(d) })),
        }),
      }),
    };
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
  async delete() {
    this.db.store.delete(this.path);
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
  delete(ref: FakeRef) {
    ref.db.store.delete(ref.path);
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
    expect(await ops.claimTrip("u1", "t9")).toEqual({ plan: "pro", proUntil: Date.parse(expiry) });
    expect(await ops.claimTrip("u1", "t9")).toEqual({ plan: "pro", proUntil: Date.parse(expiry) });
  });
});

describe("a purchase with no account on it", () => {
  const LATER = Date.UTC(2027, 2, 1);
  it("is taken while older app versions still work, and refused after: nobody can be shown to have made it", async () => {
    play.products.set("old", { purchaseState: 0 });
    await ops.verifyPurchase("u1", PRODUCTS.tripPass, "old");
    expect(ent("u1")).toMatchObject({ passCredits: 1 });

    const later = billingOps(db as unknown as Firestore, play as unknown as PlayApi, () => LATER);
    play.products.set("loose", { purchaseState: 0 });
    await expect(later.verifyPurchase("u2", PRODUCTS.tripPass, "loose")).rejects.toThrow(/isn't tied to an Orbit account/);
    expect(ent("u2")).toBeUndefined();
    // One already on a person's books stays theirs, and is not given twice
    await later.verifyPurchase("u1", PRODUCTS.tripPass, "old");
    expect(ent("u1")).toMatchObject({ passCredits: 1 });
    // With the buyer's tag on it, it goes to the buyer and to nobody else
    play.products.set("tagged", { purchaseState: 0, obfuscatedExternalAccountId: await accountTag("u2") });
    await expect(later.verifyPurchase("u3", PRODUCTS.tripPass, "tagged")).rejects.toThrow(/another Orbit account/);
    await later.verifyPurchase("u2", PRODUCTS.tripPass, "tagged");
    expect(ent("u2")).toMatchObject({ passCredits: 1 });
  });
});

describe("an agency trying out its free client trip", () => {
  it("gets it back when the trip is deleted the same day before anyone joined; a paid one, or a shared one, is not returned", async () => {
    const first = await ops.claimTrip("ag", "a1", { terms: TERMS, agency: true });
    expect(first).toMatchObject({ plan: "pass", big: true });
    expect(ent("ag")).toMatchObject({ agencyTripUsed: true });
    db.store.set("trips/a1", { ownerId: "ag", memberUserIds: ["ag"], plan: "pass" });
    await ops.returnFreeTrip("ag", "a1");
    expect(ent("ag")).toMatchObject({ agencyTripUsed: false });
    expect(db.store.has("trips/a1")).toBe(false);
    expect(db.store.has("tripSlots/a1")).toBe(false);

    // Used again; this time a traveller joined before it was deleted
    await ops.claimTrip("ag", "a2", { terms: TERMS, agency: true });
    db.store.set("trips/a2", { ownerId: "ag", memberUserIds: ["ag", "client"], plan: "pass" });
    await expect(ops.returnFreeTrip("ag", "a2")).rejects.toThrow(/can't be swapped/);
    // The next one is paid for with a Big Group Pass: deleting it gives no free trip
    db.store.set("entitlements/ag", { ...ent("ag"), bigCredits: 1 });
    await ops.claimTrip("ag", "a3", { terms: TERMS, agency: true });
    db.store.set("trips/a3", { ownerId: "ag", memberUserIds: ["ag"], plan: "pass" });
    await expect(ops.returnFreeTrip("ag", "a3")).rejects.toThrow(/can't be swapped/);
    expect(ent("ag")).toMatchObject({ agencyTripUsed: true, bigCredits: 0 });
  });
});

describe("a payment that takes a while", () => {
  it("is credited when Google Play says it went through, without waiting for the app", async () => {
    play.products.set("slow", { purchaseState: 2 });
    await expect(ops.verifyPurchase("u1", PRODUCTS.tripPass, "slow")).rejects.toThrow(/pending/);
    expect(ent("u1")).toBeUndefined();
    // A notice while it is still pending changes nothing
    await ops.handleNotification({ oneTimeProductNotification: { purchaseToken: "slow", sku: PRODUCTS.tripPass, notificationType: 1 } });
    expect(ent("u1")).toBeUndefined();
    // Paid
    play.products.set("slow", { purchaseState: 0 });
    await ops.handleNotification({ oneTimeProductNotification: { purchaseToken: "slow", sku: PRODUCTS.tripPass, notificationType: 1 } });
    expect(ent("u1")).toMatchObject({ passCredits: 1 });
    // The notice again, and the app reporting it afterwards: still one pass
    await ops.handleNotification({ oneTimeProductNotification: { purchaseToken: "slow", sku: PRODUCTS.tripPass, notificationType: 1 } });
    await ops.verifyPurchase("u1", PRODUCTS.tripPass, "slow");
    expect(ent("u1")).toMatchObject({ passCredits: 1 });
  });

  it("dropped before it was paid: nothing is given, and nothing is taken back", async () => {
    play.products.set("slow", { purchaseState: 2 });
    await expect(ops.verifyPurchase("u1", PRODUCTS.tripPass, "slow")).rejects.toThrow(/pending/);
    await ops.handleNotification({ oneTimeProductNotification: { purchaseToken: "slow", notificationType: 2 } });
    expect(db.store.has(`purchases/${tokenHash("slow")}`)).toBe(false);
    // A purchase the app never reported is left for the app
    await ops.handleNotification({ oneTimeProductNotification: { purchaseToken: "unknown", notificationType: 1 } });
    expect([...db.store.keys()].filter((k) => k.startsWith("entitlements/"))).toEqual([]);
    // Refunded while still pending: no pass goes negative
    play.products.set("p2", { purchaseState: 2 });
    db.store.set("entitlements/u1", { passCredits: 1 });
    await expect(ops.verifyPurchase("u1", PRODUCTS.tripPass, "p2")).rejects.toThrow(/pending/);
    await ops.handleNotification({ voidedPurchaseNotification: { purchaseToken: "p2" } });
    expect(ent("u1")).toMatchObject({ passCredits: 1 });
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
  it("a refund or renewal notice for someone who deleted their account writes nothing back", async () => {
    play.products.set("tok", { purchaseState: 0 });
    await ops.verifyPurchase("u1", PRODUCTS.tripPass, "tok");
    const expiry = new Date(NOW + 86_400_000).toISOString();
    play.subs.set("sub", { subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", lineItems: [{ productId: PRODUCTS.pro, expiryTime: expiry }] });
    await ops.verifyPurchase("u1", PRODUCTS.pro, "sub");
    // What account deletion leaves behind (accountOps.ts)
    db.store.delete("entitlements/u1");
    for (const k of [`purchases/${tokenHash("tok")}`, `subscriptions/${tokenHash("sub")}`]) db.store.set(k, { ...db.store.get(k), uid: null, accountDeleted: true });

    await ops.handleNotification({ voidedPurchaseNotification: { purchaseToken: "tok" } });
    await ops.handleNotification({ subscriptionNotification: { purchaseToken: "sub" } });
    expect([...db.store.keys()].filter((k) => k.startsWith("entitlements/"))).toEqual([]);
    expect(db.store.get(`purchases/${tokenHash("tok")}`)).toMatchObject({ voided: true, uid: null });
    // And the used token still can't be redeemed by another account
    await expect(ops.verifyPurchase("u2", PRODUCTS.tripPass, "tok")).rejects.toThrow(/another Orbit account/);
  });
});

describe("Pro features in a trip", () => {
  it("allows two AI imports in a free trip, any number in a paid one", async () => {
    db.store.set("trips/f", { memberUserIds: ["u1"], plan: "free" });
    db.store.set("trips/p", { memberUserIds: ["u1"], plan: "pass" });
    const readPlan = async (id: string) => {
      const ok = await ops.canAiImport("u1", id);
      if (ok) await ops.countAiImport("u1", id);
      return ok;
    };
    // An import that failed (asked, never counted) costs nothing
    expect([await ops.canAiImport("u1", "f"), await ops.canAiImport("u1", "f")]).toEqual([true, true]);
    expect([await readPlan("f"), await readPlan("f"), await readPlan("f")]).toEqual([true, true, false]);
    expect(await readPlan("p")).toBe(true);
    await expect(ops.canAiImport("u2", "f")).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("unlocks a free trip with a pass", async () => {
    db.store.set("trips/f", { memberUserIds: ["u1", "u2"], plan: "free" });
    await expect(ops.unlockTrip("u2", "f")).rejects.toMatchObject({ reason: "payment-required" });
    db.store.set("entitlements/u2", { passCredits: 1 });
    expect(await ops.unlockTrip("u2", "f")).toEqual({ plan: "pass" });
    expect(await ops.tripIsPro("u1", "f")).toBe(true);
  });
});

describe("plan change", () => {
  it("keeps the new subscription when the old token expires", async () => {
    db = new FakeDb(); play = new FakePlay(); ops = billingOps(db as unknown as Firestore, play, () => NOW);
    const sub = (st: string, d: number, plan: string, linked?: string) => ({ subscriptionState: st, linkedPurchaseToken: linked, lineItems: [{ productId: PRODUCTS.pro, expiryTime: new Date(NOW + d * 864e5).toISOString(), offerDetails: { basePlanId: plan } }] });
    play.subs.set("old", sub("SUBSCRIPTION_STATE_ACTIVE", 10, "monthly"));
    await ops.verifyPurchase("u", PRODUCTS.pro, "old");
    play.subs.set("new", sub("SUBSCRIPTION_STATE_ACTIVE", 365, "yearly", "old"));
    await ops.verifyPurchase("u", PRODUCTS.pro, "new");
    play.subs.set("old", sub("SUBSCRIPTION_STATE_EXPIRED", 0, "monthly"));
    await ops.handleNotification({ subscriptionNotification: { purchaseToken: "old" } });
    expect(db.store.get("entitlements/u")).toMatchObject({ proUntil: NOW + 365 * 864e5, proPlan: "yearly" });
    play.subs.set("new", sub("SUBSCRIPTION_STATE_EXPIRED", 0, "yearly", "old"));
    await ops.handleNotification({ subscriptionNotification: { purchaseToken: "new" } });
    expect(db.store.get("entitlements/u")).toMatchObject({ proUntil: 0, proPlan: null });
  });
});

describe("a free trip made to try Orbit out", () => {
  beforeEach(async () => {
    await ops.claimTrip("u1", "t1");
    db.store.set("trips/t1", { ownerId: "u1", memberUserIds: ["u1"], plan: "free" });
  });
  it("comes back when it is deleted the same day", async () => {
    expect(await ops.returnFreeTrip("u1", "t1")).toEqual({ returned: true });
    expect(db.store.has("trips/t1")).toBe(false);
    expect(await ops.claimTrip("u1", "t2")).toEqual({ plan: "free" });
  });
  it("doesn't come back once shared, a day later, or for someone else", async () => {
    await expect(ops.returnFreeTrip("u2", "t1")).rejects.toBeInstanceOf(BillingError);
    db.store.set("trips/t1", { ownerId: "u1", memberUserIds: ["u1", "u2"], plan: "free" });
    await expect(ops.returnFreeTrip("u1", "t1")).rejects.toBeInstanceOf(BillingError);
    db.store.set("trips/t1", { ownerId: "u1", memberUserIds: ["u1"], plan: "free" });
    const later = billingOps(db as unknown as Firestore, play, () => NOW + 25 * 3_600_000);
    await expect(later.returnFreeTrip("u1", "t1")).rejects.toBeInstanceOf(BillingError);
    expect(ent("u1")).toMatchObject({ freeTripUsed: true });
  });
});

describe("Pro trips follow their creator's Pro", () => {
  const sub = (state: string, days: number) => ({ subscriptionState: state, lineItems: [{ productId: PRODUCTS.pro, expiryTime: new Date(NOW + days * 864e5).toISOString() }] });
  beforeEach(async () => {
    play.subs.set("s", sub("SUBSCRIPTION_STATE_ACTIVE", 7));
    await ops.verifyPurchase("u1", PRODUCTS.pro, "s");
    const got = await ops.claimTrip("u1", "t1");
    db.store.set("trips/t1", { ownerId: "u1", memberUserIds: ["u1", "u2"], ...got });
    db.store.set("trips/passed", { ownerId: "u1", memberUserIds: ["u1"], plan: "pass" });
  });
  it("lock when a trial ends, while a Trip Pass trip stays unlocked", async () => {
    expect(await ops.tripIsPro("u2", "t1")).toBe(true);
    play.subs.set("s", sub("SUBSCRIPTION_STATE_EXPIRED", 0));
    await ops.handleNotification({ subscriptionNotification: { purchaseToken: "s" } });
    expect(await ops.tripIsPro("u2", "t1")).toBe(false);
    expect(await ops.tripIsPro("u1", "passed")).toBe(true);
  });
  it("carry on with a renewal", async () => {
    play.subs.set("s", sub("SUBSCRIPTION_STATE_ACTIVE", 372));
    await ops.handleNotification({ subscriptionNotification: { purchaseToken: "s" } });
    expect(db.store.get("trips/t1")).toMatchObject({ proUntil: NOW + 372 * 864e5 });
  });
  it("a member's Pro that unlocked a friend's trip keeps it going too", async () => {
    db.store.set("trips/f", { ownerId: "friend", memberUserIds: ["friend", "u1"], plan: "free" });
    await ops.unlockTrip("u1", "f");
    expect(db.store.get("trips/f")).toMatchObject({ plan: "pro", proBy: "u1", proUntil: NOW + 7 * 864e5 });
    play.subs.set("s", sub("SUBSCRIPTION_STATE_ACTIVE", 372));
    await ops.handleNotification({ subscriptionNotification: { purchaseToken: "s" } });
    expect(db.store.get("trips/f")).toMatchObject({ proUntil: NOW + 372 * 864e5 });
  });
});

describe("the current terms", () => {
  const now2 = { terms: 2 };
  it("makes trips free without using anything up", async () => {
    expect(await ops.claimTrip("u1", "a", now2)).toEqual({ plan: "free", terms: 2 });
    expect(await ops.claimTrip("u1", "b", now2)).toEqual({ plan: "free", terms: 2 });
    expect(await ops.claimTrip("u1", "b", now2)).toEqual({ plan: "free", terms: 2 });
    expect(ent("u1")?.freeTripUsed).toBeUndefined();
  });
  it("one client trip is free, the next needs a Big Group Pass", async () => {
    expect(await ops.claimTrip("ag", "a", { terms: 2, agency: true })).toEqual({ plan: "pass", terms: 2, big: true });
    await expect(ops.claimTrip("ag", "b", { terms: 2, agency: true })).rejects.toMatchObject({ reason: "payment-required" });
    play.products.set("big", { purchaseState: 0 });
    await ops.verifyPurchase("ag", PRODUCTS.bigGroup, "big");
    expect(ent("ag")).toMatchObject({ bigCredits: 1 });
    expect(await ops.claimTrip("ag", "b", { terms: 2, agency: true })).toMatchObject({ big: true });
    expect(ent("ag")).toMatchObject({ bigCredits: 0 });
  });
  it("a Big Group Pass raises an unlocked trip too, and a refund takes back only that", async () => {
    db.store.set("trips/t", { ownerId: "u1", memberUserIds: ["u1"], plan: "pass", terms: 2 });
    db.store.set("entitlements/u1", { passCredits: 1 });
    await expect(ops.unlockTrip("u1", "t", true)).rejects.toMatchObject({ reason: "payment-required" });
    play.products.set("big", { purchaseState: 0 });
    await ops.verifyPurchase("u1", PRODUCTS.bigGroup, "big");
    expect(await ops.unlockTrip("u1", "t", true)).toEqual({ plan: "pass", big: true });
    expect(db.store.get("trips/t")).toMatchObject({ plan: "pass", big: true });
    db.store.set("entitlements/u1", { passCredits: 1, bigCredits: 1 });
    await ops.handleNotification({ voidedPurchaseNotification: { purchaseToken: "big" } });
    expect(ent("u1")).toMatchObject({ passCredits: 1, bigCredits: 0 });
  });
  it("older apps are asked to update after the cut-off", async () => {
    const later = billingOps(db as unknown as Firestore, play, () => Date.UTC(2027, 1, 16));
    await expect(later.claimTrip("u1", "z")).rejects.toMatchObject({ message: "Update Orbit to create a trip" });
    expect(await later.claimTrip("u1", "z", now2)).toEqual({ plan: "free", terms: 2 });
  });
});
