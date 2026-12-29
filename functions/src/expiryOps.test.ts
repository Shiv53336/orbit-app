import { describe, expect, it, vi } from "vitest";
import { nextStep, runExpiry } from "./expiryOps";

const DAY = 86_400_000;
const NOW = Date.UTC(2027, 5, 1);
const trip = (days: number, x = {}) => ({ name: "Goa", ownerId: "a", plan: "free" as const, terms: 2, keepUntil: NOW + days * DAY, memberUserIds: ["a", "b"], ...x });

describe("nextStep", () => {
  it("reminds at 30, 7 and 1 days, once each", () => {
    expect(nextStep(trip(31), 5, {}, NOW)).toBeNull();
    expect(nextStep(trip(30), 5, {}, NOW)).toMatchObject({ do: "remind", mark: 30 });
    expect(nextStep(trip(20), 5, { sent: [30], firstAt: 1, lastAt: 1 }, NOW)).toBeNull();
    expect(nextStep(trip(7), 5, { sent: [30] }, NOW)).toMatchObject({ mark: 7 });
    expect(nextStep(trip(1), 5, { sent: [30, 7] }, NOW)).toMatchObject({ mark: 1 });
  });
  it("removes after the date, only after a week's notice and the last reminder", () => {
    const ok = { sent: [30, 7, 1], firstAt: NOW - 30 * DAY, lastAt: NOW - DAY };
    expect(nextStep(trip(0), 5, ok, NOW)).toMatchObject({ do: "remove" });
    expect(nextStep(trip(-40), 5, {}, NOW)).toMatchObject({ do: "remind", mark: 7 });
    expect(nextStep(trip(-40), 5, { sent: [7], firstAt: NOW - 3 * DAY, lastAt: NOW - 3 * DAY }, NOW)).toBeNull();
    expect(nextStep(trip(-40), 5, { sent: [7], firstAt: NOW - 6 * DAY, lastAt: NOW - 6 * DAY }, NOW)).toMatchObject({ do: "remind", mark: 1 });
    expect(nextStep(trip(0), 5, { ...ok, lastAt: NOW - 1000 }, NOW)).toBeNull();
  });
  it("leaves alone trips from before these terms, trips with no photos, and running Pro trips", () => {
    expect(nextStep(trip(-5, { terms: undefined }), 5, {}, NOW)).toBeNull();
    expect(nextStep(trip(-5), 0, {}, NOW)).toBeNull();
    expect(nextStep(trip(-5, { plan: "pro", proUntil: NOW + 10 * DAY }), 5, {}, NOW)).toBeNull();
    expect(nextStep(trip(-5, { photosGone: 1 }), 5, {}, NOW)).toBeNull();
  });
});

/** Which trips the last run read from the database */
const read: string[] = [];

/** Just enough Firestore: trips with two meta documents each */
function fake(trips: Record<string, ReturnType<typeof trip>>, meta: Record<string, Record<string, unknown>>) {
  const ref = (id: string) => ({
    get: async () => ({ data: () => trips[id] }),
    update: async (p: object) => void Object.assign(trips[id], p),
    collection: () => ({ doc: (m: string) => ({ get: async () => ({ data: () => meta[`${id}/${m}`] }), set: async (v: Record<string, unknown>) => void (meta[`${id}/${m}`] = v) }) }),
  });
  // The query's own conditions are applied, as Firestore would: only matching trips are read
  const query = (tests: ((t: Record<string, unknown>) => boolean)[]) => ({
    where: (field: string, op: string, value: number) => query([...tests, (t) => (op === "<=" ? Number(t[field]) <= value : op === ">" ? Number(t[field]) > value : true)]),
    get: async () => {
      const ids = Object.keys(trips).filter((id) => tests.every((ok) => ok(trips[id] as unknown as Record<string, unknown>)));
      read.push(...ids);
      return { docs: ids.map((id) => ({ id, ref: ref(id), data: () => ({ ...trips[id] }) })) };
    },
  });
  return { collection: () => query([]) } as never;
}
const world = () => ({
  trips: { old: trip(0), soon: trip(7) } as Record<string, ReturnType<typeof trip>>,
  meta: { "old/photos": { count: 3 }, "soon/photos": { count: 2 }, "old/expiry": { sent: [30, 7, 1], firstAt: NOW - 30 * DAY, lastAt: NOW - DAY } } as Record<string, Record<string, unknown>>,
});

describe("runExpiry", () => {
  it("reads the trips whose photos leave soon or left lately, not every trip that ever expired", async () => {
    read.length = 0;
    const w = world();
    w.trips.longGone = trip(-400, { photosGone: NOW - 399 * DAY });
    w.trips.stuck = trip(-45);
    w.trips.future = trip(200);
    await runExpiry("list", { db: fake(w.trips, w.meta), deleteFiles: vi.fn(), push: vi.fn(), now: () => NOW });
    expect(read.sort()).toEqual(["old", "soon"]);
  });

  it("in list mode only reports", async () => {
    const w = world();
    const before = JSON.stringify(w);
    const deps = { deleteFiles: vi.fn(), push: vi.fn(), now: () => NOW };
    const steps = await runExpiry("list", { db: fake(w.trips, w.meta), ...deps });
    expect(steps.map((s) => [s.tripId, s.do])).toEqual([["old", "remove"], ["soon", "remind"]]);
    expect([deps.deleteFiles.mock.calls.length, deps.push.mock.calls.length, JSON.stringify(w)]).toEqual([0, 0, before]);
  });
  it("when on, removes only photo files and reminds everyone once", async () => {
    const w = world();
    const deps = { deleteFiles: vi.fn(async () => {}), push: vi.fn(async () => {}), now: () => NOW };
    await runExpiry("on", { db: fake(w.trips, w.meta), ...deps });
    expect(deps.deleteFiles.mock.calls).toEqual([["trips/old/files/photo-old-"]]);
    expect(deps.push).toHaveBeenCalledWith(["a", "b"], expect.objectContaining({ tripId: "soon", title: "Save your photos from Goa" }));
    expect(await runExpiry("on", { db: fake(w.trips, w.meta), ...deps })).toEqual([]);
  });
});
