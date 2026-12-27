import { afterEach, describe, expect, it, vi } from "vitest";
import { EARLY_FETCH, SHARE_API, sharedView, type SharedTrip } from "./shareLink";
import { cachedShared, cacheShared, fetchShared, sharedUrl } from "./shareView";
import type { Trip } from "./types";

const ID = "Xk3mQ9vT2bLp7RzW4cYh8NdA";
const copy: SharedTrip = sharedView(
  { id: "t", name: "Goa", code: "ORB-GOA", startDate: "2026-12-20", days: [{ title: "Arrive", stops: [{ id: "s", time: "10:00", place: "Airport", note: "" }] }], theme: "ocean", ownerId: "o", memberUserIds: ["o"], members: [], createdAt: 1, updatedAt: 1 } as Trip,
  77,
);
/** The copy as Firestore's REST API sends it. */
const rest = {
  fields: {
    v: { integerValue: "1" },
    name: { stringValue: "Goa" },
    startDate: { stringValue: "2026-12-20" },
    cover: { stringValue: "beach" },
    by: { stringValue: "the organiser" },
    updatedAt: { integerValue: "77" },
    days: { arrayValue: { values: [{ mapValue: { fields: { title: { stringValue: "Arrive" }, stops: { arrayValue: { values: [{ mapValue: { fields: { time: { stringValue: "10:00" }, place: { stringValue: "Airport" } } } }] } } } } }] } },
  },
};
const answer = (status: number, body: unknown = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const g = globalThis as unknown as Record<string, unknown>;

afterEach(() => {
  delete g.__orbitShared;
  vi.useRealTimers();
});

describe("opening a view-only link", () => {
  it("asks Firestore for that one copy, with no sign-in", async () => {
    const seen: { url: string; init: unknown }[] = [];
    const trip = await fetchShared(ID, SHARE_API, async (url, init) => {
      seen.push({ url, init });
      return answer(200, rest);
    });
    expect(trip).toEqual(copy);
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe(`https://firestore.googleapis.com/v1/projects/orbit-7ae96/databases/(default)/documents/sharedTrips/${ID}`);
    expect(seen[0].init).toMatchObject({ credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
    expect(sharedUrl(ID)).toBe(seen[0].url);
  });

  it("a link that was turned off reads as gone", async () => {
    expect(await fetchShared(ID, SHARE_API, async () => answer(404))).toBeNull();
  });

  it("never asks for something that isn't a link id", async () => {
    let asked = 0;
    const count = async () => (asked++, answer(200, rest));
    for (const bad of ["", "short", "../../trips/t", `${ID}/../x`, "a b".repeat(10)]) expect(await fetchShared(bad, SHARE_API, count)).toBeNull();
    expect(asked).toBe(0);
  });

  it("says so when the server can't be reached or answers oddly", async () => {
    await expect(fetchShared(ID, SHARE_API, async () => Promise.reject(new TypeError("Failed to fetch")))).rejects.toThrow();
    await expect(fetchShared(ID, SHARE_API, async () => answer(403))).rejects.toThrow("403");
    await expect(fetchShared(ID, SHARE_API, async () => answer(500))).rejects.toThrow("500");
    await expect(fetchShared(ID, SHARE_API, async () => answer(200, { fields: { v: { integerValue: "9" } } }))).rejects.toThrow("read");
    await expect(fetchShared(ID, SHARE_API, async () => answer(200, null))).rejects.toThrow("read");
  });

  it("gives up on a server that never answers", async () => {
    vi.useFakeTimers();
    const hung = fetchShared(ID, SHARE_API, () => new Promise(() => undefined), 5000);
    const check = expect(hung).rejects.toThrow("too long");
    await vi.advanceTimersByTimeAsync(5001);
    await check;
  });

  it("uses the request the page started early, once, and only for the same link", async () => {
    let asked = 0;
    const direct = async () => (asked++, answer(404));
    g.__orbitShared = { id: ID, res: Promise.resolve(answer(200, rest)) };
    expect(await fetchShared(ID, SHARE_API, direct)).toEqual(copy);
    expect(asked).toBe(0);
    expect(g.__orbitShared).toBeUndefined();
    // Try again: a fresh request
    expect(await fetchShared(ID, SHARE_API, direct)).toBeNull();
    expect(asked).toBe(1);
    // An early request for another link is not this link's answer
    g.__orbitShared = { id: "Zz9mQ9vT2bLp7RzW4cYh8NdB", res: Promise.resolve(answer(200, rest)) };
    expect(await fetchShared(ID, SHARE_API, direct)).toBeNull();
    expect(asked).toBe(2);
    // An early request that failed is asked again
    g.__orbitShared = { id: ID, res: Promise.reject(new TypeError("Failed to fetch")) };
    expect(await fetchShared(ID, SHARE_API, async () => answer(200, rest))).toEqual(copy);
  });

  it("the early script asks for the link in the address, and for nothing when there is none", () => {
    const run = (hash: string) => {
      const calls: { url: string; init: Record<string, string> }[] = [];
      const window: Record<string, unknown> = {};
      const fetch = (url: string, init: Record<string, string>) => (calls.push({ url, init }), "pending");
      new Function("window", "location", "fetch", EARLY_FETCH)(window, { hash }, fetch);
      return { calls, early: window.__orbitShared as { id: string; res: unknown } | undefined };
    };
    const hit = run(`#${ID}/ORB-GOA7K2M`);
    expect(hit.calls).toEqual([{ url: sharedUrl(ID), init: { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" } }]);
    expect(hit.early).toEqual({ id: ID, res: "pending" });
    expect(run(`#${ID}`).calls).toHaveLength(1);
    for (const hash of ["", "#", "#short", "#../../trips/t", `#${ID}%2F..`, `#${ID}?x=1`, "#join-ORB-GOA7K2M"]) {
      const miss = run(hash);
      expect(miss.calls, hash).toEqual([]);
      expect(miss.early).toBeUndefined();
    }
  });
});

describe("the copy kept on the device", () => {
  it("is there for the next visit, and goes when the link is gone", () => {
    expect(cachedShared(ID)).toBeNull();
    cacheShared(ID, copy);
    expect(cachedShared(ID)).toEqual(copy);
    cacheShared(ID, null);
    expect(cachedShared(ID)).toBeNull();
  });
  it("is read back through the same filter as a fresh one", () => {
    cacheShared(ID, { ...copy, members: [{ name: "Asha" }] } as unknown as SharedTrip);
    expect(JSON.stringify(cachedShared(ID))).not.toContain("Asha");
    cacheShared(ID, null);
    cacheShared("not an id", copy);
    expect(cachedShared("not an id")).toBeNull();
  });
});
