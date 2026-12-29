import { describe, expect, it } from "vitest";
import { linkMember } from "../members";
import type { Member, SubGroup, Trip } from "../types";
import { addGroup, assign, groupOf, groupsOf, leaderOf, leadersOf, matchPasted, nextGroupName, removeGroup, renameGroup, setLeader, sizesLine, splitEvenly, unassign, ungrouped } from "./groups";

const M = (id: string, name = id, userId: string | null = null): Member => ({ id, name, color: "indigo", userId, role: "member" });
const people = (n: number) => Array.from({ length: n }, (_, i) => M(`m${i + 1}`, `Traveller ${i + 1}`));
const G = (id: string, kind: SubGroup["kind"], members: string[] = [], name = id): SubGroup => ({ id, name, kind, members });
const trip = (members: Member[], groups?: SubGroup[]): Pick<Trip, "members" | "agency" | "ownerId" | "groups"> => ({
  ownerId: "agent",
  agency: { ownerId: "agent", name: "Contoh Travel", leaders: ["u-hafiz", "u-nurul"] },
  members: [M("m-agent", "Contoh Travel", "agent"), M("m-hafiz", "Ustaz Hafiz", "u-hafiz"), M("m-nurul", "Ustazah Nurul", "u-nurul"), ...members],
  ...(groups ? { groups } : {}),
});

describe("groups", () => {
  it("a trip with no groups has none, and everyone is ungrouped", () => {
    const t = trip(people(3));
    expect(groupsOf(t)).toEqual([]);
    expect(ungrouped(t, "bus").map((m) => m.id)).toEqual(["m-hafiz", "m-nurul", "m1", "m2", "m3"]);
  });

  it("adds, renames and removes a group; an empty name adds nothing", () => {
    let g = addGroup([], "a", "  Bus   A ", "bus", "u-hafiz");
    expect(g).toEqual([{ id: "a", name: "Bus A", kind: "bus", leader: "u-hafiz", members: [] }]);
    expect(addGroup(g, "b", "   ", "bus")).toBe(g);
    g = renameGroup(g, "a", "Coach 1");
    expect(g[0].name).toBe("Coach 1");
    expect(renameGroup(g, "a", " ")).toBe(g);
    expect(setLeader(g, "a", null)[0].leader).toBeNull();
    expect(removeGroup(g, "a")).toEqual([]);
  });

  it("a traveller is on one bus and in one family: assigning moves them; a list overlaps freely", () => {
    let g = [G("a", "bus", ["m1", "m2"]), G("b", "bus"), G("f", "family", ["m1"]), G("w", "list", ["m1"])];
    g = assign(g, "b", ["m2", "m3", "m3"]);
    expect(g[0].members).toEqual(["m1"]);
    expect(g[1].members).toEqual(["m2", "m3"]);
    // Being on a bus changes nothing about the family or the list
    expect(g[2].members).toEqual(["m1"]);
    g = assign(g, "w", ["m2"]);
    expect(g[3].members).toEqual(["m1", "m2"]);
    expect(groupOf(g, "bus", "m2")?.id).toBe("b");
    expect(groupOf(g, "family", "m2")).toBeNull();
    expect(unassign(g, "b", ["m2"])[1].members).toEqual(["m3"]);
    expect(assign(g, "nope", ["m1"])).toBe(g);
  });

  it("someone who left the trip is in no group any more", () => {
    const t = trip(people(2), [G("a", "bus", ["m1", "gone", "m2"])]);
    expect(groupsOf(t, "bus")[0].members).toEqual(["m1", "m2"]);
    expect(groupsOf(t, "family")).toEqual([]);
  });

  it("splits 84 travellers evenly between two buses", () => {
    const all = people(84);
    const g = splitEvenly([G("a", "bus"), G("b", "bus")], all);
    expect(g.map((x) => x.members.length)).toEqual([42, 42]);
    expect(new Set(g.flatMap((x) => x.members)).size).toBe(84);
  });

  it("splitting evenly keeps a family on one bus, leaves those already on a bus where they are, and fills the emptier bus", () => {
    const all = people(10);
    const start = [G("a", "bus", ["m1", "m2", "m3"]), G("b", "bus"), G("f", "family", ["m4", "m5", "m6", "m7"]), G("p", "family", ["m8", "m9"])];
    const g = splitEvenly(start, all);
    const bus = (id: string) => groupOf(g, "bus", id)!.id;
    expect(["m1", "m2", "m3"].map(bus)).toEqual(["a", "a", "a"]);
    expect(new Set(["m4", "m5", "m6", "m7"].map(bus)).size).toBe(1);
    expect(new Set(["m8", "m9"].map(bus)).size).toBe(1);
    expect(g.slice(0, 2).map((x) => x.members.length).sort()).toEqual([5, 5]);
    // Three buses and 120 people: 40 each
    expect(splitEvenly([G("a", "bus"), G("b", "bus"), G("c", "bus")], people(120)).map((x) => x.members.length)).toEqual([40, 40, 40]);
    // No bus yet: nothing happens
    expect(splitEvenly([G("f", "family", ["m1"])], all)).toEqual([G("f", "family", ["m1"])]);
  });

  it("a tour leader who still stands on a bus is no seat, in the split and in the note (AGC-3)", () => {
    const all = people(39);
    const g = splitEvenly([G("a", "bus", ["m-hafiz", ...all.slice(0, 5).map((m) => m.id)], "Bus 1"), G("b", "bus", [], "Bus 2")], all);
    expect(sizesLine(g, all)).toBe("Bus 1 20, Bus 2 19");
  });

  it("reads a pasted list of names as travellers of this trip", () => {
    const list = [M("m1", "Siti Aminah binti Yusof"), M("m2", "Muhammad Hafiz bin Abdullah"), M("m3", "Asha Kulkarni"), M("m4", "Asha Deshmukh"), M("m5", "Ravi Deshmukh")];
    const r = matchPasted("1) Siti Aminah binti Yusof, +60 12-345 6789\n2. MUHAMMAD HAFIZ BIN ABDULLAH\n3) Ravi\nAsha\nSomeone Else\nSiti Aminah", list);
    expect(r.found.map((m) => m.id)).toEqual(["m1", "m2", "m5"]);
    // "Asha" could be two people, and "Someone Else" is nobody: left for the organiser
    expect(r.unknown).toEqual(["Asha", "Someone Else"]);
    expect(matchPasted("", list)).toEqual({ found: [], unknown: [] });
  });

  it("a group's leader is chosen from the people who run the trip", () => {
    const t = trip(people(1));
    expect(leadersOf(t)).toEqual([
      { uid: "agent", name: "Contoh Travel" },
      { uid: "u-hafiz", name: "Ustaz Hafiz" },
      { uid: "u-nurul", name: "Ustazah Nurul" },
    ]);
    expect(leaderOf(t, { leader: "u-nurul" })?.name).toBe("Ustazah Nurul");
    // Someone who is no longer a tour leader leads nothing
    expect(leaderOf(t, { leader: "u-gone" })).toBeNull();
    expect(leaderOf(t, {})).toBeNull();
    expect(leadersOf({ members: [], agency: null })).toEqual([]);
  });

  it("suggests the next bus name", () => {
    expect(nextGroupName([], "bus")).toBe("Bus A");
    expect(nextGroupName([G("a", "bus", [], "Bus A"), G("b", "bus", [], "bus b")], "bus")).toBe("Bus C");
    expect(nextGroupName([], "family")).toBe("");
  });

  it("someone who joins in place of a name on the list keeps that name's bus and family", () => {
    const members = [M("listed", "Siti Aminah"), M("joined", "Siti", "u-siti"), M("m3", "Other")];
    const out = linkMember({ members, groups: [G("a", "bus", ["listed", "m3"]), G("b", "bus", ["joined"]), G("f", "family", ["m3", "listed"])] }, "listed", "joined");
    expect(out.groups).toEqual([G("a", "bus", ["joined", "m3"]), G("b", "bus", ["joined"]), G("f", "family", ["m3", "joined"])]);
    expect(linkMember({ members, groups: [G("a", "bus", ["m3"])] }, "listed", "joined").groups).toBeUndefined();
  });
});
