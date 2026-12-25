import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Photo, Trip } from "./types";

const h = vi.hoisted(() => ({ answer: "ok" as string, shared: [] as Photo[], sent: [] as string[], deleted: [] as string[], uid: "u1" }));
vi.mock("./repo", () => ({
  repo: () => ({
    sharePhoto: async (p: Photo) => {
      if (h.answer === "ok") h.shared.push(p);
      return h.answer;
    },
    sendBlob: (k: string, o?: { big?: boolean }) => h.sent.push(o?.big ? `${k} (big)` : k),
    deleteBlob: async (k: string) => void h.deleted.push(k),
  }),
}));
vi.mock("./auth", () => ({ auth: () => ({ current: () => ({ id: h.uid }) }) }));
vi.stubGlobal("window", { addEventListener: () => undefined });

const { dropWaiting, noteTrip, photoName, shareWaiting } = await import("./photos");
const { doneWaiting, keepWaiting, waitingPhotos } = await import("./waitingPhotos");

const photo = (id: string, over: Partial<Photo> = {}) => ({ id, tripId: "t", fileName: "IMG_1.HEIC", compressed: true, blobKey: `photo-t-${id}`, thumbKey: `photo-t-${id}-t`, originalKey: `photo-t-${id}-o`, by: "u1", ...over }) as Photo;
const trip = (over: Partial<Trip> = {}) => ({ id: "t", terms: 2, plan: "free", memberUserIds: ["u1"], ...over }) as Trip;

beforeEach(() => {
  doneWaiting(waitingPhotos().map((p) => p.id));
  noteTrip(trip(), 0);
  Object.assign(h, { answer: "ok", shared: [], sent: [], deleted: [], uid: "u1" });
});

describe("photos waiting on this phone", () => {
  it("sends the record first, then the light files, then the original for Wi-Fi", async () => {
    keepWaiting(photo("a"), "signal");
    await shareWaiting();
    expect(h.shared[0]).not.toHaveProperty("waiting");
    expect(h.shared[0]).not.toHaveProperty("by");
    expect(h.sent).toEqual(["photo-t-a-t", "photo-t-a", "photo-t-a-o (big)"]);
    expect(waitingPhotos()).toEqual([]);
  });
  it("stops at the trip's limit without asking the server, and goes on once it's unlocked", async () => {
    noteTrip(trip(), 29);
    for (const id of ["a", "b", "c"]) keepWaiting(photo(id), "signal");
    await shareWaiting();
    expect(h.shared.map((p) => p.id)).toEqual(["a"]);
    expect(waitingPhotos().map((p) => p.waiting)).toEqual(["photos", "photos"]);
    noteTrip(trip({ plan: "pass" }), 30);
    await shareWaiting();
    expect(h.shared.map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
  it("keeps a photo the server had no room for, or didn't answer about", async () => {
    keepWaiting(photo("a"), "signal");
    h.answer = "full";
    await shareWaiting();
    expect(waitingPhotos()[0].waiting).toBe("photos");
    h.answer = "later";
    await shareWaiting();
    expect(waitingPhotos()).toHaveLength(1);
    expect(h.sent).toEqual([]);
  });
  it("says when it's the number of people, and leaves someone else's photos alone", async () => {
    keepWaiting(photo("a"), "signal");
    noteTrip(trip({ memberUserIds: Array(16).fill("x") }), 0);
    expect(waitingPhotos()[0].waiting).toBe("people");
    noteTrip(trip(), 0);
    await shareWaiting();
    keepWaiting(photo("b", { by: "u2" }), "signal");
    await shareWaiting();
    expect(h.shared.map((p) => p.id)).toEqual(["a"]);
  });
  it("removes all of a photo's files", async () => {
    keepWaiting(photo("a", { by: "u2" }), "signal");
    await dropWaiting(waitingPhotos());
    expect(h.deleted).toEqual(["photo-t-a", "photo-t-a-t", "photo-t-a-o"]);
    expect(photoName(photo("a"), true)).toBe("IMG_1.HEIC");
    expect(photoName(photo("a"))).toBe("IMG_1.jpg");
  });
});
