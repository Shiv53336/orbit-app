import { describe, expect, it } from "vitest";
import { rollCallState } from "../agency";
import type { Trip } from "../types";
import { sampleTrip } from "./sample";
import { NO_GROUP, carriesOn, countsByGroup, groupStatus, myGroups, rollByGroup, rollSummary, setAway, tickAll, toggleTick, untickAll, withTicks } from "./roll";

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
    expect(first).toEqual({ started: NOW, label: "Roll call", here: ["a"], at: NOW, by: "hafiz", counted: { A: { by: "hafiz", at: NOW } } });
    const next = withTicks(first, ["a", "b"], { label: "Lobby", by: "nurul", at: NOW + 5, groupId: NO_GROUP });
    expect(next.started).toBe(NOW);
    expect(next.label).toBe("Lobby");
    expect(next.counted).toEqual({ A: { by: "hafiz", at: NOW }, [NO_GROUP]: { by: "nurul", at: NOW + 5 } });
    // A count from an older app has no start time and is not given one half-way through
    expect(withTicks({ label: "Bus", here: [], at: 1, by: "x" }, ["a"], { label: "Bus", by: "x", at: 2 })).toEqual({ label: "Bus", here: ["a"], at: 2, by: "x" });
  });
});

describe("people who are not coming", () => {
  it("are neither here nor missing, and come back when they do", () => {
    const t = umrah(80);
    const roll = rollByGroup(t);
    const off = roll.missing[0].id;
    const ticked = t.rollCall!.here[0];
    const rec = setAway(t.rollCall!, [off, ticked], true);
    expect(rec.here).not.toContain(ticked);
    const next = rollByGroup({ ...t, rollCall: rec });
    expect([next.here, next.total, next.missing.length, next.away.length]).toEqual([79, 82, 3, 2]);
    expect(rollCallState({ ...t, rollCall: rec })).toMatchObject({ total: 82 });
    const back = rollByGroup({ ...t, rollCall: setAway(rec, [off], false) });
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
