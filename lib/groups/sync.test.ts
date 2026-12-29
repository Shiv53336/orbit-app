import { describe, expect, it } from "vitest";
import { applyChange, joinChanges, mergeField } from "../merge";
import { TripWrites, type TripWritesDeps } from "../repo/tripWrites";
import type { RollCall, SubGroup, Trip } from "../types";
import { beginCount, setAway, tickAll, toggleTick, undoCount, untickAll, withTicks } from "./roll";
import { SAME_COUNT_MS, mergeGroups, mergeIds, mergeRollCall } from "./sync";

const MIN = 60_000;
const T0 = 1_800_000_000_000;
const roll = (started: number | undefined, here: string[], over: Partial<RollCall> = {}): RollCall => ({ label: "Hotel lobby", here, at: started ?? 1, by: "x", ...(started != null ? { started } : {}), ...over });
const sorted = (r: RollCall | null | undefined) => [...(r?.here ?? [])].sort();
const G = (id: string, kind: SubGroup["kind"], members: string[] = [], over: Partial<SubGroup> = {}): SubGroup => ({ id, name: id, kind, members, ...over });

describe("two phones, one head count", () => {
  it("merges ids as additions and removals", () => {
    expect(mergeIds(["a", "b"], ["a", "c"], ["a", "b", "d"])).toEqual(["a", "d", "c"]);
  });

  it("two leaders ticking the same count keep each other's ticks, and an untick stays unticked", () => {
    const before = roll(T0, ["a", "b"]);
    const out = mergeRollCall(before, roll(T0, ["a", "c"], { at: 9 }), roll(T0, ["a", "b", "d"], { at: 5 }));
    expect(out?.here).toEqual(["a", "d", "c"]);
    expect(out?.started).toBe(T0);
    expect(out?.at).toBe(9);
  });

  it("a new count replaces the one I was looking at", () => {
    const old = roll(T0, ["a", "b", "c"]);
    // Meanwhile another leader ticked d in the old count: that tick belongs to the old count
    expect(mergeRollCall(old, roll(T0 + 3 * 60 * MIN, ["a"], { label: "Dinner" }), roll(T0, ["a", "b", "c", "d"]))).toEqual(roll(T0 + 3 * 60 * MIN, ["a"], { label: "Dinner" }));
  });

  it("two bus leaders start the count with no signal: one count, nobody's ticks lost", () => {
    const yesterday = roll(T0 - 20 * 60 * MIN, ["a1", "a2", "b1", "b2"]);
    const busA = roll(T0, ["a1", "a2"], { by: "hafiz", at: T0 + MIN, counted: { A: { by: "hafiz", at: T0 + MIN } } });
    const busB = roll(T0 + 40_000, ["b1"], { by: "nurul", at: T0 + 2 * MIN, label: "Lobby", counted: { B: { by: "nurul", at: T0 + 2 * MIN } } });
    // Bus A's phone is back first: the server still has yesterday's count, so today's replaces it
    const server = mergeRollCall(yesterday, busA, yesterday);
    expect(server).toEqual(busA);
    // Then Bus B's phone: it also began from yesterday's count
    const both = mergeRollCall(yesterday, busB, server)!;
    expect(sorted(both)).toEqual(["a1", "a2", "b1"]);
    // One count: the earlier start and its label, the latest tick's time, and who counted which bus
    expect(both.started).toBe(T0);
    expect(both.label).toBe("Hotel lobby");
    expect(both.at).toBe(T0 + 2 * MIN);
    expect(both.by).toBe("nurul");
    expect(both.counted).toEqual({ A: { by: "hafiz", at: T0 + MIN }, B: { by: "nurul", at: T0 + 2 * MIN } });
    // The other order gives the same people
    expect(sorted(mergeRollCall(yesterday, busA, mergeRollCall(yesterday, busB, yesterday)))).toEqual(["a1", "a2", "b1"]);
  });

  it("the old rule lost them: the same label on both phones emptied the count", () => {
    // What lib/merge.ts did before: same label three times, so the ticks were merged against yesterday's list
    const yesterday = ["a1", "a2", "b1", "b2"];
    expect(mergeIds(yesterday, ["b1"], ["a1", "a2"])).toEqual([]);
  });

  it("ticks made after the two counts became one still land, and an untick is kept", () => {
    const yesterday = roll(T0 - 20 * 60 * MIN, ["a1", "b1"]);
    const server = roll(T0, ["a1", "a2", "b1"]);
    // Bus B goes on from its own count (started 40 s later): b2 arrives, b1 turns out not to be there
    const out = mergeRollCall(roll(T0 + 40_000, ["b1"]), roll(T0 + 40_000, ["b2"], { at: T0 + 5 * MIN }), server)!;
    expect(sorted(out)).toEqual(["a1", "a2", "b2"]);
    expect(out.started).toBe(T0);
    expect(yesterday.started).toBeLessThan(T0);
  });

  it("counts begun more than half an hour apart are two counts: the later one is the current one", () => {
    const old = roll(T0 - 5 * 60 * MIN, ["x"]);
    const mine = roll(T0, ["a"]);
    const theirs = roll(T0 + SAME_COUNT_MS + MIN, ["b"], { label: "Masjid Quba" });
    expect(mergeRollCall(old, mine, theirs)).toEqual(theirs);
    expect(mergeRollCall(old, theirs, mine)).toEqual(theirs);
    // I was still ticking the morning's count when the afternoon's began: my ticks were for the morning
    expect(mergeRollCall(mine, roll(T0, ["a", "c"]), theirs)).toEqual(theirs);
  });

  it("the same change sent twice gives the same count", () => {
    const old = roll(T0 - 5 * 60 * MIN, ["x"]);
    const mine = roll(T0, ["a", "b"]);
    const once = mergeRollCall(old, mine, old);
    expect(mergeRollCall(old, mine, once)).toEqual(once);
    const ticked = roll(T0, ["a", "b", "c"]);
    const twice = mergeRollCall(mine, ticked, mergeRollCall(mine, ticked, mine));
    expect(twice?.here).toEqual(["a", "b", "c"]);
  });

  it("counts from older apps (no start time) merge as they did", () => {
    const b = roll(undefined, ["a"], { label: "Bus" });
    expect(mergeRollCall(b, roll(undefined, ["a", "b"], { label: "Bus" }), roll(undefined, ["a", "c"], { label: "Bus" }))?.here).toEqual(["a", "c", "b"]);
    expect(mergeRollCall(b, roll(undefined, [], { label: "Dinner" }), roll(undefined, ["a", "c"], { label: "Bus" }))?.label).toBe("Dinner");
    // A new app begins a count over an old app's: it replaces it
    expect(mergeRollCall(b, roll(T0, ["z"]), b)).toEqual(roll(T0, ["z"]));
    expect(mergeRollCall(null, roll(T0, ["z"]), null)).toEqual(roll(T0, ["z"]));
    expect(mergeRollCall(b, null, b)).toBeNull();
  });

  it("renaming the count keeps everyone's ticks, and anything else on the record stays", () => {
    const b = roll(T0, ["a"]);
    const kept = { ...roll(T0, ["a", "c"]), note: "kept by another part of the app" } as RollCall;
    const out = mergeRollCall(b, roll(T0, ["a", "b"], { label: "Hotel lobby, gate 2" }), kept) as RollCall & { note?: string };
    expect(out.label).toBe("Hotel lobby, gate 2");
    expect(out.here).toEqual(["a", "c", "b"]);
    expect(out.note).toBe("kept by another part of the app");
  });

  it("goes through the trip merge", () => {
    const b = roll(T0 - 5 * 60 * MIN, ["a"]);
    expect(sorted(mergeField("rollCall", b, roll(T0, ["b"]), roll(T0 + 1000, ["c"])))).toEqual(["b", "c"]);
  });
});

describe("a head count taken with no signal", () => {
  /** A phone's waiting changes and the one server record they are sent to (lib/repo/tripWrites.ts) */
  function phone(uid: string, server: { trip: Trip }, online: { on: boolean }) {
    let saved: unknown[] = [];
    let n = 0;
    const deps: TripWritesDeps = {
      uid: () => uid,
      commit: async (_id, merge) => {
        server.trip = { ...server.trip, ...merge(server.trip) };
      },
      load: () => saved as never,
      save: (list) => (saved = list),
      changed: () => {},
      lost: (e) => {
        throw e;
      },
      ready: () => online.on,
      newId: () => `${uid}-${n++}`,
    };
    return new TripWrites(deps);
  }
  const guests = (bus: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${bus}${i + 1}`, name: `${bus}${i + 1}`, color: "indigo" as const, userId: null, role: "member" as const }));

  it("84 people in two buses, both leaders offline: 83 ticks arrive and the one untick holds", async () => {
    const A = guests("a", 42);
    const B = guests("b", 42);
    const yesterday = roll(
      T0 - 20 * 60 * MIN,
      [...A, ...B].map((m) => m.id),
      { label: "Hotel lobby" },
    );
    const server = { trip: { id: "t", rollCall: yesterday } as Trip };
    const signalA = { on: false };
    const signalB = { on: false };
    const hafiz = phone("hafiz", server, signalA);
    const nurul = phone("nurul", server, signalB);

    // Each phone shows the trip with its own waiting ticks on top
    const tap = (w: TripWrites, change: (r: RollCall | null) => RollCall) => {
      const seen = w.overlay(server.trip);
      const fresh = seen.rollCall && seen.rollCall.started === yesterday.started ? null : (seen.rollCall ?? null);
      void w.write("t", seen, { rollCall: change(fresh) }).catch(() => {});
    };
    // Bus A: everyone, then untick the one who is missing
    tap(hafiz, (r) => withTicks(r, tickAll(r?.here ?? [], A), { label: "Before Masjid Quba", by: "hafiz", at: T0, groupId: "A" }));
    tap(hafiz, (r) => withTicks(r, toggleTick(r!.here, "a7"), { label: "Before Masjid Quba", by: "hafiz", at: T0 + MIN, groupId: "A" }));
    // Bus B, a little later, one tap at a time
    for (const [i, m] of B.entries()) tap(nurul, (r) => withTicks(r, toggleTick(r?.here ?? [], m.id), { label: "Before Masjid Quba", by: "nurul", at: T0 + 2 * MIN + i * 1000, groupId: "B" }));
    expect(hafiz.waiting("t")).toBeGreaterThan(0);
    expect(server.trip.rollCall).toEqual(yesterday);

    signalB.on = true;
    await nurul.flushAll();
    signalA.on = true;
    await hafiz.flushAll();

    const here = new Set(server.trip.rollCall!.here);
    expect(here.size).toBe(83);
    expect(here.has("a7")).toBe(false);
    expect(B.every((m) => here.has(m.id))).toBe(true);
    expect(server.trip.rollCall!.started).toBe(T0);
    expect(Object.keys(server.trip.rollCall!.counted!).sort()).toEqual(["A", "B"]);
    expect(hafiz.waiting("t") + nurul.waiting("t")).toBe(0);

    // Bus A counts again from nobody: Bus B's 42 ticks stay
    tap(hafiz, (r) => withTicks(r, untickAll(r!.here, A), { label: "Before Masjid Quba", by: "hafiz", at: T0 + 9 * MIN, groupId: "A" }));
    await hafiz.flushAll();
    expect(server.trip.rollCall!.here).toHaveLength(42);
  });

  it("two waiting ticks join into one change", () => {
    const one = { before: { rollCall: null }, after: { rollCall: roll(T0, ["a"]) } };
    const two = { before: { rollCall: roll(T0, ["a"]) }, after: { rollCall: roll(T0, ["a", "b"]) } };
    expect(applyChange(joinChanges(one, two)!, { rollCall: roll(T0 + 1000, ["z"]) } as Trip).rollCall?.here.sort()).toEqual(["a", "b", "z"]);
  });
});

describe("two organisers setting up groups at once", () => {
  it("both keep the people they placed, and a rename and a new group both land", () => {
    const before = [G("A", "bus", ["m1"]), G("B", "bus")];
    const mine = [G("A", "bus", ["m1", "m2"], { name: "Coach 1" }), G("B", "bus"), G("F", "family", ["m1", "m2"])];
    const theirs = [G("A", "bus", ["m1"], { leader: "hafiz" }), G("B", "bus", ["m3", "m4"]), G("C", "bus", ["m5"])];
    expect(mergeGroups(before, mine, theirs)).toEqual([G("A", "bus", ["m1", "m2"], { name: "Coach 1", leader: "hafiz" }), G("B", "bus", ["m3", "m4"]), G("F", "family", ["m1", "m2"]), G("C", "bus", ["m5"])]);
  });

  it("someone I moved to a bus leaves the bus the other phone put them on; a removed group stays removed", () => {
    const before = [G("A", "bus"), G("B", "bus"), G("W", "list")];
    const mine = [G("A", "bus", ["m1"]), G("B", "bus"), G("W", "list", ["m1"])];
    const theirs = [G("A", "bus"), G("B", "bus", ["m1", "m2"]), G("W", "list", ["m2"])];
    const out = mergeGroups(before, mine, theirs);
    expect(out.find((g) => g.id === "A")!.members).toEqual(["m1"]);
    expect(out.find((g) => g.id === "B")!.members).toEqual(["m2"]);
    // A list is not one-each
    expect(out.find((g) => g.id === "W")!.members).toEqual(["m2", "m1"]);
    expect(mergeGroups(before, before.slice(0, 2), theirs).map((g) => g.id)).toEqual(["A", "B"]);
    expect(mergeGroups(before, mine, theirs.slice(1)).map((g) => g.id)).toEqual(["B", "W"]);
  });

  it("the same change sent twice gives the same groups, and it goes through the trip merge", () => {
    const before = [G("A", "bus")];
    const mine = [G("A", "bus", ["m1"]), G("N", "bus", ["m2"])];
    const once = mergeGroups(before, mine, before);
    expect(mergeGroups(before, mine, once)).toEqual(once);
    expect(mergeField("groups", before, mine, [G("A", "bus", ["m9"])])).toEqual([G("A", "bus", ["m9", "m1"]), G("N", "bus", ["m2"])]);
    // The first groups on a trip that had none
    expect(mergeField("groups", undefined, mine, undefined)).toEqual(mine);
  });
});

describe("two phones, people who are not coming", () => {
  const T = 1_800_000_000_000;
  const base = { label: "Lobby", here: ["a"], at: T, by: "u1", started: T };
  it("one marks someone as not coming while the other ticks people: both stay", () => {
    const mine = { ...base, away: ["x"], at: T + 10 };
    const theirs = { ...base, here: ["a", "b"], by: "u2", at: T + 20 };
    expect(mergeRollCall(base, mine, theirs)).toMatchObject({ here: ["a", "b"], away: ["x"], by: "u2" });
    expect(mergeRollCall(base, theirs, mine)).toMatchObject({ here: ["a", "b"], away: ["x"] });
  });
  it("ticked on one phone and not coming on the other: the newest is right, whichever arrives last", () => {
    const away = setAway(base, ["b"], true, { by: "u1", at: T + 5 });
    const here = (at: number) => withTicks(base, ["a", "b"], { label: "Lobby", by: "u2", at });
    for (const out of [mergeRollCall(base, away, here(T + 9)), mergeRollCall(base, here(T + 9), away)]) expect(out).toMatchObject({ here: ["a", "b"], away: [] });
    for (const out of [mergeRollCall(base, away, here(T + 2)), mergeRollCall(base, here(T + 2), away)]) expect(out).toMatchObject({ here: ["a"], away: ["b"] });
    // It is that person's own tap that counts, not a later one about somebody else
    const later = withTicks(here(T + 2), ["a", "b", "c"], { label: "Lobby", by: "u2", at: T + 20 });
    expect(mergeRollCall(base, later, away)).toMatchObject({ here: ["a", "c"], away: ["b"] });
  });
  it("coming after all is kept", () => {
    const off = { ...base, away: ["b"] };
    expect(mergeRollCall(off, setAway(off, ["b"], false, { by: "u1", at: T + 5 }), { ...off, here: ["a", "c"], at: T + 9 })).toMatchObject({ here: ["a", "c"], away: [] });
  });
  it("said while the other phone begins the next count of the day, it holds for that one too", () => {
    const said = setAway(base, ["x"], true, { by: "u2", at: T + 50 });
    const next = beginCount(base, { label: "Temple", by: "u1", at: T + 3_600_000 });
    expect(mergeRollCall(base, next, said)).toEqual({ ...next, away: ["x"] });
    expect(mergeRollCall(base, beginCount(base, { label: "Temple", by: "u1", at: T + 26 * 3_600_000 }), said)?.away).toBeUndefined();
  });
  it("a new count after everyone left starts from nobody", () => {
    const left = { ...base, left: T + 100 };
    const next = { label: "Temple", here: ["c"], at: T + 60 * 60_000, by: "u1", started: T + 60 * 60_000 };
    expect(mergeRollCall(left, next, left)).toEqual(next);
  });
});

describe("one phone taps Let's go", () => {
  const T = 1_800_000_000_000;
  const full: RollCall = { label: "Lobby", here: ["a", "b", "c"], at: T, by: "u1", started: T - 60_000 };
  const left = { ...full, left: T + 1000 };
  const untick = (from: RollCall, at: number) => withTicks(from, ["a", "b"], { label: "Lobby", by: "u2", at });

  it("a later correction on another phone opens the count again, whether or not that phone saw the others leave", () => {
    for (const from of [full, left]) {
      const out = mergeRollCall(from, untick(from, T + 5000), left)!;
      expect([out.here, out.left]).toEqual([["a", "b"], undefined]);
    }
    // The other way round: the correction is on the server when the phone that left comes back
    expect(mergeRollCall(full, left, untick(full, T + 5000))).toMatchObject({ here: ["a", "b"] });
    expect(mergeRollCall(full, left, untick(full, T + 5000))?.left).toBeUndefined();
  });
  it("a tap from before that arrives late does not", () => {
    const out = mergeRollCall(full, untick(full, T + 500), left)!;
    expect([out.here, out.left]).toEqual([["a", "b"], T + 1000]);
  });
  it("Undo opens it again", () => {
    const back = undoCount(full, left, left, { by: "u1", at: T + 3000 })!;
    expect(mergeRollCall(left, back, left)?.left).toBeUndefined();
    // Another leader's phone said the same thing meanwhile
    expect(mergeRollCall(left, back, { ...left, tapped: { z: T + 2 } })?.left).toBeUndefined();
  });
});

describe("undo, when the server merges what each phone sends", () => {
  const T = new Date(2026, 11, 28, 12, 0).getTime();
  const tick = (at: number, by = "u1") => ({ label: "Lobby", by, at });
  const was: RollCall = { label: "Lobby", here: ["a", "b"], at: T, by: "u1", started: T - 1000 };
  it("all here, not coming and start again go back, and another leader's tick in between stays", () => {
    for (const done of [withTicks(was, ["a", "b", "c", "d"], tick(T + 10)), setAway(was, ["b", "c"], true, tick(T + 10)), beginCount(was, tick(T + 10))]) {
      const server = mergeRollCall(was, done, was)!;
      const back = undoCount(was, done, server, tick(T + 20))!;
      expect(sorted(mergeRollCall(server, back, server))).toEqual(["a", "b"]);
      // e is ticked on another phone before the undo arrives
      const more = mergeRollCall(server, withTicks(server, [...server.here, "e"], tick(T + 15, "u2")), server)!;
      const out = mergeRollCall(server, back, more)!;
      expect(sorted(out)).toEqual(["a", "b", "e"]);
      expect([out.started, out.away ?? []]).toEqual([was.started, []]);
    }
  });
  it("a tick made on the count that was started again does not come back into the new one", () => {
    const next = beginCount(was, tick(T + 1000));
    expect(mergeRollCall(was, withTicks(was, ["a", "b", "c"], tick(T + 500, "u2")), next)?.here).toEqual([]);
    expect(mergeRollCall(was, withTicks(was, ["a", "b", "c"], tick(T + 2000, "u2")), next)?.here).toEqual(["c"]);
  });
});
