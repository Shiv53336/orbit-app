import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import { makeLimiter } from "../../lib/invites";
import { durableLimiter, overLimit } from "./limits";

/** Just enough of the admin Firestore API for the limiter, in memory. */
function fakeDb() {
  const store = new Map<string, Record<string, unknown>>();
  const db = {
    collection: (col: string) => ({ doc: (id: string) => ({ path: `${col}/${id}` }) }),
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
    const down = { hit: async () => Promise.reject(new Error("unavailable")) };
    const quick = makeLimiter(2, 1000);
    expect(await overLimit(quick, down, "u1", 0)).toBe(false);
    expect(await overLimit(quick, down, "u1", 1)).toBe(false);
    expect(await overLimit(quick, down, "u1", 2)).toBe(true);
  });
});
