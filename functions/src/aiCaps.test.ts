import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it, vi } from "vitest";
import { AI_CAP_DEFAULTS, aiCaps, capsFromEnv } from "./aiCaps";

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
const HOUR = 3_600_000;

describe("AI caps", () => {
  it("Running-late advice has a daily cap per person, and a much smaller one when no trip is named", async () => {
    const { db } = fakeDb();
    const caps = aiCaps(db, { advicePerUser: 3, adviceNoTrip: 1, everyone: 100 });
    for (let i = 0; i < 3; i++) expect(await caps.adviceSpent("u1", true, i)).toBe(false);
    expect(await caps.adviceSpent("u1", true, 10)).toBe(true);
    // Someone else still has theirs
    expect(await caps.adviceSpent("u2", true, 10)).toBe(false);
    // No trip named: one, then no more that day
    expect(await caps.adviceSpent("u3", false, 0)).toBe(false);
    expect(await caps.adviceSpent("u3", false, 1)).toBe(true);
    // A day later the count starts again
    expect(await caps.adviceSpent("u1", true, 25 * HOUR)).toBe(false);
  });

  it("one count for everyone stops the day's spend, whatever number of accounts ask", async () => {
    const { db } = fakeDb();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const caps = aiCaps(db, { advicePerUser: 40, adviceNoTrip: 3, everyone: 5 });
    for (let i = 0; i < 5; i++) expect(await caps.budgetSpent(i)).toBe(false);
    expect(await caps.budgetSpent(6)).toBe(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("AI daily budget reached"));
    expect(await caps.budgetSpent(25 * HOUR)).toBe(false);
    log.mockRestore();
  });

  it("goes ahead when the store can't be reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = () => ({ collection: () => ({ doc: () => ({}) }), runTransaction: async () => Promise.reject(new Error("down")) }) as unknown as Firestore;
    const caps = aiCaps(broken);
    expect(await caps.budgetSpent()).toBe(false);
    expect(await caps.adviceSpent("u1", true)).toBe(false);
    log.mockRestore();
  });

  it("reads its figures from the environment, and keeps the defaults for anything unreadable", () => {
    expect(capsFromEnv({})).toEqual(AI_CAP_DEFAULTS);
    expect(capsFromEnv({ ADVICE_DAILY_LIMIT: "10", AI_GLOBAL_DAILY_LIMIT: "500", ADVICE_NO_TRIP_DAILY_LIMIT: "0" })).toEqual({ advicePerUser: 10, adviceNoTrip: 3, everyone: 500 });
  });
});
