import type { Firestore } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it } from "vitest";
import { SHARE_ID, type SharedTrip, type ShareState } from "../../lib/shareLink";
import type { Trip } from "../../lib/types";
import { shareAffected, ShareError, shareOps, tripArg } from "./shareOps";

/** Just enough of the admin Firestore API for shareOps, in memory. */
class FakeDb {
  store = new Map<string, Record<string, unknown>>();
  writes = 0;
  collection(path: string) {
    return { doc: (id: string) => new FakeRef(this, `${path}/${id}`) };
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
  snap() {
    const d = this.db.store.get(this.path);
    return { exists: !!d, ref: this, data: () => (d ? structuredClone(d) : undefined) };
  }
}

class FakeTx {
  private wrote = false;
  async get(ref: FakeRef) {
    if (this.wrote) throw new Error("Firestore transactions require all reads to be executed before all writes");
    return ref.snap();
  }
  set(ref: FakeRef, data: Record<string, unknown>) {
    this.wrote = true;
    ref.db.writes++;
    ref.db.store.set(ref.path, structuredClone(data));
  }
  delete(ref: FakeRef) {
    this.wrote = true;
    ref.db.writes++;
    ref.db.store.delete(ref.path);
  }
}

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: "t1",
  name: "Goa Trip",
  code: "ORB-GOA7K2M",
  startDate: "2026-12-20",
  days: [{ title: "Arrive", stay: "Palolem", stops: [{ id: "s1", time: "10:00", place: "Airport", note: "Asha lands at 9, call 5550100" }] }],
  theme: "ocean",
  ownerId: "owner",
  memberUserIds: ["owner", "asha"],
  members: [
    { id: "m1", name: "Shiv Kumar", color: "indigo", userId: "owner", role: "owner", upiId: "shiv@upi" },
    { id: "m2", name: "Asha", color: "violet", userId: "asha", role: "member" },
  ],
  joinPolicy: "open",
  joinRequests: [],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe("share function", () => {
  let fake: FakeDb;
  let ops: ReturnType<typeof shareOps>;
  let clock: number;
  let made: string[];
  const put = (path: string, data: object) => fake.store.set(path, structuredClone(data) as Record<string, unknown>);
  const get = <T,>(path: string) => fake.store.get(path) as T | undefined;
  const errCode = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof ShareError ? e.code : String(e)));
  const copies = () => [...fake.store.keys()].filter((k) => k.startsWith("sharedTrips/"));

  beforeEach(() => {
    fake = new FakeDb();
    clock = 1000;
    made = [];
    ops = shareOps(
      fake as unknown as Firestore,
      () => {
        const id = `link${String(made.length + 1).padStart(20, "0")}`;
        made.push(id);
        return id;
      },
      () => clock,
    );
    put("trips/t1", trip());
  });

  it("is off until the organiser turns it on", async () => {
    expect(copies()).toEqual([]);
    expect(get("tripShares/t1")).toBeUndefined();
    expect(await ops.sync("t1")).toBe("none");
    expect(copies()).toEqual([]);
  });

  it("turning it on makes the link and its cleaned copy", async () => {
    const { id } = await ops.on("owner", "t1");
    expect(id).toMatch(SHARE_ID);
    expect(get<ShareState>("tripShares/t1")).toEqual({ id, byUid: "owner", at: 1000 });
    expect(get<SharedTrip>(`sharedTrips/${id}`)).toEqual({
      v: 1,
      name: "Goa Trip",
      startDate: "2026-12-20",
      cover: "coast",
      by: "Shiv",
      days: [{ title: "Arrive", stay: "Palolem", stops: [{ time: "10:00", place: "Airport" }] }],
      updatedAt: 1000,
    });
    // The copy doesn't say which trip it is, and carries none of the private parts
    const stored = JSON.stringify(get(`sharedTrips/${id}`));
    for (const leak of ["t1", "ORB-", "owner", "asha", "Asha", "Kumar", "upi", "5550100", "lands"]) expect(stored, leak).not.toContain(leak);
  });

  it("real ids come from the secure random source", async () => {
    const real = shareOps(fake as unknown as Firestore);
    const { id } = await real.on("owner", "t1");
    expect(id).toHaveLength(24);
    expect(id).toMatch(SHARE_ID);
  });

  it("only the people who run the trip turn it on or off", async () => {
    expect(await errCode(ops.on("asha", "t1"))).toBe("permission-denied");
    expect(await errCode(ops.on("stranger", "t1"))).toBe("permission-denied");
    expect(await errCode(ops.on("owner", "nope"))).toBe("not-found");
    expect(copies()).toEqual([]);

    put("trips/a1", trip({ id: "a1", agency: { ownerId: "owner", name: "Sahyadri Treks", leaders: ["ravi"] }, memberUserIds: ["owner", "ravi", "asha"] }));
    expect(await errCode(ops.on("asha", "a1"))).toBe("permission-denied");
    const { id } = await ops.on("ravi", "a1"); // a tour leader
    expect(get<SharedTrip>(`sharedTrips/${id}`)).toMatchObject({ by: "Sahyadri Treks", agency: { name: "Sahyadri Treks" } });
    expect(await errCode(ops.off("asha", "a1"))).toBe("permission-denied");
    expect(get(`sharedTrips/${id}`)).toBeDefined();
    expect(await ops.off("owner", "a1")).toEqual({ ok: true });
    expect(get(`sharedTrips/${id}`)).toBeUndefined();
  });

  it("turning it on twice keeps the same link", async () => {
    const first = await ops.on("owner", "t1");
    clock = 2000;
    expect(await ops.on("owner", "t1")).toEqual(first);
    expect(made).toHaveLength(1);
    expect(copies()).toHaveLength(1);
    expect(get<ShareState>("tripShares/t1")?.at).toBe(1000);
  });

  it("turning it off stops the link at once, and turning it on again makes a new one", async () => {
    const first = await ops.on("owner", "t1");
    expect(await ops.off("owner", "t1")).toEqual({ ok: true });
    expect(get(`sharedTrips/${first.id}`)).toBeUndefined();
    expect(get("tripShares/t1")).toBeUndefined();
    expect(copies()).toEqual([]);
    // A change to the plan after that brings nothing back
    put("trips/t1", trip({ name: "Goa again" }));
    expect(await ops.sync("t1")).toBe("none");
    expect(copies()).toEqual([]);

    const second = await ops.on("owner", "t1");
    expect(second.id).not.toBe(first.id);
    expect(get(`sharedTrips/${first.id}`)).toBeUndefined();
    expect(get<SharedTrip>(`sharedTrips/${second.id}`)?.name).toBe("Goa again");
    // Off when it is already off is fine
    await ops.off("owner", "t1");
    expect(await ops.off("owner", "t1")).toEqual({ ok: true });
  });

  it("follows the plan when it changes", async () => {
    const { id } = await ops.on("owner", "t1");
    const next = trip();
    next.days[0].stops.push({ id: "s2", time: "13:30", place: "Lunch at the shack", note: "Ravi pays" });
    next.days.push({ title: "Beach day", stops: [] });
    put("trips/t1", next);
    clock = 5000;
    expect(await ops.sync("t1")).toBe("updated");
    const copy = get<SharedTrip>(`sharedTrips/${id}`)!;
    expect(copy.days).toEqual([
      {
        title: "Arrive",
        stay: "Palolem",
        stops: [
          { time: "10:00", place: "Airport" },
          { time: "13:30", place: "Lunch at the shack" },
        ],
      },
      { title: "Beach day", stops: [] },
    ]);
    expect(copy.updatedAt).toBe(5000);
    expect(JSON.stringify(copy)).not.toContain("Ravi");
  });

  it("writes nothing when what changed isn't shared", async () => {
    const { id } = await ops.on("owner", "t1");
    const ticked = trip();
    ticked.days[0].stops[0].done = true;
    ticked.members.push({ id: "m3", name: "Meera", color: "sky", userId: null, role: "member" });
    put("trips/t1", ticked);
    clock = 9000;
    const before = fake.writes;
    expect(await ops.sync("t1")).toBe("same");
    expect(fake.writes).toBe(before);
    expect(get<SharedTrip>(`sharedTrips/${id}`)?.updatedAt).toBe(1000);
    expect(shareAffected(trip(), ticked)).toBe(false);
  });

  it("a copy that went missing is made again", async () => {
    const { id } = await ops.on("owner", "t1");
    fake.store.delete(`sharedTrips/${id}`);
    expect(await ops.sync("t1")).toBe("updated");
    expect(get<SharedTrip>(`sharedTrips/${id}`)?.name).toBe("Goa Trip");
  });

  it("goes away with the trip", async () => {
    const { id } = await ops.on("owner", "t1");
    fake.store.delete("trips/t1");
    expect(await ops.sync("t1")).toBe("removed");
    expect(get(`sharedTrips/${id}`)).toBeUndefined();
    expect(get("tripShares/t1")).toBeUndefined();
    expect(await errCode(ops.off("owner", "t1"))).toBe("not-found");
  });

  it("the trigger only looks when something shared may have changed", () => {
    const moved = trip();
    moved.days[0].stops[0].time = "11:00";
    expect(shareAffected(trip(), moved)).toBe(true);
    expect(shareAffected(trip(), trip({ name: "Goa 2027" }))).toBe(true);
    expect(shareAffected(trip(), trip({ updatedAt: 99, pay: { price: 100, currency: "INR", paid: { m2: 100 } } }))).toBe(false);
    expect(shareAffected(undefined, trip())).toBe(true); // created
    expect(shareAffected(trip(), undefined)).toBe(true); // deleted
  });

  it("checks the trip id it is given", () => {
    expect(tripArg("mb1x2y3z4")).toBe("mb1x2y3z4");
    for (const bad of [undefined, "", "a/b", "../x", "x".repeat(80), 7]) expect(() => tripArg(bad)).toThrow(ShareError);
  });
});
