import { beforeEach, expect, it, vi } from "vitest";

// What the phone keeps, across "restarts"
const kept = vi.hoisted(() => ({ saved: new Map<string, string>(), deleted: [] as string[], items: [] as string[], updates: [] as unknown[] }));
vi.mock("./storage", () => ({
  readJSON: (key: string, fallback: unknown) => (kept.saved.has(key) ? JSON.parse(kept.saved.get(key)!) : fallback),
  writeJSON: (key: string, value: unknown) => void kept.saved.set(key, JSON.stringify(value)),
}));
vi.mock("./hooks", () => ({ forgetBlobUrl: () => undefined }));
const trip = { id: "t", days: [{ title: "", stops: [{ id: "a", time: "09:00", place: "A", note: "" }] }, { title: "", stops: [{ id: "b", time: "09:00", place: "B", note: "" }] }] };
vi.mock("./repo", () => ({
  repo: () => ({
    remove: async () => undefined,
    add: async (_: string, __: string, x: { id: string }) => void kept.items.push(x.id),
    update: async (...x: unknown[]) => void kept.updates.push(x),
    updateTrip: async () => undefined,
    listenTrip: (_: string, cb: (t: unknown) => void) => (cb(trip), () => undefined),
    deleteBlob: async (key: string) => void kept.deleted.push(key),
  }),
}));
const { deleteDoc, deleteStop, resumePurges } = await import("./ops");
const paper = { id: "d1", tripId: "t", file: { blobKey: "doc-t-d1-x" } } as never;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  kept.saved.clear();
  kept.deleted.length = 0;
  kept.items.length = 0;
});

it("deletes a removed paper's file after the Undo, and not after an undo", async () => {
  await deleteDoc(trip as never, paper, []);
  expect(kept.deleted).toEqual([]);
  await vi.advanceTimersByTimeAsync(7000);
  expect(kept.deleted).toEqual(["doc-t-d1-x"]);
  kept.deleted.length = 0;
  const undo = await deleteDoc(trip as never, paper, []);
  await undo();
  resumePurges();
  await vi.advanceTimersByTimeAsync(20_000);
  expect([kept.deleted, kept.items]).toEqual([[], ["d1"]]);
});

it("still deletes the file when Orbit was closed before the Undo ran out", async () => {
  await deleteDoc(trip as never, paper, []);
  // Closed with no warning: the timer never fires
  vi.clearAllTimers();
  vi.setSystemTime(Date.now() + 60_000);
  resumePurges();
  await vi.advanceTimersByTimeAsync(10);
  expect(kept.deleted).toEqual(["doc-t-d1-x"]);
  resumePurges();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(kept.deleted).toHaveLength(1);
});

it("keeps the day of a booking whose stop is deleted (TOD-15)", async () => {
  await deleteStop(trip as never, "b", { docs: [], photos: [], expenses: [], bookings: [{ id: "k", stopId: "b" }] as never });
  expect(kept.updates).toEqual([["t", "bookings", "k", { stopId: null, day: 2 }]]);
});
