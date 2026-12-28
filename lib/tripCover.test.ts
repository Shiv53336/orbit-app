import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyChange, same, type TripChange } from "./merge";
import type { Trip, TripBadge } from "./types";

/** A repository that saves only the difference from `base`, as the cloud one does (lib/repo/firebase.ts updateTrip) */
const cloud = vi.hoisted(() => ({ trip: null as unknown, files: new Set<string>() }));
vi.mock("./hooks", () => ({ forgetBlobUrl: () => undefined }));
vi.mock("./repo", () => ({
  repo: () => ({
    listenTrip: (_id: string, cb: (t: Trip | null) => void) => (cb(cloud.trip as Trip), () => undefined),
    updateTrip: async (_id: string, patch: Partial<Trip>, base?: Trip) => {
      const from = (base ?? cloud.trip) as Trip;
      const change: TripChange = { before: {}, after: {} };
      for (const k of Object.keys(patch) as (keyof Trip)[]) {
        if (same(from[k], patch[k])) continue;
        Object.assign(change.before, { [k]: from[k] });
        Object.assign(change.after, { [k]: patch[k] });
      }
      cloud.trip = { ...(cloud.trip as Trip), ...applyChange(change, cloud.trip as Trip) };
    },
    deleteBlob: async (key: string) => void cloud.files.delete(key),
  }),
}));

import { swapCover } from "./tripCover";

const photo = (blobKey: string): TripBadge => ({ kind: "photo", blobKey, bytes: 1 });
const icon: TripBadge = { kind: "icon", icon: "tent", color: "emerald" };
const trip = (badge: TripBadge) => ({ id: "t", name: "Goa", theme: "orbit", badge, days: [], members: [] }) as unknown as Trip;
const now = () => cloud.trip as Trip;

beforeEach(() => {
  vi.useFakeTimers();
  cloud.files = new Set(["old", "new"]);
  cloud.trip = trip(photo("old"));
});
afterEach(() => vi.useRealTimers());

describe("changing a trip's cover", () => {
  it("keeps the earlier picture until the Undo is over, then lets it go", async () => {
    await swapCover(now(), { badge: photo("new") });
    expect(now().badge).toEqual(photo("new"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(cloud.files.has("old")).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect([...cloud.files]).toEqual(["new"]);
  });

  it("puts the earlier picture back, with its file, and drops the new one", async () => {
    const undo = await swapCover(now(), { badge: photo("new") });
    expect(await undo()).toBe("back");
    expect(now().badge).toEqual(photo("old"));
    await vi.advanceTimersByTimeAsync(20_000);
    expect([...cloud.files]).toEqual(["old"]);
  });

  it("puts the colours back too, and leaves what others changed meanwhile", async () => {
    const undo = await swapCover(now(), { badge: icon, theme: "forest" });
    expect(now().theme).toBe("forest");
    cloud.trip = { ...now(), name: "Goa and Hampi" };
    expect(await undo()).toBe("back");
    expect(now()).toMatchObject({ badge: photo("old"), theme: "orbit", name: "Goa and Hampi" });
  });

  it("does not take away a cover somebody else picked since", async () => {
    const undo = await swapCover(now(), { badge: photo("new") });
    cloud.trip = { ...now(), badge: icon };
    expect(await undo()).toBe("changed");
    expect(now().badge).toEqual(icon);
  });

  it("is too late once the file has gone", async () => {
    const undo = await swapCover(now(), { badge: photo("new") });
    await vi.advanceTimersByTimeAsync(7000);
    expect(await undo()).toBe("late");
    expect(now().badge).toEqual(photo("new"));
  });

  it("never deletes a file the trip shows: two changes in a row, the second one undone", async () => {
    await swapCover(now(), { badge: icon });
    const undo = await swapCover(now(), { badge: photo("new") });
    await undo();
    expect(now().badge).toEqual(icon);
    cloud.trip = { ...now(), badge: photo("old") };
    await vi.advanceTimersByTimeAsync(20_000);
    expect(cloud.files.has("old")).toBe(true);
  });
});
