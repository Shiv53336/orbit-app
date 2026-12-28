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
