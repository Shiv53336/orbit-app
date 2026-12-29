import { describe, expect, it } from "vitest";
import type { Room, Stay, SubGroup } from "../types";
import { after, bedsIn, bedsLine, countsFor, familyNews, hasSpaceFor, hotelWindows, kindForBeds, nextRoom, nextRoomNo, planStay, roomsFrom, stayNames, stayWhen, wantsPeople, windowColumns } from "./hotel";
import { placeFamilies } from "./rooming";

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

describe("two stays at one hotel", () => {
  const S = (id: string, hotel: string, when: string) => ({ id, hotel, when });
  it("are told apart by their nights, or by which one it is", () => {
    expect([...stayNames([S("a", "Ganges View", "5 nights"), S("b", "ganges view ", "1 night, 12 January"), S("c", "Bliss", "2 nights")]).values()]).toEqual(["Ganges View, 5 nights", "ganges view, 1 night, 12 January", "Bliss"]);
    expect([...stayNames([S("a", "Ganges View", ""), S("b", "Ganges View", "1 night")]).values()]).toEqual(["Ganges View, stay 1", "Ganges View, 1 night"]);
    expect([...stayNames([S("a", "Ganges View", "1 night"), S("b", "Ganges View", "1 night")]).values()]).toEqual(["Ganges View, stay 1", "Ganges View, stay 2"]);
  });
});

describe("families that are not in one room", () => {
  const F = (id: string, members: string[]): SubGroup => ({ id, name: id, kind: "family", members });
  const stay = (rooms: Room[]): Stay[] => [{ id: "s", hotel: "H", when: "", rooms }];
  const kale = F("Kale", ["1", "2", "3"]);
  it("half placed in a full room: said, and nothing is promised", () => {
    const n = familyNews(stay([R("301", "Triple", ["1", "x", "y"]), R("302", "Triple")]), "s", [kale]);
    expect(n.apart).toMatchObject([{ family: { name: "Kale" }, unplaced: 2, rooms: [{ id: "301" }] }]);
    expect([n.can, n.cannot]).toEqual([[], []]);
  });
  it("half placed with beds left there: can be put together", () => {
    const n = familyNews(stay([R("301", "Quad", ["1", "x"])]), "s", [kale]);
    expect(n.can.map((f) => f.name)).toEqual(["Kale"]);
  });
  it("nobody placed: only when a room is big enough, and two families do not count on the same room", () => {
    expect(familyNews(stay([R("1", "Twin")]), "s", [kale])).toMatchObject({ apart: [], can: [], cannot: [{ name: "Kale" }] });
    const rooms = stay([R("1", "Triple"), R("2", "Twin")]);
    const n = familyNews(rooms, "s", [kale, F("Shah", ["4", "5", "6"])]);
    expect([n.can.length, n.cannot.length]).toEqual([1, 1]);
    expect(placeFamilies(rooms, "s", [kale, F("Shah", ["4", "5", "6"])]).placed).toEqual(n.can);
    expect(familyNews(stay([]), "s", [kale]).cannot).toEqual([]);
  });
});

it("a big hotel that is partly full does not look full (AGR-8)", () => {
  const rooms = (full: number, all: number) => Array.from({ length: all }, (_, i): 0 | 2 => (i < full ? 2 : 0));
  expect(hotelWindows(rooms(3, 10))).toEqual(rooms(3, 10));
  const big = hotelWindows(rooms(24, 40));
  expect(big).toHaveLength(24);
  // 24 of 40 rooms: 14 of the 24 windows, and one that is half lit
  expect([2, 1, 0].map((n) => big.filter((x) => x === n).length)).toEqual([14, 1, 9]);
  expect(hotelWindows(rooms(40, 40)).every((x) => x === 2)).toBe(true);
});
