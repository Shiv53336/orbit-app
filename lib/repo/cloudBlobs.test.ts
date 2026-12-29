import { beforeEach, describe, expect, it, vi } from "vitest";

// Cloud Storage as a set of paths, with a switch for "no signal"
const cloud = vi.hoisted(() => ({ files: new Set<string>(), offline: false, deleteFails: false, saved: new Map<string, unknown>() }));
const down = () => Object.assign(new Error("network"), { code: "storage/retry-limit-exceeded" });
vi.mock("firebase/storage", () => ({
  ref: (_: unknown, path: string) => ({ path }),
  uploadBytes: async (at: { path: string }) => {
    if (cloud.offline) throw down();
    cloud.files.add(at.path);
  },
  uploadBytesResumable: async (at: { path: string }) => {
    if (cloud.offline) throw down();
    cloud.files.add(at.path);
  },
  deleteObject: async (at: { path: string }) => {
    if (cloud.offline || cloud.deleteFails) throw down();
    cloud.files.delete(at.path);
  },
  getBlob: async () => undefined,
}));
vi.mock("../firebase", () => ({ firebaseAuth: () => ({ currentUser: { uid: "u1" }, authStateReady: async () => undefined, onAuthStateChanged: () => undefined }), firebaseStorage: () => ({}) }));
vi.mock("../net", () => ({ freeData: () => true, onConnectionChange: () => undefined }));
// The queue is kept across restarts: here in a map the test can hand to a "restarted" app
vi.mock("../storage", () => ({
  readJSON: (key: string, fallback: unknown) => (cloud.saved.has(key) ? JSON.parse(JSON.stringify(cloud.saved.get(key))) : fallback),
  writeJSON: (key: string, value: unknown) => void cloud.saved.set(key, JSON.parse(JSON.stringify(value))),
}));

const { CloudBlobs } = await import("./cloudBlobs");
const KEY = "doc-trip1-abc123-x";
const SHARED = `trips/trip1/files/${KEY}`;
const PRIVATE = `users/u1/files/${KEY}`;

beforeEach(() => {
  cloud.files.clear();
  cloud.saved.clear();
  cloud.offline = false;
  cloud.deleteFails = false;
});

describe("a document switched from shared to private", () => {
  it("online: the copy the trip's members could read is deleted", async () => {
    const blobs = new CloudBlobs();
    await blobs.put(KEY, new Blob(["pdf"]), "trip");
    await blobs.flush();
    expect([...cloud.files]).toEqual([SHARED]);
    await blobs.move(KEY, "trip", "private");
    expect([...cloud.files]).toEqual([PRIVATE]);
  });

  it("offline: the shared copy is deleted when the signal is back, not left for good", async () => {
    const blobs = new CloudBlobs();
    await blobs.put(KEY, new Blob(["pdf"]), "trip");
    await blobs.flush();
    cloud.offline = true;
    await blobs.move(KEY, "trip", "private");
    expect([...cloud.files]).toEqual([SHARED]);
    cloud.offline = false;
    await blobs.flush();
    expect([...cloud.files]).toEqual([PRIVATE]);
  });

  it("still happens after the app was closed in between", async () => {
    const before = new CloudBlobs();
    await before.put(KEY, new Blob(["pdf"]), "trip");
    await before.flush();
    cloud.offline = true;
    await before.move(KEY, "trip", "private");
    // A new start: the queue comes back from the phone, the file is still on it
    const after = new CloudBlobs();
    await after.local.put(KEY, new Blob(["pdf"]));
    cloud.offline = false;
    await after.flush();
    expect([...cloud.files]).toEqual([PRIVATE]);
  });

  it("the delete is tried again when only it failed, and switching straight back deletes nothing", async () => {
    const blobs = new CloudBlobs();
    await blobs.put(KEY, new Blob(["pdf"]), "trip");
    await blobs.flush();
    cloud.deleteFails = true;
    await blobs.move(KEY, "trip", "private");
    expect([...cloud.files].sort()).toEqual([SHARED, PRIVATE].sort());
    cloud.deleteFails = false;
    await blobs.flush();
    expect([...cloud.files]).toEqual([PRIVATE]);

    // Shared again while offline, then private again before any of it went up: the private copy is not the "old" one to delete
    cloud.offline = true;
    await blobs.move(KEY, "private", "trip");
    await blobs.move(KEY, "trip", "private");
    cloud.offline = false;
    await blobs.flush();
    expect(cloud.files.has(PRIVATE)).toBe(true);
  });
});

describe("a file deleted with no signal (VLT-14)", () => {
  it("is deleted from the cloud when the signal is back", async () => {
    const blobs = new CloudBlobs();
    await blobs.put(KEY, new Blob(["passport"]), "private");
    await blobs.flush();
    expect([...cloud.files]).toEqual([PRIVATE]);
    cloud.offline = true;
    await blobs.delete(KEY);
    expect([...cloud.files]).toEqual([PRIVATE]);
    // Signing out now would lose the delete, so the phone says not everything is saved
    expect(blobs.waitingAll()).toBeGreaterThan(0);
    cloud.offline = false;
    await blobs.flush();
    expect([...cloud.files]).toEqual([]);
    expect(blobs.waitingAll()).toBe(0);
  });

  it("is deleted after Orbit was closed in between, and not when it was put back", async () => {
    const before = new CloudBlobs();
    await before.put(KEY, new Blob(["passport"]), "private");
    await before.flush();
    cloud.offline = true;
    // Closed right after the tap: nothing is waited for
    void before.delete(KEY);
    const after = new CloudBlobs();
    cloud.offline = false;
    await after.flush();
    expect([...cloud.files]).toEqual([]);

    cloud.offline = true;
    await after.delete(KEY);
    await after.put(KEY, new Blob(["passport"]), "private");
    cloud.offline = false;
    await after.flush();
    expect([...cloud.files]).toEqual([PRIVATE]);
  });

  it("does not come back when it was still on its way up", async () => {
    const blobs = new CloudBlobs();
    await blobs.put(KEY, new Blob(["passport"]), "private");
    const going = blobs.flush();
    await blobs.delete(KEY);
    await going;
    await blobs.flush();
    expect([...cloud.files]).toEqual([]);
  });
});

describe("photos that can't go up for a long time (PHO-35)", () => {
  it("are never given up, and go when the signal is good", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const blobs = new CloudBlobs();
    cloud.offline = true;
    await blobs.put("photo-trip1-abc", new Blob(["x"]), "trip");
    for (let i = 0; i < 45; i++) {
      vi.setSystemTime(Date.now() + 40 * 60_000);
      await blobs.flush();
    }
    cloud.offline = false;
    vi.setSystemTime(Date.now() + 40 * 60_000);
    await blobs.flush();
    vi.useRealTimers();
    expect([...cloud.files]).toEqual(["trips/trip1/files/photo-trip1-abc"]);
  });
});

describe("what the Photos tab says is on its way (PHO-19)", () => {
  it("counts this trip's photos, once each, and no private paper", async () => {
    cloud.offline = true;
    const blobs = new CloudBlobs();
    const told: number[] = [];
    await blobs.put("doc-trip1-paper-x", new Blob(["pdf"]), "private");
    blobs.onPending((p) => told.push(p.count), "trip1");
    expect(told).toEqual([0]);
    for (const key of ["photo-trip1-a", "photo-trip1-a-t", "photo-trip1-b", "photo-trip2-c"]) await blobs.put(key, new Blob(["x"]), "trip");
    expect(told.at(-1)).toBe(2);
  });
});
