import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for IndexedDB that can run out of space
const disk = vi.hoisted(() => ({ files: new Map<string, Blob>(), full: false, broken: false }));
vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  set: async (key: string, blob: Blob) => {
    if (disk.full) throw Object.assign(new Error("The quota has been exceeded."), { name: "QuotaExceededError" });
    if (disk.broken) throw new Error("InvalidStateError");
    disk.files.set(key, blob);
  },
  get: async (key: string) => disk.files.get(key),
  del: async (key: string) => void disk.files.delete(key),
  keys: async () => [...disk.files.keys()],
}));
vi.stubGlobal("indexedDB", {});

const { BlobStore, onStorageFull } = await import("./blobs");
const file = (text: string) => new Blob([text]);

beforeEach(() => {
  disk.files.clear();
  disk.full = false;
  disk.broken = false;
});

describe("files kept on the phone", () => {
  it("one write that fails on a full phone leaves everything already saved readable", async () => {
    const store = new BlobStore();
    await store.put("ticket", file("pdf"));
    disk.full = true;
    await store.put("photo-1", file("jpg"));
    // It was the whole store that went dark before: the ticket saved earlier could not be opened
    expect(await (await store.get("ticket"))?.text()).toBe("pdf");
    // The file that did not fit is still there for this session
    expect(await (await store.get("photo-1"))?.text()).toBe("jpg");
    expect((await store.keys()).sort()).toEqual(["photo-1", "ticket"]);
  });

  it("the next write goes to the disk again once there is room", async () => {
    const store = new BlobStore();
    disk.full = true;
    await store.put("photo-1", file("a"));
    disk.full = false;
    await store.put("photo-2", file("b"));
    expect(disk.files.has("photo-2")).toBe(true);
    // And a file kept in memory moves to the disk when it is saved again
    await store.put("photo-1", file("a"));
    expect(disk.files.has("photo-1")).toBe(true);
  });

  it("says so when the phone is full, and only then", async () => {
    const store = new BlobStore();
    const told = vi.fn();
    const stop = onStorageFull(told);
    await store.put("a", file("a"));
    disk.broken = true;
    await store.put("b", file("b"));
    expect(told).not.toHaveBeenCalled();
    disk.broken = false;
    disk.full = true;
    await store.put("c", file("c"));
    expect(told).toHaveBeenCalledTimes(1);
    stop();
    await store.put("d", file("d"));
    expect(told).toHaveBeenCalledTimes(1);
  });
});
