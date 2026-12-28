import type { Firestore } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import type { Member, Trip } from "../../lib/types";
import { deleteAccountData, type AccountDeps } from "./accountOps";

/** Just enough of the admin Firestore API for deleteAccountData, in memory. */
class FakeDb {
  store = new Map<string, Record<string, unknown>>();
  collection(path: string) {
    return new FakeCol(this, path);
  }
  async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
    return fn({ get: (r: FakeRef) => r.get(), update: (r: FakeRef, d: Record<string, unknown>) => r.patch(d) });
  }
  async recursiveDelete(ref: FakeRef) {
    for (const k of [...this.store.keys()]) if (k === ref.path || k.startsWith(`${ref.path}/`)) this.store.delete(k);
  }
}

class FakeRef {
  constructor(
    readonly db: FakeDb,
    readonly path: string,
  ) {}
  get id() {
    return this.path.split("/").pop()!;
  }
  collection(name: string) {
    return new FakeCol(this.db, `${this.path}/${name}`);
  }
  async get() {
    const d = this.db.store.get(this.path);
    return { exists: !!d, id: this.id, ref: this, data: () => (d ? structuredClone(d) : undefined) };
  }
  patch(d: Record<string, unknown>) {
    this.db.store.set(this.path, { ...this.db.store.get(this.path), ...structuredClone(d) });
  }
  async delete() {
    this.db.store.delete(this.path);
  }
  async update(d: Record<string, unknown>) {
    this.patch(d);
  }
}

class FakeCol {
  constructor(
    readonly db: FakeDb,
    readonly path: string,
    private filter?: [string, unknown, "array-contains" | "=="],
  ) {}
  doc(id: string) {
    return new FakeRef(this.db, `${this.path}/${id}`);
  }
  where(field: string, op: "array-contains" | "==", value: unknown) {
    return new FakeCol(this.db, this.path, [field, value, op]);
  }
  async get() {
    const depth = this.path.split("/").length + 1;
    const docs = [...this.db.store.entries()]
      .filter(([k]) => k.startsWith(`${this.path}/`) && k.split("/").length === depth)
      .filter(([, v]) => !this.filter || (this.filter[2] === "==" ? v[this.filter[0]] === this.filter[1] : (v[this.filter[0]] as unknown[] | undefined)?.includes(this.filter[1])))
      .map(([k]) => new FakeRef(this.db, k));
    return { docs: await Promise.all(docs.map((r) => r.get())) };
  }
}

const member = (id: string, userId: string | null, role: Member["role"] = "member"): Member => ({ id, name: id, color: "indigo", userId, role, upiId: userId ? `${userId}@upi` : null });

function trip(id: string, over: Partial<Trip>): Trip {
  return { id, name: id, code: `ORB-${id.toUpperCase()}`, startDate: "2026-12-20", days: [], theme: "beach" as Trip["theme"], ownerId: "me", memberUserIds: ["me"], members: [member("m-me", "me", "owner")], createdAt: 1, updatedAt: 1, ...over };
}

describe("deleteAccountData", () => {
  let db: FakeDb;
  let deps: AccountDeps;
  let deletedPrefixes: string[];
  let deletedFiles: string[];
  let deletedUsers: string[];

  beforeEach(() => {
    db = new FakeDb();
    deletedPrefixes = [];
    deletedFiles = [];
    deletedUsers = [];
    deps = {
      db: db as unknown as Firestore,
      deleteFiles: async (p) => void deletedPrefixes.push(p),
      deleteFile: async (p) => void deletedFiles.push(p),
      deleteUser: async (u) => void deletedUsers.push(u),
    };
    const put = (path: string, data: object) => db.store.set(path, structuredClone(data) as Record<string, unknown>);

    // Solo trip with a photo badge, a photo and a registered invite code.
    put("trips/solo", trip("solo", { badge: { kind: "photo", blobKey: "badge-x1", bytes: 10 } }));
    put("trips/solo/photos/p1", { id: "p1" });
    put("inviteCodes/ORB-SOLO", { tripId: "solo" });
    // Shared trip I own, with a friend.
    put("trips/shared", trip("shared", { memberUserIds: ["me", "friend"], members: [member("m-me", "me", "owner"), member("m-fr", "friend")] }));
    put("trips/shared/expenses/e1", { paidBy: "m-me" });
    put("inviteCodes/ORB-SHARED", { tripId: "shared" });
    // Someone else's trip I'm in.
    put("trips/theirs", trip("theirs", { ownerId: "friend", memberUserIds: ["friend", "me"], members: [member("m-fr", "friend", "owner"), member("m-me", "me")] }));
    // An agency kept my rating and my own copy of what I paid there; my friend's copy is not mine to take.
    put("trips/theirs/feedback/me", { overall: 4 });
    put("trips/theirs/statements/me", { price: 100, paid: {} });
    put("trips/theirs/statements/friend", { price: 100, paid: {} });
    // A trip I asked to join.
    put("trips/pending", trip("pending", { ownerId: "x", memberUserIds: ["x"], members: [member("m-x", "x", "owner")], joinRequests: [{ userId: "me", name: "me", email: null, requestedAt: 1 }] }));
    put("users/me/joinRequests/pending", { tripId: "pending", status: "pending" });
    // My own data.
    put("users/me", { name: "me" });
    put("users/me/tripDocs/d1", { tripId: "shared" });
    put("importUsage/me", { day: "2026-12-06", count: 2 });
    // Someone else's data must survive.
    put("users/friend", { name: "friend" });
  });

  it("removes a position the person was sharing on a trip they leave behind, and nobody else's", async () => {
    db.store.set("trips/theirs/positions/me", { uid: "me", lat: 1, lng: 1 });
    db.store.set("trips/theirs/positions/friend", { uid: "friend", lat: 2, lng: 2 });
    db.store.set("trips/shared/beacons/me", { uid: "me", lat: 1, lng: 1, kind: "leader" });
    await deleteAccountData("me", deps);
    expect(db.store.has("trips/theirs/positions/me")).toBe(false);
    expect(db.store.has("trips/shared/beacons/me")).toBe(false);
    expect(db.store.has("trips/theirs/positions/friend")).toBe(true);
  });

  it("deletes solo trips, leaves shared ones, and removes the user's own data", async () => {
    const res = await deleteAccountData("me", deps);
    expect(res).toEqual({ tripsDeleted: 1, tripsLeft: 2 });

    expect(db.store.has("trips/solo")).toBe(false);
    expect(db.store.has("trips/solo/photos/p1")).toBe(false);
    expect(db.store.has("inviteCodes/ORB-SOLO")).toBe(false);
    expect(deletedPrefixes).toContain("trips/solo/");
    expect(deletedFiles).toEqual(["badges/badge-x1"]);

    const shared = db.store.get("trips/shared") as unknown as Trip;
    expect(shared.ownerId).toBe("friend");
    expect(shared.memberUserIds).toEqual(["friend"]);
    expect(shared.members.find((m) => m.id === "m-me")).toMatchObject({ userId: null, upiId: null });
    expect(db.store.has("trips/shared/expenses/e1")).toBe(true);
    expect(db.store.has("inviteCodes/ORB-SHARED")).toBe(true);

    const theirs = db.store.get("trips/theirs") as unknown as Trip;
    expect(theirs.ownerId).toBe("friend");
    expect(theirs.memberUserIds).toEqual(["friend"]);

    expect(db.store.has("trips/theirs/feedback/me")).toBe(false);
    expect(db.store.has("trips/theirs/statements/me")).toBe(false);
    expect(db.store.has("trips/theirs/statements/friend")).toBe(true);

    const pending = db.store.get("trips/pending") as unknown as Trip;
    expect(pending.joinRequests).toEqual([]);

    expect([...db.store.keys()].filter((k) => k.startsWith("users/me"))).toEqual([]);
    expect(db.store.has("importUsage/me")).toBe(false);
    expect(deletedPrefixes).toContain("users/me/");
    expect(db.store.has("users/friend")).toBe(true);
    expect(deletedUsers).toEqual(["me"]);
  });

  it("takes what they bought off the account, and leaves the records that stop a purchase being used twice", async () => {
    const put = (path: string, data: object) => db.store.set(path, structuredClone(data) as Record<string, unknown>);
    put("entitlements/me", { passCredits: 2, proUntil: 9_999_999_999_999, proPlan: "yearly", freeTripUsed: true });
    put("entitlements/friend", { passCredits: 1 });
    put("tripSlots/reserved1", { uid: "me", plan: "pass" });
    put("tripSlots/theirslot", { uid: "friend", plan: "free" });
    put("purchases/tok1", { uid: "me", productId: "trip_pass", quantity: 2 });
    put("purchases/tok2", { uid: "friend", productId: "trip_pass", quantity: 1 });
    put("subscriptions/sub1", { uid: "me", productId: "orbit_pro", state: "SUBSCRIPTION_STATE_ACTIVE", expiry: 9_999_999_999_999 });

    await deleteAccountData("me", deps);

    expect(db.store.has("entitlements/me")).toBe(false);
    expect(db.store.has("tripSlots/reserved1")).toBe(false);
    // The records stay so the same Play token can't be redeemed again, but they no longer name the person
    expect(db.store.get("purchases/tok1")).toMatchObject({ uid: null, accountDeleted: true, productId: "trip_pass" });
    expect(db.store.get("subscriptions/sub1")).toMatchObject({ uid: null, accountDeleted: true });
    // Nobody else's
    expect(db.store.get("entitlements/friend")).toEqual({ passCredits: 1 });
    expect(db.store.has("tripSlots/theirslot")).toBe(true);
    expect(db.store.get("purchases/tok2")).toMatchObject({ uid: "friend" });
  });

  it("removes the forms the person signed on trips that go on, and leaves other people's", async () => {
    const put = (path: string, data: object) => db.store.set(path, structuredClone(data) as Record<string, unknown>);
    put("trips/theirs/signed/v1", { id: "v1", forUid: "me", filledByUid: "me", answers: { h: { yes: true, text: "Asthma" } } });
    put("trips/theirs/signed/v2", { id: "v2", forUid: "me", filledByUid: "friend", replaces: "v1" });
    put("trips/theirs/signed/kid", { id: "kid", forUid: null, filledByUid: "me" });
    put("trips/theirs/signed/fr", { id: "fr", forUid: "friend", filledByUid: "friend" });
    put("trips/theirs/safety/form", { v: 1, title: "Risk form", parts: [] });
    put("trips/theirs/rollCalls/r1", { id: "r1", here: ["m-me"] });
    put("trips/solo/signed/s1", { id: "s1", forUid: "me", filledByUid: "me" });

    await deleteAccountData("me", deps);

    // Every version of their own form is gone, whoever typed it in
    expect(db.store.has("trips/theirs/signed/v1")).toBe(false);
    expect(db.store.has("trips/theirs/signed/v2")).toBe(false);
    // A form they filled in for a child with no phone is the child's; other travellers' forms and the trip's own records stay
    expect(db.store.has("trips/theirs/signed/kid")).toBe(true);
    expect(db.store.has("trips/theirs/signed/fr")).toBe(true);
    expect(db.store.has("trips/theirs/safety/form")).toBe(true);
    expect(db.store.has("trips/theirs/rollCalls/r1")).toBe(true);
    // A trip that is deleted takes its whole safety file with it
    expect([...db.store.keys()].filter((k) => k.startsWith("trips/solo"))).toEqual([]);
  });

  it("can run again after it already finished", async () => {
    await deleteAccountData("me", deps);
    await expect(deleteAccountData("me", deps)).resolves.toEqual({ tripsDeleted: 0, tripsLeft: 0 });
  });

  it("keeps the Auth user if a step fails, so the user can retry", async () => {
    deps.deleteFiles = async () => {
      throw new Error("storage down");
    };
    await expect(deleteAccountData("me", deps)).rejects.toThrow("storage down");
    expect(deletedUsers).toEqual([]);
  });
});
