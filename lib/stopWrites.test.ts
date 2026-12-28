import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyChange } from "./merge";
import type { Stop, Trip, TripDoc } from "./types";

/**
 * How stops are saved and put back, against both ways a write lands: this phone's own store replaces the days
 * whole, Firebase merges only what differs from the trip the write started from (lib/repo/tripWrites.ts).
 */
const store = { trip: null as unknown as Trip, docs: new Map<string, TripDoc>(), merges: false };
vi.mock("./repo", () => ({
  repo: () => ({
    listenTrip: (_id: string, cb: (t: Trip) => void) => {
      cb(store.trip);
      return () => undefined;
    },
    updateTrip: async (_id: string, patch: Partial<Trip>, base?: Trip) => {
      if (!store.merges || !base) return void (store.trip = { ...store.trip, ...patch });
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, base[k as keyof Trip]]));
      store.trip = { ...store.trip, ...applyChange({ before, after: patch } as never, store.trip) };
    },
    listen: (_t: string, _name: string, cb: (l: TripDoc[]) => void) => {
      cb([...store.docs.values()]);
      return () => undefined;
    },
    update: async (_t: string, _name: string, id: string, patch: Partial<TripDoc>) => void store.docs.set(id, { ...store.docs.get(id)!, ...patch }),
  }),
}));
vi.mock("./hooks", () => ({ forgetBlobUrl: () => undefined }));

const { deleteStop, editStop, findStop, moveStopToDay, patchStop, restoreStop, saveStop, setTimes, undoAll } = await import("./ops");

const stop = (id: string, time: string, more: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...more });
const at = (id: string) => findStop(store.trip, id);
const docs = () => [...store.docs.values()];
/** Compared as saved: a field set to undefined is a field that is not there */
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

describe.each([["a store that replaces", false], ["a store that merges", true]])("%s", (_name, merges) => {
  beforeEach(() => {
    store.merges = merges;
    store.trip = {
      id: "t",
      days: [
        { title: "One", stops: [stop("a", "09:00", { legOverride: { km: 12.4, minutes: 35, toStopId: "b" }, chips: [{ text: "Dress code", tone: "amber" }], docId: "v1" }), stop("b", "11:00"), stop("c", "13:00")] },
        { title: "Two", stops: [stop("d", "10:00")] },
      ],
    } as unknown as Trip;
    store.docs = new Map([["k", { id: "k", stopId: "a", day: 1 } as TripDoc], ["free", { id: "free", stopId: "b", day: null } as unknown as TripDoc]]);
  });

  it("keeps a tick made while an older copy of the trip was on screen", async () => {
    const shown = store.trip;
    await patchStop(shown, "a", { done: true });
    await patchStop(shown, "b", { done: true });
    expect([at("a")!.stop.done, at("b")!.stop.done]).toEqual([true, true]);
  });

  it("adds, removes and puts back a stop without undoing what was saved meanwhile", async () => {
    const shown = store.trip;
    await patchStop(shown, "a", { done: true });
    await saveStop(shown, 1, stop("x", "12:00"));
    expect(at("a")!.stop.done).toBe(true);
    const gone = at("b")!.stop;
    await deleteStop(shown, "b", { docs: docs(), photos: [], expenses: [], bookings: [] });
    expect([at("b"), at("x")?.day, at("a")!.stop.done, store.docs.get("free")!.stopId]).toEqual([null, 1, true, null]);
    await restoreStop("t", 1, gone, { docs: ["free"], photos: [], expenses: [], bookings: [] });
    expect(plain(at("b")!.stop)).toEqual(plain(gone));
    expect(store.docs.get("free")).toMatchObject({ stopId: "b", day: null });
  });

  it("changes only the fields that were edited, and undoes only those", async () => {
    const before = plain(store.trip);
    const shown = at("a")!.stop;
    const undo = await editStop("t", shown, 1, { time: "09:15" }, null, docs());
    expect(plain(at("a")!.stop)).toEqual({ ...plain(shown), time: "09:15" });
    // Someone ticks it off before the Undo
    await patchStop(store.trip, "a", { done: true });
    await undo();
    expect(plain(at("a")!.stop)).toEqual({ ...plain(shown), done: true });
    await patchStop(store.trip, "a", { done: undefined });
    expect(plain(store.trip)).toEqual(before);
  });

  it("takes a field off, and an undo puts it back", async () => {
    const shown = at("a")!.stop;
    const undo = await editStop("t", shown, 1, { docId: undefined, note: "New" }, null, docs());
    expect(at("a")!.stop.docId).toBeUndefined();
    await undo();
    expect(plain(at("a")!.stop)).toEqual(plain(shown));
  });

  it("moves a stop with its tickets, and Undo gives back the day, the typed 12.4 km and each ticket's day", async () => {
    const before = plain(store.trip);
    const undo = await moveStopToDay("t", "a", 2, docs());
    expect([at("a")!.day, store.docs.get("k")!.day]).toEqual([2, 2]);
    await undo();
    expect(plain(store.trip)).toEqual(before);
    expect(store.docs.get("k")).toMatchObject({ stopId: "a", day: 1 });
  });

  it("drops a typed way on that can't say where it led when the stop moves, and Undo brings it back", async () => {
    await patchStop(store.trip, "a", { legOverride: { km: 9, minutes: 20 } });
    const undo = await moveStopToDay("t", "a", 2, docs());
    expect(at("a")!.stop.legOverride).toBeNull();
    await undo();
    expect(at("a")).toMatchObject({ day: 1, stop: { legOverride: { km: 9, minutes: 20 } } });
  });

  it("an undo leaves alone what someone else has changed since", async () => {
    // Running late moves b and c, somebody gives c a time of their own, then Undo
    const late = await setTimes("t", 1, { b: "11:30", c: "13:30" });
    await patchStop(store.trip, "c", { time: "16:30" });
    await late();
    expect([at("b")!.stop.time, at("c")!.stop.time]).toEqual(["11:00", "16:30"]);
    // An edit of two fields: the one typed again meanwhile stays
    const edit = await editStop("t", at("b")!.stop, 1, { time: "12:00", note: "Mine" }, null, docs());
    await patchStop(store.trip, "b", { note: "Theirs" });
    await edit();
    expect(at("b")!.stop).toMatchObject({ time: "11:00", note: "Theirs" });
    // Moved to day 2, and by someone else back to day 1 with its ticket: Undo has nothing to move
    const move = await moveStopToDay("t", "a", 2, docs());
    await editStop("t", at("a")!.stop, 2, { time: "09:45" }, 1, docs());
    await move();
    expect([at("a")!.day, at("a")!.stop.time, store.docs.get("k")!.day]).toEqual([1, "09:45", 1]);
  });

  it("a removed stop comes back without a ticket that has gone to another stop since", async () => {
    const gone = at("b")!.stop;
    await deleteStop(store.trip, "b", { docs: docs(), photos: [], expenses: [], bookings: [] });
    store.docs.set("free", { ...store.docs.get("free")!, stopId: "c" });
    await restoreStop("t", 1, gone, { docs: ["free"], photos: [], expenses: [], bookings: [] });
    expect([at("b")?.day, store.docs.get("free")!.stopId]).toEqual([1, "c"]);
  });

  it("puts back a stop that was removed while it was being edited, with what was typed", async () => {
    const shown = at("b")!.stop;
    await deleteStop(store.trip, "b", { docs: [], photos: [], expenses: [], bookings: [] });
    await editStop("t", shown, 1, { note: "By the gate" }, null, docs());
    expect(at("b")).toMatchObject({ day: 1, stop: { note: "By the gate" } });
  });

  it("a new order is taken back with the typed way on it let go of", async () => {
    await patchStop(store.trip, "b", { legOverride: { km: 9, minutes: 20 } });
    const before = plain(store.trip);
    const undo = await setTimes("t", 1, { b: "13:00", c: "11:00" });
    expect([at("b")!.stop.time, at("b")!.stop.legOverride, at("c")!.stop.time]).toEqual(["13:00", null, "11:00"]);
    await patchStop(store.trip, "a", { note: "Added meanwhile" });
    await undo();
    expect(plain(at("b")!.stop)).toEqual(before.days[0].stops[1]);
    expect([at("a")!.stop.note, at("c")!.stop.time]).toEqual(["Added meanwhile", "13:00"]);
  });

  it("an undo of several changes takes them back one after another", async () => {
    const before = plain(store.trip);
    const undo = undoAll([await moveStopToDay("t", "a", 2, docs()), await moveStopToDay("t", "b", 2, docs())]);
    expect([at("a")!.day, at("b")!.day]).toEqual([2, 2]);
    await undo();
    expect(plain(store.trip)).toEqual(before);
  });
});
