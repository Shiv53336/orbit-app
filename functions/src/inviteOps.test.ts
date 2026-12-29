import type { Firestore } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import type { JoinRequestRecord } from "../../lib/invites";
import type { Trip } from "../../lib/types";
import { InviteError, inviteOps } from "./inviteOps";

/** Just enough of the admin Firestore API for inviteOps, in memory. */
class FakeDb {
  store = new Map<string, Record<string, unknown>>();
  collection(path: string) {
    return new FakeCol(this, path);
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
  get id() {
    return this.path.split("/").pop()!;
  }
  collection(name: string) {
    return new FakeCol(this.db, `${this.path}/${name}`);
  }
  snap() {
    const d = this.db.store.get(this.path);
    return { exists: !!d, id: this.id, ref: this, data: () => (d ? structuredClone(d) : undefined) };
  }
  async get() {
    return this.snap();
  }
  createNow(data: Record<string, unknown>) {
    if (this.db.store.has(this.path)) throw Object.assign(new Error("ALREADY_EXISTS"), { code: 6 });
    this.db.store.set(this.path, structuredClone(data));
  }
  setNow(data: Record<string, unknown>, opts?: { merge?: boolean }) {
    this.db.store.set(this.path, structuredClone(opts?.merge ? { ...(this.db.store.get(this.path) ?? {}), ...data } : data));
  }
  async update(data: Record<string, unknown>) {
    this.updateNow(data);
  }
  updateNow(data: Record<string, unknown>) {
    if (!this.db.store.has(this.path)) throw new Error("NOT_FOUND");
    this.setNow(data, { merge: true });
  }
  async create(data: Record<string, unknown>) {
    this.createNow(data);
  }
}

class FakeCol {
  constructor(
    readonly db: FakeDb,
    readonly path: string,
    private filter?: [string, unknown],
    private max = Infinity,
  ) {}
  doc(id: string) {
    return new FakeRef(this.db, `${this.path}/${id}`);
  }
  where(field: string, _op: "==", value: unknown) {
    return new FakeCol(this.db, this.path, [field, value], this.max);
  }
  limit(n: number) {
    return new FakeCol(this.db, this.path, this.filter, n);
  }
  async get() {
    const depth = this.path.split("/").length + 1;
    const docs = [...this.db.store.entries()]
      .filter(([p, d]) => p.startsWith(`${this.path}/`) && p.split("/").length === depth && (!this.filter || d[this.filter[0]] === this.filter[1]))
      .slice(0, this.max)
      .map(([p]) => new FakeRef(this.db, p).snap());
    return { size: docs.length, docs };
  }
}

class FakeTx {
  get(ref: FakeRef) {
    return ref.get();
  }
  create(ref: FakeRef, data: Record<string, unknown>) {
    ref.createNow(data);
  }
  set(ref: FakeRef, data: Record<string, unknown>, opts?: { merge?: boolean }) {
    ref.setNow(data, opts);
  }
  update(ref: FakeRef, data: Record<string, unknown>) {
    ref.updateNow(data);
  }
  delete(ref: FakeRef) {
    ref.db.store.delete(ref.path);
  }
}

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: "t1",
  name: "Goa Trip",
  code: "ORB-GOA7K2M",
  startDate: "2026-12-20",
  days: [{ title: "Arrive", stops: [] }],
  theme: "beach" as Trip["theme"],
  ownerId: "owner",
  memberUserIds: ["owner"],
  members: [
    { id: "m1", name: "Shiv", color: "indigo", userId: "owner", role: "owner" },
    { id: "m2", name: "Ravi", color: "violet", userId: null, role: "member" },
  ],
  joinPolicy: "open",
  joinRequests: [],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe("invite function", () => {
  let fake: FakeDb;
  let ops: ReturnType<typeof inviteOps>;
  const put = (path: string, data: object) => fake.store.set(path, structuredClone(data) as Record<string, unknown>);
  const get = <T,>(path: string) => fake.store.get(path) as T | undefined;
  const errCode = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof InviteError ? e.code : String(e)));

  beforeEach(() => {
    fake = new FakeDb();
    ops = inviteOps(fake as unknown as Firestore);
    put("trips/t1", trip());
    put("users/u2", { name: "Ravi", email: "ravi@e.com", upiId: "ravi@upi" });
  });

  it("registers codes and gives a clashing trip a new one", async () => {
    expect(await ops.register("owner", "t1")).toEqual({ code: "ORB-GOA7K2M" });
    expect(get("inviteCodes/ORB-GOA7K2M")).toMatchObject({ tripId: "t1" });
    put("trips/t2", trip({ id: "t2", ownerId: "o2", memberUserIds: ["o2"] }));
    const { code } = await ops.register("o2", "t2");
    expect(code).not.toBe("ORB-GOA7K2M");
    expect(code).toMatch(/^ORB-GOA[A-Z2-9]{8}$/);
    expect(get<Trip>("trips/t2")?.code).toBe(code);
    expect(get("inviteCodes/" + code)).toMatchObject({ tripId: "t2" });
    expect(await errCode(ops.register("stranger", "t1"))).toBe("permission-denied");
  });

  it("looks up a preview, also for codes from before the registry", async () => {
    const { peek } = await ops.peek("ORB-GOA7K2M");
    expect(Object.keys(peek!).sort()).toEqual(["approval", "dayCount", "name", "people", "peopleCount", "places", "startDate"]);
    expect(peek!.people.every((n) => !/\s/.test(n))).toBe(true);
    expect((await ops.peek("ORB-NOPE22")).peek).toBeNull();
    const { trip: p } = await ops.lookup("u2", "ORB-GOA7K2M");
    expect(p).toMatchObject({ id: "t1", name: "Goa Trip", memberUserIds: [] });
    expect(get("inviteCodes/ORB-GOA7K2M")).toMatchObject({ tripId: "t1" });
    expect((await ops.lookup("u2", "ORB-NOPE22")).trip).toBeNull();
  });

  it("joins an open trip with the code, claiming a traveller slot", async () => {
    expect(await errCode(ops.join("u2", {}, "t1", "ORB-WRONG1", null))).toBe("not-found");
    // Says that they really came in now, so the others are told once: a repeated call announces nothing
    expect(await ops.join("u2", {}, "t1", "ORB-GOA7K2M", "m2")).toEqual({ tripId: "t1", joined: true });
    const t = get<Trip>("trips/t1")!;
    expect(t.memberUserIds).toEqual(["owner", "u2"]);
    expect(t.members[1]).toMatchObject({ id: "m2", userId: "u2", upiId: "ravi@upi" });
    expect(await ops.join("u2", {}, "t1", "ORB-GOA7K2M", null)).toEqual({ tripId: "t1" });
    expect(get<Trip>("trips/t1")!.members).toHaveLength(2);
  });

  it("puts someone who joins under a name on the list in their place, not beside it", async () => {
    put("trips/t1", trip({ members: [{ id: "m1", name: "Shiv", color: "indigo", userId: "owner", role: "owner" }, { id: "m2", name: "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli", color: "violet", userId: null, role: "member" }, { id: "m3", name: "Mrs. Asha Kulkarni", color: "sky", userId: null, role: "member" }] }));
    await ops.join("u5", { name: "Wan Nur Aisyah" }, "t1", "ORB-GOA7K2M", null);
    await ops.join("u6", { name: "asha  KULKARNI" }, "t1", "ORB-GOA7K2M", null);
    const t = get<Trip>("trips/t1")!;
    expect(t.members).toHaveLength(3);
    expect(t.members.map((x) => x.userId)).toEqual(["owner", "u5", "u6"]);
    expect(t.members[1].name).toBe("Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli");
  });

  it("keeps a long name whole", async () => {
    const long = "Tengku Abdul Rahman Putra Al-Haj ibni Almarhum Sultan Abdul Hamid Halim Shah the Second";
    expect(long.length).toBeGreaterThan(80);
    await ops.join("u8", { name: long }, "t1", "ORB-GOA7K2M", null);
    expect(get<Trip>("trips/t1")!.members[2].name).toBe(long);
    put("trips/t3", trip({ id: "t3", code: "ORB-ASK2222", joinPolicy: "approval" }));
    await ops.request("u8", { name: long }, "t3", "ORB-ASK2222");
    expect(get<Trip>("trips/t3")!.joinRequests?.[0].name).toBe(long);
  });

  it("takes the name from the sign-in when there's no profile yet", async () => {
    await ops.join("u9", { name: "Neha K", email: "neha@e.com" }, "t1", "ORB-GOA7K2M", null);
    expect(get<Trip>("trips/t1")!.members[2]).toMatchObject({ name: "Neha K", userId: "u9" });
  });

  it("runs the approval flow: request, decline, request again, approve", async () => {
    put("trips/t1", trip({ joinPolicy: "approval" }));
    expect(await errCode(ops.join("u2", {}, "t1", "ORB-GOA7K2M", null))).toBe("failed-precondition");

    expect(await ops.request("u2", {}, "t1", "ORB-GOA7K2M")).toEqual({ status: "pending" });
    expect(get<Trip>("trips/t1")!.joinRequests?.map((r) => r.userId)).toEqual(["u2"]);
    const rec = get<JoinRequestRecord>("users/u2/joinRequests/t1")!;
    expect(rec.status).toBe("pending");
    expect(rec.trip.joinRequests?.map((r) => r.userId)).toEqual(["u2"]);

    expect(await errCode(ops.decide("u2", "t1", "u2", true))).toBe("permission-denied");
    expect(await ops.decide("owner", "t1", "u2", false)).toEqual({ ok: true });
    expect(get<Trip>("trips/t1")!.joinRequests).toEqual([]);
    expect(get<JoinRequestRecord>("users/u2/joinRequests/t1")!.status).toBe("declined");

    await ops.request("u2", {}, "t1", "ORB-GOA7K2M");
    expect(await ops.decide("owner", "t1", "u2", true)).toEqual({ ok: true, approved: true });
    const t = get<Trip>("trips/t1")!;
    expect(t.memberUserIds).toEqual(["owner", "u2"]);
    expect(t.members.find((m) => m.userId === "u2")).toMatchObject({ id: "m2", name: "Ravi" });
    expect(t.joinRequests).toEqual([]);
    expect(get<JoinRequestRecord>("users/u2/joinRequests/t1")!.status).toBe("approved");
    expect(await ops.request("u2", {}, "t1", "ORB-GOA7K2M")).toEqual({ status: "member" });
  });

  it("someone the admin removed can't walk back in with the old code: they ask, and approval lets them in again", async () => {
    put("trips/t1", trip({ removed: ["u2"] }));
    // Their app is shown an approval-only trip, and a plain join is refused
    expect((await ops.lookup("u2", "ORB-GOA7K2M")).trip?.joinPolicy).toBe("approval");
    expect(await errCode(ops.join("u2", {}, "t1", "ORB-GOA7K2M", null))).toBe("failed-precondition");
    expect(get<Trip>("trips/t1")!.memberUserIds).toEqual(["owner"]);
    // Anyone else still joins the open trip with the same code
    put("users/u3", { name: "Meera" });
    await ops.join("u3", {}, "t1", "ORB-GOA7K2M", null);
    expect(get<Trip>("trips/t1")!.memberUserIds).toEqual(["owner", "u3"]);
    // Asking and being approved brings them back, and takes them off the list
    expect(await ops.request("u2", {}, "t1", "ORB-GOA7K2M")).toEqual({ status: "pending" });
    await ops.decide("owner", "t1", "u2", true);
    const t = get<Trip>("trips/t1")!;
    expect(t.memberUserIds).toEqual(["owner", "u3", "u2"]);
    expect(t.removed).toEqual([]);
  });

  it("a join request carries the address the sign-in proved, never one typed into the profile", async () => {
    put("trips/t1", trip({ joinPolicy: "approval" }));
    put("users/u2", { name: "Ravi", email: "the.owner@agency.com" });
    await ops.request("u2", { email: "ravi@e.com", email_verified: true }, "t1", "ORB-GOA7K2M");
    // The proven address, with its middle hidden: the trip's record is read by every member
    const req = get<Trip>("trips/t1")!.joinRequests!;
    expect(req).toMatchObject([{ userId: "u2", email: "r•••i@e.com" }]);
    // And no UPI ID on it at all: that comes from their own profile if they are let in
    expect(Object.keys(req[0])).not.toContain("upiId");
    // No proven address: none is shown, rather than the profile's
    put("trips/t1", trip({ joinPolicy: "approval" }));
    await ops.request("u2", { email: "ravi@e.com", email_verified: false }, "t1", "ORB-GOA7K2M");
    expect(get<Trip>("trips/t1")!.joinRequests).toMatchObject([{ userId: "u2", email: null }]);
  });

  it("someone let in gets their UPI ID from their own profile, as it is then", async () => {
    put("trips/t1", trip({ joinPolicy: "approval" }));
    put("users/u2", { name: "Ravi", upiId: "old@upi" });
    await ops.request("u2", {}, "t1", "ORB-GOA7K2M");
    put("users/u2", { name: "Ravi", upiId: "new@upi" });
    await ops.decide("owner", "t1", "u2", true);
    expect(get<Trip>("trips/t1")!.members.find((m) => m.userId === "u2")).toMatchObject({ upiId: "new@upi" });
  });

  it("lets the requester withdraw", async () => {
    put("trips/t1", trip({ joinPolicy: "approval" }));
    await ops.request("u2", {}, "t1", "ORB-GOA7K2M");
    await ops.withdraw("u2", "t1");
    expect(get<Trip>("trips/t1")!.joinRequests).toEqual([]);
    expect(get("users/u2/joinRequests/t1")).toBeUndefined();
  });

  it("resets the invite link: the old code finds nothing, members stay", async () => {
    await ops.register("owner", "t1");
    expect(await errCode(ops.rotate("u2", "t1"))).toBe("permission-denied");
    const { code } = await ops.rotate("owner", "t1");
    expect(code).not.toBe("ORB-GOA7K2M");
    expect((await ops.lookup("u2", "ORB-GOA7K2M")).trip).toBeNull();
    expect((await ops.lookup("u2", code)).trip).toMatchObject({ id: "t1" });
    expect(await errCode(ops.join("u2", {}, "t1", "ORB-GOA7K2M", null))).toBe("not-found");
    expect(get<Trip>("trips/t1")!.memberUserIds).toEqual(["owner"]);
  });

  it("hands a friends' trip to someone who is on it, and nothing else", async () => {
    await ops.join("u2", {}, "t1", "ORB-GOA7K2M", null);
    expect(await errCode(ops.handover("u2", "t1", "u2"))).toBe("permission-denied");
    expect(await errCode(ops.handover("owner", "t1", "stranger"))).toBe("failed-precondition");
    expect(await errCode(ops.handover("owner", "gone", "u2"))).toBe("not-found");
    expect(await ops.handover("owner", "t1", "u2")).toEqual({ ok: true });
    const t = get<Trip>("trips/t1")!;
    expect(t.ownerId).toBe("u2");
    expect(t.members.filter((m) => m.role === "owner").map((m) => m.userId)).toEqual(["u2"]);
    expect(t.memberUserIds).toEqual(["owner", "u2"]);
    // It is not theirs to give any more
    expect(await errCode(ops.handover("owner", "t1", "owner"))).toBe("permission-denied");
    put("trips/t1", trip({ agency: { ownerId: "owner", name: "Sahyadri Tours" }, memberUserIds: ["owner", "u2"] }));
    expect(await errCode(ops.handover("owner", "t1", "u2"))).toBe("failed-precondition");
  });

  it("on an agency trip a joiner never takes a client's name, tickets or place: they join beside the list", async () => {
    put("trips/t1", trip({ agency: { ownerId: "owner", name: "Sahyadri Tours" } }));
    put("trips/t1/tickets/d1", { id: "d1", forMemberId: "m2", forUid: null });
    put("trips/t1/tickets/d2", { id: "d2", forMemberId: "m9", forUid: null });
    // Asking for Ravi's row by id, and (from the profile) under Ravi's own name
    await ops.join("u2", {}, "t1", "ORB-GOA7K2M", "m2");
    const t = get<Trip>("trips/t1")!;
    expect(t.members.find((m) => m.id === "m2")).toMatchObject({ name: "Ravi", userId: null });
    expect(t.members.filter((m) => m.userId === "u2")).toHaveLength(1);
    expect(t.members).toHaveLength(3);
    // The tickets stay with the name until the agency links the person to it
    expect(get("trips/t1/tickets/d1")).toMatchObject({ forUid: null });
    expect(get("trips/t1/tickets/d2")).toMatchObject({ forUid: null });
  });

  it("on an agency trip the code shows a stranger no client names", async () => {
    put("trips/t1", trip({ agency: { ownerId: "owner", name: "Sahyadri Tours" } }));
    const seen = (await ops.lookup("u2", "ORB-GOA7K2M")).trip!;
    expect(seen.members.map((m) => m.name)).toEqual(["Shiv"]);
    // A friends' trip still lists the names, so someone can say which one they are
    put("trips/t1", trip());
    expect((await ops.lookup("u2", "ORB-GOA7K2M")).trip!.members.map((m) => m.name)).toEqual(["Shiv", "Ravi"]);
  });

  it("an approved request on an agency trip joins beside the list too", async () => {
    put("trips/t1", trip({ agency: { ownerId: "owner", name: "Sahyadri Tours" }, joinPolicy: "approval" }));
    await ops.request("u2", {}, "t1", "ORB-GOA7K2M");
    await ops.decide("owner", "t1", "u2", true);
    const t = get<Trip>("trips/t1")!;
    expect(t.members.find((m) => m.id === "m2")).toMatchObject({ userId: null });
    expect(t.memberUserIds).toEqual(["owner", "u2"]);
  });
});
