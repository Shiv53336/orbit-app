import { describe, expect, it } from "vitest";
import { roomingText, stayState } from "../agency";
import type { Member, Room, Stay, SubGroup, Trip } from "../types";
import { sampleTrip } from "./sample";
import { bedsFree, carryRooms, needRoom, overfull, placeFamilies, placeMany, roomCapacity, roomFill, roomIn, roomName, roomingListText, splitFamilies, unplacedBlocks } from "./rooming";

const M = (id: string, name = id): Member => ({ id, name, color: "indigo", userId: null, role: "member" });
const R = (id: string, kind: string, members: string[] = [], no = id): Room => ({ id, no, kind, members });
const S = (rooms: Room[], id = "s1"): Stay => ({ id, hotel: "Hotel contoh Makkah", when: "4 nights", rooms });
const F = (id: string, members: string[]): SubGroup => ({ id, name: `${id} family`, kind: "family", members });

describe("how many a room holds", () => {
  it("reads the room type", () => {
    expect(roomCapacity("Single")).toBe(1);
    expect(roomCapacity("Twin")).toBe(2);
    expect(roomCapacity("double")).toBe(2);
    expect(roomCapacity("Triple")).toBe(3);
    expect(roomCapacity("Quad")).toBe(4);
    expect(roomCapacity("Quad (sea view)")).toBe(4);
    expect(roomCapacity("Quint")).toBe(5);
    expect(roomCapacity("6-bed dorm")).toBe(6);
    expect(roomCapacity("5 sharing")).toBe(5);
    expect(roomCapacity("3")).toBe(3);
  });
  it("does not guess when the type does not say", () => {
    for (const kind of ["", "Suite", "Family", "Deluxe 201"]) expect(roomCapacity(kind), kind).toBeNull();
    // A number that is not a head count is not read as one
    expect(roomCapacity("Twin 2nd floor")).toBe(2);
    expect(roomCapacity("Double + 1 cot")).toBe(2);
    expect(bedsFree(R("1", "Suite", ["a"]))).toBeNull();
    expect(bedsFree(R("1", "Quad", ["a"]))).toBe(3);
    expect(roomFill(R("1", "Quad", ["a", "b"]))).toBe("2 of 4");
    expect(roomFill(R("1", "Suite", ["a"]))).toBe("1 person");
    expect(roomFill(R("1", "", ["a", "b"]))).toBe("2 people");
  });
});

describe("placing several people at once", () => {
  const stays = [S([R("r1", "Quad", ["a", "b", "c"], "201"), R("r2", "Twin", ["d"], "202"), R("r3", "Suite", [], "301")]), S([R("x1", "Twin", ["a"])], "s2")];

  it("a Quad holds four: the fifth person is refused, in words", () => {
    const full = placeMany(stays, "s1", "r1", ["e"]);
    expect(full.ok).toBe(true);
    const fifth = placeMany((full as { stays: Stay[] }).stays, "s1", "r1", ["f"]);
    expect(fifth).toEqual({ ok: false, reason: "Room 201 is a Quad: it holds 4. It is full." });
    expect(placeMany(stays, "s1", "r1", ["e", "f"])).toEqual({ ok: false, reason: "Room 201 is a Quad: it holds 4. It has room for 1 more, not 2." });
  });

  it("places the picked people together and takes them out of the room they were in, at this stay only", () => {
    const out = placeMany(stays, "s1", "r3", ["a", "d", "z", "z"]);
    if (!out.ok) throw new Error(out.reason);
    expect(out.stays[0].rooms.map((r) => r.members)).toEqual([["b", "c"], [], ["a", "d", "z"]]);
    expect(out.stays[1]).toBe(stays[1]);
  });

  it("someone already in the room does not count twice, and a missing room is said so", () => {
    expect(placeMany(stays, "s1", "r1", ["a", "b", "c", "e"]).ok).toBe(true);
    expect(placeMany(stays, "s1", "r1", ["a"])).toEqual({ ok: true, stays });
    expect(placeMany(stays, "s1", "gone", ["a"])).toEqual({ ok: false, reason: "That room is no longer on the list." });
  });

  it("shows rooms that were overfilled before the check existed", () => {
    expect(overfull(S([R("q", "Quad", ["a", "b", "c", "d", "e"]), R("t", "Twin", ["f", "g"]), R("s", "Suite", ["1", "2", "3", "4", "5", "6"])])).map((r) => r.id)).toEqual(["q"]);
  });
});

describe("the next hotel starts from the last one", () => {
  it("carries the room types and who shares, without the room numbers or anyone who left", () => {
    let n = 0;
    const rooms = carryRooms(S([R("r1", "Quad", ["a", "b", "gone"], "201"), R("r2", "Twin", ["c", "d"], "202"), R("r3", "Twin", [], "203"), R("r4", "Single", ["left"], "204")]), [M("a"), M("b"), M("c"), M("d"), M("e")], () => `new${++n}`);
    expect(rooms).toEqual([
      { id: "new1", no: "", kind: "Quad", members: ["a", "b"] },
      { id: "new2", no: "", kind: "Twin", members: ["c", "d"] },
    ]);
  });

  it("for 84 travellers the second hotel opens with all 84 placed, not 0 of 84", () => {
    const trip = sampleTrip({ travellers: 84, noPlan: true });
    const [makkah] = trip.stays!;
    let n = 0;
    const madinah: Stay = { id: "next", hotel: "Hotel contoh Madinah", when: "", rooms: carryRooms(makkah, trip.members, () => `c${n++}`) };
    expect(stayState(trip, { ...madinah, rooms: [] }).placed).toBe(0);
    const state = stayState(trip, madinah);
    expect(state.placed).toBe(84);
    // The two bus leaders were not roomed at the first hotel: nobody waits for them, and they can still be given a room
    expect(state.unplaced).toEqual([]);
    expect(state.staff.map((m) => m.userId)).toEqual(trip.agency!.leaders);
    expect(needRoom({ ...trip, stays: [madinah] })).toBe(0);
    expect(madinah.rooms.every((r) => r.no === "")).toBe(true);
  });

  it("names a room the hotel has not numbered yet by its type, on screen and in the list for the hotel", () => {
    expect(roomName(R("r", "Twin", [], "201"), 4)).toBe("Room 201");
    expect(roomName(R("r", "Twin", [], " "), 4)).toBe("Twin 5");
    expect(roomName(R("r", "", [], ""), 0)).toBe("Room 1");
    const trip: Pick<Trip, "name" | "members" | "agency" | "ownerId"> = { name: "Umrah", ownerId: "o", agency: null, members: [M("a", "Siti Aminah"), M("b", "Noraini"), M("c", "Hafiz")] };
    const stay = S([R("r1", "Twin", ["a", "b"], ""), R("r2", "Single", ["c"], "12")]);
    expect(roomingListText(trip, stay).split("\n")).toEqual(["Umrah: rooming list for Hotel contoh Makkah, 4 nights", "3 guests, 2 rooms", "", "Twin 1: Siti Aminah, Noraini", "12 (Single): Hafiz"]);
    // Every room numbered: exactly the text the app has always made
    const numbered = S([R("r1", "Twin", ["a", "b"], "11"), R("r2", "Single", ["c"], "12")]);
    expect(roomingListText(trip, numbered)).toBe(roomingText(trip, numbered));
  });

  it("gives a traveller's own card the same name for a room with no number", () => {
    const stay = S([R("r1", "Quad", ["a"], ""), R("r2", "Twin", ["b"], ""), R("r3", "Twin", ["c"], "12")]);
    expect(stay.rooms.map((r) => roomIn(stay, r))).toEqual(["Quad 1", "Twin 2", "Room 12"]);
  });

  it("counts a person with no room at two hotels once", () => {
    const trip: Pick<Trip, "members" | "agency" | "ownerId" | "stays"> = { ownerId: "o", agency: null, members: [M("a"), M("b"), M("c")], stays: [S([R("r1", "Twin", ["a"])]), S([R("r1", "Twin", ["a", "b"])], "s2")] };
    expect(needRoom(trip)).toBe(2);
    expect(needRoom({ ...trip, stays: undefined })).toBe(0);
  });
});

describe("families and pairs stay together", () => {
  const rahman = F("Rahman", ["a", "b", "c", "d"]);
  const pair = F("Pair", ["e", "f"]);
  const big = F("Big", ["g", "h", "i", "j", "k"]);

  it("each family takes the smallest empty room that holds it, the biggest family first", () => {
    const stays = [S([R("t1", "Twin"), R("q1", "Quad"), R("t2", "Twin", ["x"]), R("q2", "Quad"), R("s1", "Suite")])];
    const out = placeFamilies(stays, "s1", [pair, rahman, big]);
    const rooms = Object.fromEntries(out.stays[0].rooms.map((r) => [r.id, r.members]));
    // Five people fit no Quad: they take the room whose type gives no size
    expect(rooms).toEqual({ t1: ["e", "f"], q1: ["a", "b", "c", "d"], t2: ["x"], q2: [], s1: ["g", "h", "i", "j", "k"] });
    expect(out.placed.map((f) => f.id)).toEqual(["Big", "Rahman", "Pair"]);
    expect(out.left).toEqual([]);
  });

  it("says which families no room is big enough for, and never overfills one", () => {
    const out = placeFamilies([S([R("t1", "Twin"), R("q1", "Quad", ["z"])])], "s1", [rahman, big, pair]);
    expect(out.left.map((f) => f.id)).toEqual(["Big", "Rahman"]);
    expect(out.stays[0].rooms.map((r) => r.members)).toEqual([["e", "f"], ["z"]]);
  });

  it("a family partly placed joins its room when there is space, and one split by hand is left alone", () => {
    const stays = [S([R("q1", "Quad", ["a"]), R("t1", "Twin", ["e"]), R("t2", "Twin", ["g"]), R("t3", "Twin", ["h"])])];
    const out = placeFamilies(stays, "s1", [rahman, pair, big]);
    expect(out.stays[0].rooms.map((r) => r.members)).toEqual([["a", "b", "c", "d"], ["e", "f"], ["g"], ["h"]]);
    expect(out.placed.map((f) => f.id)).toEqual(["Rahman", "Pair"]);
  });

  it("shows families that are not all in one room", () => {
    const stay = S([R("q1", "Quad", ["a", "b"]), R("t1", "Twin", ["c", "e"]), R("t2", "Twin", ["f"]), R("x", "Quint", ["g", "h", "i", "j", "k"])]);
    const split = splitFamilies(stay, [rahman, pair, big, F("Solo", ["z"])]);
    expect(split.map((s) => [s.family.id, s.rooms.map((r) => r.id), s.unplaced])).toEqual([
      ["Rahman", ["q1", "t1"], 1],
      ["Pair", ["t1", "t2"], 0],
    ]);
    expect(splitFamilies(S([]), [rahman])).toEqual([]);
  });

  it("lists the people with no room family by family, so one tap picks a family", () => {
    const unplaced = [M("z"), M("a"), M("e"), M("b"), M("f"), M("g")];
    const blocks = unplacedBlocks(unplaced, [rahman, pair, big]);
    expect(blocks.map((b) => [b.family?.id ?? null, b.people.map((m) => m.id)])).toEqual([
      ["Rahman", ["a", "b"]],
      ["Pair", ["e", "f"]],
      [null, ["z", "g"]],
    ]);
    expect(unplacedBlocks(unplaced, [])).toEqual([{ family: null, people: unplaced }]);
  });

  it("84 travellers, families of four and pairs: one tap rooms every family", () => {
    const trip = sampleTrip({ travellers: 84, noPlan: true });
    const families = trip.groups!.filter((g) => g.kind === "family");
    const empty: Stay = { id: "s", hotel: "H", when: "", rooms: [...Array.from({ length: 14 }, (_, i) => R(`q${i}`, "Quad")), ...Array.from({ length: 14 }, (_, i) => R(`t${i}`, "Twin"))] };
    const out = placeFamilies([empty], "s", families);
    expect(out.left).toEqual([]);
    expect(stayState(trip, out.stays[0]).placed).toBe(84);
    expect(overfull(out.stays[0])).toEqual([]);
    expect(splitFamilies(out.stays[0], families)).toEqual([]);
  });
});
