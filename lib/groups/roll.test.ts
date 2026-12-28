import { describe, expect, it } from "vitest";
import { rollCallState } from "../agency";
import type { Trip } from "../types";
import { sampleTrip } from "./sample";
import { NO_GROUP, beginCount, carriesOn, countsByGroup, groupStatus, myGroups, rollByGroup, rollSummary, setAway, tickAll, toggleTick, undoCount, untickAll, withTicks } from "./roll";

const NOW = 1_800_000_000_000;
/** The Umrah group from the brief: 84 travellers in two buses, each with its own leader */
const umrah = (here?: number): Trip => sampleTrip({ travellers: 84, noPlan: true, now: NOW, here });

describe("roll call by bus", () => {
  it("83 of 84 here, Bus A 41/42", () => {
    const t = umrah();
    const missing = t.groups![0].members[5];
    const roll = rollByGroup({ ...t, rollCall: { ...t.rollCall!, here: t.rollCall!.here.concat(t.members.slice(-1)[0].id).filter((id) => id !== missing) } });
    expect(roll.total).toBe(84);
    expect(roll.here).toBe(83);
    expect(roll.groups.map((g) => [g.name, g.here.length, g.total])).toEqual([
      ["Bus A", 41, 42],
      ["Bus B", 42, 42],
    ]);
    expect(rollSummary(roll)).toBe("83 of 84 here, Bus A 41/42");
    expect(roll.missing.map((m) => m.id)).toEqual([missing]);
    expect(roll.groups[0].leader?.name).toBe("Ustaz Hafiz Rahman 1");
    expect(roll.groups[1].leader?.name).toBe("Ustazah Nurul Huda 2");
    expect(groupStatus(roll.groups[0])).toEqual({ text: "1 not here", tone: "warn" });
    expect(groupStatus(roll.groups[1])).toEqual({ text: "All here", tone: "ok" });
  });

  it("the whole-trip count is the one the roll call always gave", () => {
    const t = umrah(60);
    const old = rollCallState(t);
    const roll = rollByGroup(t);
    expect([roll.here, roll.total, roll.missing.length]).toEqual([old.here.length, old.total, old.missing.length]);
    expect(rollSummary(roll)).toBe("60 of 84 here, Bus A 30/42, Bus B 30/42");
    expect(rollSummary(rollByGroup(umrah(84)))).toBe("84 of 84 here, every bus complete");
  });

  it("a trip with no buses is one group, counted as before", () => {
    const { groups: _groups, ...t } = umrah(80);
    expect(countsByGroup(t)).toBe(false);
    const roll = rollByGroup(t);
    expect(roll.groups).toHaveLength(1);
    expect(roll.groups[0].group).toBeNull();
    expect(roll.groups[0].name).toBe("Everyone");
    expect(rollSummary(roll)).toBe("80 of 84 here");
    // Families and lists alone do not make it a roll call by bus
    expect(countsByGroup({ ...t, groups: umrah().groups!.filter((g) => g.kind !== "bus") })).toBe(false);
    expect(countsByGroup(umrah())).toBe(true);
  });

  it("travellers on no bus are counted too, and tour leaders are not", () => {
    const t = umrah(0);
    const [busA, busB, ...rest] = t.groups!;
    const off = busA.members.slice(0, 3);
    const leaderMember = t.members.find((m) => m.userId === t.agency!.leaders![0])!;
    const roll = rollByGroup({ ...t, groups: [{ ...busA, members: [...busA.members.slice(3), leaderMember.id] }, busB, ...rest] });
    expect(roll.groups.map((g) => [g.name, g.total])).toEqual([
      ["Bus A", 39],
      ["Bus B", 42],
      ["Not on a bus", 3],
    ]);
    expect(roll.groups[2].missing.map((m) => m.id)).toEqual(off);
    expect(roll.total).toBe(84);
    // The sample notes who counted each bus; "Not on a bus" has no ticks and nobody has counted it
    expect(groupStatus(roll.groups[0])).toEqual({ text: "39 not here", tone: "warn" });
    expect(groupStatus(roll.groups[2])).toEqual({ text: "Not counted yet", tone: "idle" });
    expect(groupStatus({ ...roll.groups[2], total: 0, missing: [] })).toEqual({ text: "Nobody yet", tone: "idle" });
  });

  it("each leader's own bus is theirs to count", () => {
    const t = umrah();
    const [hafiz, nurul] = t.agency!.leaders!;
    expect(myGroups(t, hafiz).map((g) => g.name)).toEqual(["Bus A"]);
    expect(myGroups(t, nurul).map((g) => g.name)).toEqual(["Bus B"]);
    expect(myGroups(t, t.ownerId)).toEqual([]);
    // No longer a tour leader: no longer theirs
    expect(myGroups({ ...t, agency: { ...t.agency!, leaders: [nurul] } }, hafiz)).toEqual([]);
  });

  it("everyone here in one tap, then untick the missing; counting a bus again leaves the other bus alone", () => {
    const t = umrah(0);
    const [busA, busB] = rollByGroup(t).groups;
    let here = tickAll([], busA.missing);
    expect(here).toHaveLength(42);
    here = toggleTick(here, busA.missing[3].id);
    expect(here).toHaveLength(41);
    here = tickAll(here, busB.missing);
    expect(here).toHaveLength(83);
    expect(tickAll(here, busB.missing)).toHaveLength(83);
    expect(untickAll(here, busA.missing)).toEqual(busB.missing.map((m) => m.id));
  });

  it("a new count gets a start time; a count in progress keeps its own, and who counted which bus is noted", () => {
    const first = withTicks(null, ["a"], { label: "  ", by: "hafiz", at: NOW, groupId: "A" });
    expect(first).toEqual({ started: NOW, label: "Roll call", here: ["a"], at: NOW, by: "hafiz", counted: { A: { by: "hafiz", at: NOW } }, tapped: { a: NOW } });
    const next = withTicks(first, ["a", "b"], { label: "Lobby", by: "nurul", at: NOW + 5, groupId: NO_GROUP });
    expect(next.started).toBe(NOW);
    expect(next.label).toBe("Lobby");
    expect(next.counted).toEqual({ A: { by: "hafiz", at: NOW }, [NO_GROUP]: { by: "nurul", at: NOW + 5 } });
    // A count from an older app has no start time and is not given one half-way through
    expect(withTicks({ label: "Bus", here: [], at: 1, by: "x" }, ["a"], { label: "Bus", by: "x", at: 2 })).toEqual({ label: "Bus", here: ["a"], at: 2, by: "x", tapped: { a: 2 } });
  });
});

describe("people who are not coming", () => {
  it("are neither here nor missing, and come back when they do", () => {
    const t = umrah(80);
    const roll = rollByGroup(t);
    const off = roll.missing[0].id;
    const ticked = t.rollCall!.here[0];
    const rec = setAway(t.rollCall!, [off, ticked], true, { by: "u", at: NOW + 1 });
    expect(rec.here).not.toContain(ticked);
    const next = rollByGroup({ ...t, rollCall: rec });
    expect([next.here, next.total, next.missing.length, next.away.length]).toEqual([79, 82, 3, 2]);
    expect(rollCallState({ ...t, rollCall: rec })).toMatchObject({ total: 82 });
    const back = rollByGroup({ ...t, rollCall: setAway(rec, [off], false, { by: "u", at: NOW + 2 }) });
    expect([back.total, back.missing.length, back.away.length]).toEqual([83, 4, 1]);
  });
});

it("a count is carried on for a while, and not after the group has moved on", () => {
  const roll = withTicks(null, ["a"], { label: "Lobby", by: "u", at: 1000 });
  expect(carriesOn(roll, 1500, 1000)).toBe(true);
  expect(carriesOn(roll, 2500, 1000)).toBe(false);
  expect(carriesOn({ ...roll, left: 1200 }, 1500, 1000)).toBe(false);
  expect(carriesOn(null, 1500, 1000)).toBe(false);
});

describe("after the group has moved on", () => {
  const full = { label: "Lobby", here: ["a", "b"], at: 1000, by: "u", started: 900, left: 2000 };
  it("a later untick opens the count again, also on a phone whose clock is slow", () => {
    const later = withTicks(full, ["a"], { label: "Lobby", by: "v", at: 3000 });
    expect(later.left).toBeUndefined();
    expect(later.at).toBe(3000);
    expect(withTicks(full, ["a"], { label: "Lobby", by: "v", at: 1500 }).at).toBe(2001);
    expect(setAway(full, ["b"], true, { by: "v", at: 3000 })).toMatchObject({ here: ["a"], away: ["b"], at: 3000 });
  });
});

describe("not coming, for the rest of the day", () => {
  const NOON = new Date(2026, 11, 28, 12, 0).getTime();
  const last = setAway(withTicks(null, ["a", "b"], { label: "Lobby", by: "u", at: NOON }), ["b", "c"], true, { by: "u", at: NOON + 1 });
  it("the next count of the day begins without them; the next day's has everyone", () => {
    expect(beginCount(last, { label: "Temple", by: "u", at: NOON + 5 * 3_600_000 })).toEqual({ label: "Temple", here: [], away: ["b", "c"], at: NOON + 5 * 3_600_000, by: "u", started: NOON + 5 * 3_600_000 });
    expect(beginCount(last, { label: "Temple", by: "u", at: NOON + 24 * 3_600_000 }).away).toBeUndefined();
    expect(beginCount(null, { label: "", by: "u", at: NOON }).label).toBe("Roll call");
  });
  it("whoever is ticked has come after all", () => {
    expect(withTicks(last, ["a", "c"], { label: "Lobby", by: "u", at: NOON + 2 })).toMatchObject({ here: ["a", "c"], away: ["b"] });
    // An app from before "not coming" ticks them without taking them off that list
    const t = umrah(0);
    const [x, y] = rollByGroup(t).missing;
    const roll = rollByGroup({ ...t, rollCall: { ...t.rollCall!, here: [x.id], away: [x.id, y.id] } });
    expect([roll.here, roll.away.map((m) => m.id), roll.total]).toEqual([1, [y.id], 83]);
    expect(rollCallState({ ...t, rollCall: { ...t.rollCall!, here: [x.id], away: [x.id, y.id] } })).toMatchObject({ here: [x], total: 83 });
  });
  it("a bus that all stays behind says so", () => {
    const t = umrah(0);
    const [busA, busB] = rollByGroup({ ...t, rollCall: { ...t.rollCall!, away: t.groups![0].members } }).groups;
    expect([busA.total, busA.away.length, groupStatus(busA).text]).toEqual([0, 42, "Not coming"]);
    expect(groupStatus(busB).text).toBe("42 not here");
  });
});

describe("undo of a tap at roll call", () => {
  const tick = (at: number) => ({ label: "Lobby", by: "u", at });
  const was = withTicks(withTicks(null, ["a", "b"], tick(1000)), ["a"], tick(1100));
  it("takes back only what that tap did", () => {
    const done = withTicks(
      was,
      tickAll(
        was.here,
        ["b", "c", "d"].map((id) => ({ id }) as never),
      ),
      { ...tick(2000), groupId: "A" },
    );
    // Another leader unticked nobody but marked e, and said d is not coming
    const now = setAway(withTicks(done, [...done.here, "e"], { label: "Lobby", by: "v", at: 2500 }), ["f"], true, { by: "v", at: 2600 });
    const back = undoCount(was, done, now, { by: "u", at: 3000 })!;
    expect(back.here).toEqual(["a", "e"]);
    expect(back.away).toEqual(["f"]);
    expect(back.counted).toBeUndefined();
    expect([back.started, back.at]).toEqual([was.started, 3000]);
  });
  it("a count started again goes back to the one before it, with what was ticked since", () => {
    const again = beginCount(was, tick(5000));
    const now = withTicks(again, ["z"], { label: "Lobby", by: "v", at: 5500 });
    expect(undoCount(was, again, now, { by: "u", at: 6000 })).toMatchObject({ here: ["a", "z"], started: was.started, at: 6000 });
  });
  it('"not coming" and "Let\'s go" too, and nothing once another count has begun', () => {
    const off = setAway(was, ["a"], true, { by: "u", at: 2000 });
    expect(undoCount(was, off, off, { by: "u", at: 2100 })).toMatchObject({ here: ["a"], away: [] });
    const gone = { ...was, left: 3000 };
    const back = undoCount(was, gone, gone, { by: "u", at: 2900 })!;
    expect([back.left, back.at, back.here]).toEqual([undefined, 3001, ["a"]]);
    expect(undoCount(was, gone, beginCount(gone, tick(9000)), { by: "u", at: 9500 })).toBeNull();
    expect(undoCount(was, gone, null, { by: "u", at: 9500 })).toBeNull();
  });
});
