import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Member, Photo, Trip } from "./types";

// A phone: what its two stores hold outlives the app, which is loaded afresh for each "start"
const h = vi.hoisted(() => ({ disk: new Map<string, string>(), files: new Map<string, unknown>(), shared: [] as Photo[], gate: null as null | Promise<void>, removed: [] as string[], room: 100 }));
vi.mock("idb-keyval", () => ({
  createStore: (name: string) => name,
  set: async (k: string, v: unknown, s: string) => void h.files.set(`${s}/${k}`, v),
  get: async (k: string, s: string) => h.files.get(`${s}/${k}`),
  del: async (k: string, s: string) => void h.files.delete(`${s}/${k}`),
  clear: async () => h.files.clear(),
}));
vi.mock("./image", () => ({
  readExif: async () => ({ takenAt: null, gps: null }),
  processImage: async (f: File) => {
    await h.gate;
    if (f.name.endsWith(".heic")) throw new Error("can't read");
    return { main: new Blob(["m"]), thumb: new Blob(["t"]), width: 4, height: 3, compressed: true };
  },
}));
const trips: Record<string, Trip> = {};
vi.mock("./repo", () => ({
  repo: () => ({
    putBlob: async () => undefined,
    sendBlob: () => undefined,
    deleteBlob: async () => undefined,
    sharePhoto: async (p: Photo) => {
      if (h.shared.length >= h.room) return "full";
      h.shared.push(p);
      return "ok";
    },
    remove: async (_: string, __: string, id: string) => {
      h.shared = h.shared.filter((p) => p.id !== id);
      h.removed.push(id);
    },
    listenTrip: (id: string, cb: (t: Trip | null) => void) => (cb(trips[id] ?? null), () => undefined),
  }),
}));
vi.mock("./auth", () => ({ auth: () => ({ current: () => ({ id: "u1" }) }) }));
vi.mock("./push", () => ({ notifyTrip: async () => undefined }));
vi.stubGlobal("window", { addEventListener: () => undefined, localStorage: { getItem: (k: string) => h.disk.get(k) ?? null, setItem: (k: string, v: string) => void h.disk.set(k, v), removeItem: (k: string) => void h.disk.delete(k) } });
vi.stubGlobal("indexedDB", {});

const me = { id: "m1", userId: "u1", name: "Asha" } as Member;
const trip = (id: string) => (trips[id] = { id, startDate: "2026-12-28", days: [{ title: "", stops: [] }], members: [me], memberUserIds: ["u1"], plan: "free", terms: 2 } as unknown as Trip);
const file = (name: string, size = 3) => new File(["x".repeat(size)], name, { type: "image/jpeg" });
const start = async () => {
  vi.resetModules();
  return { ...(await import("./photos")), inbox: await import("./inbox") };
};
const settle = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => {
  h.disk.clear();
  h.files.clear();
  Object.assign(h, { shared: [], gate: null, removed: [], room: 100 });
});

describe("photos being added", () => {
  it("are all there after Orbit was closed in the middle (PHO-1)", async () => {
    const app = await start();
    h.gate = new Promise(() => undefined); // the first photo is still being read when the app goes
    app.enqueueUploads(trip("a"), me, [1, 2, 3, 4].map((n) => file(`IMG_${n}.jpg`)));
    await settle();
    expect(h.shared).toHaveLength(0);
    h.gate = null;
    const again = await start();
    await again.resumeAdding(trips.a);
    await settle();
    expect(h.shared.map((p) => p.fileName)).toEqual(["IMG_1.jpg", "IMG_2.jpg", "IMG_3.jpg", "IMG_4.jpg"]);
    expect(again.inbox.adding()).toEqual([]);
    expect(h.files.size).toBe(0);
  });
  it("are named when Orbit closed before it had copied them, and forgotten once picked again", async () => {
    const app = await start();
    h.gate = new Promise(() => undefined);
    app.enqueueUploads(trip("a"), me, [file("IMG_1.jpg"), file("IMG_2.jpg", 9)]);
    await settle();
    h.gate = null;
    for (const [k, v] of h.files) if ((v as File).name === "IMG_2.jpg") h.files.delete(k);
    const again = await start();
    expect((await again.resumeAll()).map((x) => [x.trip.id, x.lost])).toEqual([["a", 1]]);
    await settle();
    expect(h.shared.map((p) => p.fileName)).toEqual(["IMG_1.jpg"]);
    expect(again.inbox.adding().map((a) => [a.name, a.lost])).toEqual([["IMG_2.jpg", true]]);
    again.enqueueUploads(trips.a, me, [file("IMG_2.jpg", 9)]);
    await settle();
    expect(h.shared).toHaveLength(2);
    expect(again.inbox.adding()).toEqual([]);
  });
  it("go into a second trip while the first is paused (PHO-6), and each trip hears its own news (PHO-18)", async () => {
    const app = await start();
    app.setQueuePaused("a", true);
    app.enqueueUploads(trip("a"), me, [file("a1.jpg")]);
    app.setQueuePaused("a", true);
    app.enqueueUploads(trip("b"), me, [file("b1.jpg"), file("b2.jpg")]);
    await settle();
    expect(h.shared.filter((p) => p.tripId === "b")).toHaveLength(2);
    app.setQueuePaused("a", false);
    await settle();
    expect(h.shared).toHaveLength(3);
  });
  it("are not added twice, and a file that can't be read is named (PHO-62, 32)", async () => {
    const app = await start();
    const there = [{ fileName: "IMG_1.jpg", originalBytes: 3 }];
    expect(app.enqueueUploads(trip("a"), me, [file("IMG_1.jpg"), file("IMG_1.jpg", 8), file("x.heic")], there)).toEqual({ skipped: 1 });
    await settle();
    expect(h.shared.map((p) => p.originalBytes)).toEqual([8]);
  });
});

describe("deleting with Undo in a full album (PHO-43, 52)", () => {
  it("keeps the places free until Undo is gone, so all of them can come back", async () => {
    const app = await start();
    trip("a");
    const list = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, tripId: "a", blobKey: `b${i}`, thumbKey: `t${i}`, day: null, takenAt: null }) as unknown as Photo);
    h.shared = [...list];
    h.room = 30;
    const { keepWaiting } = await import("./waitingPhotos");
    app.noteTrip(trips.a, 30);
    keepWaiting({ ...list[0], id: "waits", by: "u1" }, "photos");
    const undo = await app.deletePhotos(list.slice(0, 3));
    app.noteTrip(trips.a, h.shared.length);
    await settle();
    expect(h.shared).toHaveLength(27);
    expect(await undo()).toEqual({ full: 0 });
    expect(h.shared).toHaveLength(30);
    expect(h.shared.some((p) => p.id === "waits")).toBe(false);
  });
});
