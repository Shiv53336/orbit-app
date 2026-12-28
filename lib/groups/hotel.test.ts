import { describe, expect, it } from "vitest";
import type { Room } from "../types";
import { after, bedsIn, bedsLine, countsFor, hasSpaceFor, kindForBeds, nextRoom, nextRoomNo, planStay, roomsFrom, stayWhen, wantsPeople, windowColumns } from "./hotel";

const R = (id: string, kind: string, members: string[] = [], no = id): Room => ({ id, no, kind, members });
let n = 0;
const newId = () => `n${++n}`;

describe("beds in words", () => {
  it("says the number, and the type when it is not the usual one", () => {
    expect(bedsLine(R("1", "Twin"))).toBe("2 beds");
    expect(bedsLine(R("1", "single"))).toBe("1 bed");
    expect(bedsLine(R("1", "Double"))).toBe("Double, 2 beds");
    expect(bedsLine(R("1", "6-bed dorm"))).toBe("6 beds");
    expect(bedsLine(R("1", "Suite"))).toBe("Suite");
    expect(bedsLine(R("1", ""))).toBe("Any number of people");
  });
  it("picking beds keeps a type that already holds that many", () => {
    expect(kindForBeds(2)).toBe("Twin");
    expect(kindForBeds(2, "Double")).toBe("Double");
    expect(kindForBeds(3, "Double")).toBe("Triple");
    expect(kindForBeds(4, "Suite")).toBe("Quad");
  });
});

describe("filling room by room", () => {
  const rooms = [R("a", "Twin", ["1", "2"]), R("b", "Triple", ["3"]), R("c", "Suite", ["4"]), R("d", "Suite"), R("e", "Twin")];
  it("goes on to the next room that wants people, round the list, and never to the same one", () => {
    expect(nextRoom(rooms, "b")?.id).toBe("d");
    expect(nextRoom(rooms, "e")?.id).toBe("b");
    expect(nextRoom([rooms[0], rooms[1]], "b")).toBeNull();
    expect(nextRoom([], "x")).toBeNull();
  });
  it("a room that does not say how many it holds takes anyone, and is done once someone is in it", () => {
    expect(rooms.map(wantsPeople)).toEqual([false, true, false, true, true]);
    expect(hasSpaceFor(rooms[2], 9)).toBe(true);
    expect(hasSpaceFor(rooms[1], 2)).toBe(true);
    expect(hasSpaceFor(rooms[1], 3)).toBe(false);
  });
});

describe("a hotel's rooms", () => {
  it("starts with a bed for everyone", () => {
    for (const p of [0, 1, 2, 3, 7, 28, 150, 151]) expect(bedsIn(countsFor(p)), String(p)).toBe(p);
    expect(countsFor(29)).toEqual({ 1: 0, 2: 13, 3: 1 });
  });
  it("numbers them on from the first, or leaves the numbers for later", () => {
    expect(roomsFrom({ 1: 1, 2: 2, 3: 1 }, "209", newId).map((r) => `${r.no} ${r.kind}`)).toEqual(["209 Twin", "210 Twin", "211 Triple", "212 Single"]);
    expect(roomsFrom({ 1: 0, 2: 2, 3: 0 }, "", newId).map((r) => r.no)).toEqual(["", ""]);
    expect(after("A09")).toBe("A10");
    expect(after("Lotus")).toBe("");
  });
  it("offers the number after the highest", () => {
    expect(nextRoomNo([R("1", "Twin", [], "213"), R("2", "Twin", [], "201")])).toBe("214");
    expect(nextRoomNo([R("1", "Twin", [], "B7")])).toBe("B8");
    expect(nextRoomNo([])).toBe("");
  });
});

describe("the hotel the plan names", () => {
  const days = (...stay: (string | undefined)[]) => stay.map((s) => ({ stay: s }));
  it("takes the first one with no rooming list, and the nights it is named for", () => {
    expect(planStay({ days: days("Hotel A", "Hotel A", "hotel b", "Hotel B ", undefined) })).toEqual({ hotel: "Hotel A", day: 1, nights: 2 });
    expect(planStay({ days: days("Hotel A", "Hotel A", "hotel b", "Hotel B ", undefined), stays: [{ hotel: "HOTEL A" }] })).toEqual({ hotel: "hotel b", day: 3, nights: 2 });
  });
  it("does not count the night after the last day, and is null when there is nothing to offer", () => {
    expect(planStay({ days: days("Hotel A", "Hotel A", "Hotel A") })).toEqual({ hotel: "Hotel A", day: 1, nights: 2 });
    expect(planStay({ days: days(undefined, undefined) })).toBeNull();
    expect(planStay({ days: days("Hotel A"), stays: [{ hotel: "Hotel A" }] })).toBeNull();
  });
  it("writes the nights down", () => {
    expect(stayWhen({ startDate: "2027-01-08" }, 2, 3)).toMatch(/9.*12.*, 3 nights$/);
    expect(stayWhen({ startDate: "2027-01-08" }, 1, 1)).toMatch(/, 1 night$/);
  });
});

it("draws the windows in rows that fill up", () => {
  expect(windowColumns(13)).toBe(4);
  expect(windowColumns(16)).toBe(4);
  expect(windowColumns(24)).toBe(5);
  expect(windowColumns(0)).toBe(4);
});
