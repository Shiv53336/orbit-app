import { beforeEach, describe, expect, it, vi } from "vitest";
import { readPaths, retryable, tripIdOfKey, uploadPath } from "./blobPaths";

// Cloud Storage and auth stand-ins for CloudBlobs.
const remote = new Map<string, Blob>();
const fail = new Map<string, string>();
vi.mock("firebase/storage", () => ({
  ref: (_s: unknown, path: string) => ({ path }),
  uploadBytes: vi.fn(async (r: { path: string }, blob: Blob) => {
    const code = fail.get(r.path);
    if (code) throw Object.assign(new Error(code), { code });
    remote.set(r.path, blob);
  }),
  uploadBytesResumable: vi.fn(async (r: { path: string }, blob: Blob) => void remote.set(r.path, blob)),
  getBlob: vi.fn(async (r: { path: string }) => {
    const b = remote.get(r.path);
    if (!b) throw Object.assign(new Error("nf"), { code: "storage/object-not-found" });
    return b;
  }),
  deleteObject: vi.fn(async (r: { path: string }) => {
    remote.delete(r.path);
  }),
}));
vi.mock("./firebase", () => ({
  firebaseStorage: () => ({}),
  firebaseAuth: () => ({ currentUser: { uid: "me" }, authStateReady: async () => undefined, onAuthStateChanged: () => () => undefined }),
}));

const net = vi.hoisted(() => ({ free: true }));
vi.mock("./net", () => ({ freeData: () => net.free, onConnectionChange: () => undefined }));

const { CloudBlobs } = await import("./repo/cloudBlobs");

describe("blob paths", () => {
  it("puts trip files under the trip, private files under the user, badges apart", () => {
    expect(tripIdOfKey("photo-mk2abc123-mk2def456")).toBe("mk2abc123");
    expect(tripIdOfKey("photo-mk2abc123-mk2def456-t")).toBe("mk2abc123");
    expect(uploadPath("photo-t1-p1-t", "me")).toBe("trips/t1/files/photo-t1-p1-t");
    expect(uploadPath("receipt-t1-e1-x9", "me")).toBe("trips/t1/files/receipt-t1-e1-x9");
    expect(uploadPath("doc-t1-d1-x9", "me")).toBe("trips/t1/files/doc-t1-d1-x9");
    expect(uploadPath("doc-t1-d1-x9", "me", "private")).toBe("users/me/files/doc-t1-d1-x9");
    expect(uploadPath("badge-abc", "me")).toBe("badges/badge-abc");
    expect(uploadPath("../evil", "me")).toBeNull();
    expect(uploadPath("doc-t1-d1-x9", "me", "ticket")).toBe("trips/t1/tickets/d1/doc-t1-d1-x9");
    expect(readPaths("doc-t1-d1-x9", "me")).toEqual(["trips/t1/files/doc-t1-d1-x9", "trips/t1/tickets/d1/doc-t1-d1-x9", "users/me/files/doc-t1-d1-x9"]);
    expect(readPaths("photo-t1-p1", "me")).toEqual(["trips/t1/files/photo-t1-p1"]);
    expect(retryable("storage/retry-limit-exceeded")).toBe(true);
    expect(retryable("storage/unauthorized")).toBe(false);
  });
});

describe("cloud blobs", () => {
  beforeEach(() => {
    remote.clear();
    fail.clear();
  });

  it("saves locally, uploads in the background, and reads back on another phone", async () => {
    const a = new CloudBlobs();
    const seen: number[] = [];
    a.onPending((n) => seen.push(n.count));
    await a.put("photo-t1-p1", new Blob(["jpeg"], { type: "image/jpeg" }));
    await a.flush();
    expect(remote.has("trips/t1/files/photo-t1-p1")).toBe(true);
    expect(seen.at(-1)).toBe(0);

    const b = new CloudBlobs();
    expect(await (await b.get("photo-t1-p1"))?.text()).toBe("jpeg");
    expect(await b.get("photo-t1-missing")).toBeUndefined();
  });

  it("keeps failed uploads for later, drops ones that can never work", async () => {
    const c = new CloudBlobs();
    fail.set("trips/t2/files/photo-t2-p1", "storage/retry-limit-exceeded");
    fail.set("trips/t3/files/photo-t3-p1", "storage/unauthorized");
    let pending = 0;
    c.onPending((n) => (pending = n.count));
    await c.put("photo-t2-p1", new Blob(["a"]));
    await c.put("photo-t3-p1", new Blob(["b"]));
    await c.flush();
    expect(pending).toBe(1);
    fail.clear();
    await c.flush();
    expect(pending).toBe(0);
    expect(remote.has("trips/t2/files/photo-t2-p1")).toBe(true);
    expect(remote.has("trips/t3/files/photo-t3-p1")).toBe(false);
  });

  it("holds a photo's original on mobile data, sends it on request, and then drops it from the phone", async () => {
    net.free = false;
    const c = new CloudBlobs();
    let last = { count: 0, held: 0 };
    c.onPending((n) => (last = n));
    await c.local.put("photo-t1-p1-o", new Blob([new Uint8Array(2 * 1024 * 1024)]));
    c.enqueue("photo-t1-p1-o", "trip", true);
    await c.put("photo-t1-p1", new Blob(["light"]));
    await c.flush();
    expect([...remote.keys()]).toEqual(["trips/t1/files/photo-t1-p1"]);
    expect(last).toEqual({ count: 1, held: 1 });
    c.sendHeld();
    await c.flush();
    expect(remote.has("trips/t1/files/photo-t1-p1-o")).toBe(true);
    expect(last).toEqual({ count: 0, held: 0 });
    expect(await c.local.get("photo-t1-p1-o")).toBeUndefined();
    // A download brings it back without keeping it
    expect((await c.get("photo-t1-p1-o", true))?.size).toBe(2 * 1024 * 1024);
    expect(await c.local.get("photo-t1-p1-o")).toBeUndefined();
    net.free = true;
  });

  it("moves a vault file between shared and private, and deletes everywhere", async () => {
    const c = new CloudBlobs();
    await c.put("doc-t1-d1-x", new Blob(["pdf"], { type: "application/pdf" }));
    await c.flush();
    await c.move("doc-t1-d1-x", "trip", "private");
    expect(remote.has("users/me/files/doc-t1-d1-x")).toBe(true);
    expect(remote.has("trips/t1/files/doc-t1-d1-x")).toBe(false);
    await c.delete("doc-t1-d1-x");
    expect(remote.size).toBe(0);
    expect(await c.get("doc-t1-d1-x")).toBeUndefined();
  });
});
