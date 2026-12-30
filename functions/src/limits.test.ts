import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import { makeLimiter } from "../../lib/invites";
import { countingMisses, durableLimiter, overLimit } from "./limits";

/** Just enough of the admin Firestore API for the limiter, in memory. */
function fakeDb() {
  const store = new Map<string, Record<string, unknown>>();
  const db = {
    collection: (col: string) => ({ doc: (id: string) => ({ path: `${col}/${id}`, get: async () => ({ data: () => store.get(`${col}/${id}`) }) }) }),
    runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>) =>
      fn({
        get: async (ref: { path: string }) => ({ data: () => store.get(ref.path) }),
        set: (ref: { path: string }, data: Record<string, unknown>) => void store.set(ref.path, data),
      }),
  };
  return { store, db: () => db as unknown as Firestore };
}

describe("durable rate limit", () => {
  it("counts across limiters, as it would across server instances and restarts", async () => {
    const { db } = fakeDb();
    // Two instances of the function, each with its own memory
    const a = durableLimiter(db, "lookup", 3, 1000);
    const b = durableLimiter(db, "lookup", 3, 1000);
    expect(await a.hit("u1", 0)).toBe(false);
    expect(await b.hit("u1", 10)).toBe(false);
    expect(await a.hit("u1", 20)).toBe(false);
    expect(await b.hit("u1", 30)).toBe(true);
    expect(await a.hit("u1", 40)).toBe(true);
    // Someone else is not held back, and neither is another kind of call
    expect(await a.hit("u2", 40)).toBe(false);
    expect(await durableLimiter(db, "peek", 3, 1000).hit("u1", 40)).toBe(false);
  });

  it("opens a new window once the old one has passed", async () => {
    const { db } = fakeDb();
    const l = durableLimiter(db, "lookup", 1, 1000);
    expect(await l.hit("u1", 0)).toBe(false);
    expect(await l.hit("u1", 999)).toBe(true);
    expect(await l.hit("u1", 1000)).toBe(false);
  });

  it("stores no user id or address, and a date for the database to delete the record by", async () => {
    const { db, store } = fakeDb();
    await durableLimiter(db, "peek", 5, 1000).hit("203.0.113.7", 5000);
    const [[path, data]] = [...store.entries()];
    expect(path).toMatch(/^rateLimits\/peek_[0-9a-f]{32}$/);
    expect(JSON.stringify([path, data])).not.toContain("203.0.113.7");
    expect(data).toMatchObject({ start: 5000, count: 1 });
    expect((data.expireAt as Date).getTime()).toBe(5000 + 1000 + 86_400_000);
  });

  it("falls back to the in-memory limit when the database can't be reached", async () => {
    const down = { hit: async () => Promise.reject(new Error("unavailable")), over: async () => Promise.reject(new Error("unavailable")) };
    const quick = makeLimiter(2, 1000);
    expect(await overLimit(quick, down, "u1", 0)).toBe(false);
    expect(await overLimit(quick, down, "u1", 1)).toBe(false);
    expect(await overLimit(quick, down, "u1", 2)).toBe(true);
  });
});

describe("looking up an invite from a shared address", () => {
  const WINDOW = 10 * 60_000;
  const HOTEL = "203.0.113.7";
  const rig = (db: () => Firestore) => {
    const quick = makeLimiter(60, WINDOW);
    const misses = durableLimiter(db, "peek", 15, WINDOW);
    let looked = 0;
    const ask = (good: boolean, now: number) => countingMisses(quick, misses, HOTEL, async () => (looked++, good ? "Goa" : null), (r) => r === null, now);
    return { ask, looked: () => looked };
  };

  it("two buses on one hotel wifi all see the trip, and it stores nothing about them", async () => {
    const { db, store } = fakeDb();
    const { ask } = rig(db);
    const seen = [];
    for (let i = 0; i < 100; i++) seen.push(await ask(true, i * 1000));
    expect(seen.every((r) => r?.found === "Goa")).toBe(true);
    expect(store.size).toBe(0);
  });

  it("a full bus opening it in the same moment all see it", async () => {
    const { ask } = rig(fakeDb().db);
    const seen = await Promise.all(Array.from({ length: 50 }, () => ask(true, 5)));
    expect(seen.every((r) => r?.found === "Goa")).toBe(true);
  });

  it("someone guessing codes is stopped after 15 wrong ones, on every server and for right ones too", async () => {
    const { db } = fakeDb();
    const a = rig(db);
    const b = rig(db);
    for (let i = 0; i < 15; i++) expect(await (i % 2 ? a : b).ask(false, i)).toEqual({ found: null });
    expect(await a.ask(false, 20)).toBeNull();
    expect(await b.ask(true, 21)).toBeNull();
    expect(a.looked() + b.looked()).toBe(15);
    expect(await a.ask(true, WINDOW + 1)).toEqual({ found: "Goa" });
  });

  it("a burst of guesses is held to the looks one server takes at once", async () => {
    const { ask, looked } = rig(fakeDb().db);
    await Promise.all(Array.from({ length: 500 }, () => ask(false, 5)));
    expect(looked()).toBe(60);
  });

  it("a lookup that failed is not held against anyone", async () => {
    const { db } = fakeDb();
    const quick = makeLimiter(1, WINDOW);
    const misses = durableLimiter(db, "peek", 1, WINDOW);
    await expect(countingMisses(quick, misses, HOTEL, () => Promise.reject(new Error("down")), () => true, 1)).rejects.toThrow("down");
    expect(await countingMisses(quick, misses, HOTEL, async () => "Goa", () => false, 2)).toEqual({ found: "Goa" });
  });
});
