import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNDO_MS } from "../ops";
import type { MeetingPoint, Trip } from "../types";

const state = vi.hoisted(() => ({ trip: null as unknown, deleted: [] as string[], told: [] as string[] }));
vi.mock("../repo", () => ({
  repo: () => ({
    kind: "local",
    listenTrip: (_: string, cb: (t: unknown) => void) => (cb(state.trip), () => undefined),
    updateTrip: async (_: string, patch: object) => void (state.trip = { ...(state.trip as object), ...patch }),
    deleteBlob: async (k: string) => void state.deleted.push(k),
  }),
}));
vi.mock("../push", () => ({ notifyTrip: (_: string, kind: string) => state.told.push(kind) }));

import { meetingMessage, removeMeetingPoint, saveMeetingPoint } from "./meetingOps";

const photo = (blobKey: string) => ({ blobKey, name: "meeting-point.jpg", mime: "image/jpeg", bytes: 1 });
const point = (more: Partial<MeetingPoint> = {}): MeetingPoint => ({ id: "p1", day: 1, name: "Gate 2 parking", coords: { lat: 26.98, lng: 75.85 }, leavesAt: "17:30", note: "Navy bus", by: "asha", at: 5, ...more });
const trip = () => state.trip as Trip;

beforeEach(() => {
  vi.useFakeTimers();
  state.trip = { id: "t", ownerId: "asha", agency: { ownerId: "asha", name: "Sunrise" }, members: [], days: [{ title: "", stops: [] }], startDate: "2027-01-01" };
  state.deleted = [];
  state.told = [];
});

describe("a day's meeting point", () => {
  it("is saved, and tells the group only when asked and only for someone who runs the trip", async () => {
    await saveMeetingPoint("t", point(), null);
    expect(trip().meetingPoints).toEqual([point()]);
    expect(trip().updates).toBeUndefined();
    await saveMeetingPoint("t", point({ name: "Gate 3" }), { by: "asha" });
    expect(trip().meetingPoints).toHaveLength(1);
    expect(trip().updates![0]).toMatchObject({ kind: "meeting", by: "asha", text: "Meet at Gate 3. The group leaves at 5:30 PM.\nNavy bus" });
    expect(state.told).toEqual(["update"]);
    await saveMeetingPoint("t", point({ name: "Gate 4" }), { by: "ravi" });
    expect(trip().updates).toHaveLength(1);
    expect(state.told).toHaveLength(1);
  });

  it("drops a replaced photo's file, and a removed point's once undo has passed", async () => {
    await saveMeetingPoint("t", point({ photo: photo("doc-t-p1-a") }), null);
    await saveMeetingPoint("t", point({ photo: photo("doc-t-p1-b") }), null);
    await vi.advanceTimersByTimeAsync(UNDO_MS + 2000);
    expect(state.deleted).toEqual(["doc-t-p1-a"]);
    const undo = await removeMeetingPoint("t", trip().meetingPoints![0]);
    expect(trip().meetingPoints).toEqual([]);
    await undo();
    await vi.advanceTimersByTimeAsync(UNDO_MS + 2000);
    expect(trip().meetingPoints).toHaveLength(1);
    expect(state.deleted).toEqual(["doc-t-p1-a"]);
    await removeMeetingPoint("t", trip().meetingPoints![0]);
    await vi.advanceTimersByTimeAsync(UNDO_MS + 2000);
    expect(state.deleted).toEqual(["doc-t-p1-a", "doc-t-p1-b"]);
  });

  it("says when and where without a time or a note too", () => {
    expect(meetingMessage(point({ leavesAt: null, note: " " }))).toBe("Meet at Gate 2 parking.");
  });
});
