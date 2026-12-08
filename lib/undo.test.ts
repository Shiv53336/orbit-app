import { afterEach, describe, expect, it, vi } from "vitest";

// An in-memory stand-in for the repository: records and files by key
const store = { items: new Map<string, unknown>(), blobs: new Set<string>(), updates: [] as [string, string, unknown][] };
vi.mock("./repo", () => ({
  repo: () => ({
    remove: async (_t: string, name: string, id: string) => void store.items.delete(`${name}/${id}`),
    add: async (_t: string, name: string, item: { id: string }) => void store.items.set(`${name}/${item.id}`, item),
    update: async (_t: string, name: string, id: string, patch: unknown) => void store.updates.push([name, id, patch]),
    deleteBlob: async (key: string) => void store.blobs.delete(key),
  }),
}));
vi.mock("./hooks", () => ({ forgetBlobUrl: () => undefined }));

const { UNDO_MS, deleteDoc, deleteExpense } = await import("./ops");

afterEach(() => {
  vi.useRealTimers();
  store.items.clear();
  store.blobs.clear();
  store.updates.length = 0;
});

describe("undo instead of confirm", () => {
  const trip = { id: "t1" } as never;

  it("removes an expense at once and puts it back on undo, receipt and all", async () => {
    vi.useFakeTimers();
    const e = { id: "e1", title: "Lunch", receipt: { blobKey: "r1" } } as never;
    store.items.set("expenses/e1", e);
    store.blobs.add("r1");
    const undo = await deleteExpense(trip, e);
    expect(store.items.has("expenses/e1")).toBe(false);
    expect(store.blobs.has("r1")).toBe(true);
    await undo();
    expect(store.items.get("expenses/e1")).toBe(e);
    await vi.advanceTimersByTimeAsync(UNDO_MS + 2000);
    expect(store.blobs.has("r1")).toBe(true);
  });

  it("deletes the file only after the undo window", async () => {
    vi.useFakeTimers();
    const e = { id: "e2", title: "Taxi", receipt: { blobKey: "r2" } } as never;
    store.blobs.add("r2");
    const undo = await deleteExpense(trip, e);
    await vi.advanceTimersByTimeAsync(UNDO_MS - 100);
    expect(store.blobs.has("r2")).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.blobs.has("r2")).toBe(false);
    // Too late: undo does nothing
    await undo();
    expect(store.items.has("expenses/e2")).toBe(false);
  });

  it("lets bookings go of a removed document and relinks them on undo", async () => {
    const d = { id: "d1", title: "Ticket" } as never;
    const bookings = [{ id: "b1", docId: "d1" }, { id: "b2", docId: "other" }] as never;
    const undo = await deleteDoc(trip, d, bookings);
    expect(store.updates).toEqual([["bookings", "b1", { docId: null }]]);
    await undo();
    expect(store.updates[1]).toEqual(["bookings", "b1", { docId: "d1" }]);
    expect(store.items.get("docs/d1")).toBe(d);
  });
});
