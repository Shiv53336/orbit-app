import { describe, expect, it } from "vitest";
import { peopleChange } from "./agencyPrivate";
import { putBack, withoutMember } from "./members";
import { applyChange } from "./merge";
import { stepOf, takenBack } from "./takeBack";
import type { Member, Stay, Trip } from "./types";

const M = (id: string): Member => ({ id, name: id, color: "indigo", userId: null, role: "member" });
const S = (...rooms: string[][]): Stay[] => [{ id: "s", hotel: "H", when: "", rooms: rooms.map((members, i) => ({ id: `r${i}`, no: String(i), kind: "Triple", members })) }];
const rec = (x = {}) => ({ phone: "", food: "", emergency: "", idReceived: false, ...x });
const T = (x: Partial<Trip>): Trip => ({ id: "t", members: ["a", "b", "c"].map(M), stays: S([], []), people: {}, ...x }) as unknown as Trip;
const rooms = (t: Partial<Trip>) => t.stays![0].rooms.map((r) => r.members);
/** What the cloud does with a save: only the difference from the trip the person saw, merged into the server's copy */
const cloud = (server: Trip, base: Trip, patch: Partial<Trip>): Trip => {
  const { people, ...rest } = patch;
  return { ...server, ...applyChange({ before: Object.fromEntries(Object.keys(rest).map((k) => [k, base[k as keyof Trip]])), after: rest }, server), people: { ...server.people, ...(people ? peopleChange(base.people, people) : {}) } };
};

describe("taking back a change", () => {
  it("a person placed since keeps their room", () => {
    const t0 = T({});
    const one = { stays: S(["a"], []) };
    const t1 = { ...t0, ...one };
    const t2 = { ...t1, stays: S(["a", "b"], ["c"]) };
    expect(rooms(takenBack(t2, [stepOf(t0, one)]))).toEqual([["b"], ["c"]]);
  });

  it("several taps in a row go back together, and someone else's stay", () => {
    const t0 = T({});
    const t1 = { ...t0, stays: S(["a"], []) };
    const t2 = { ...t1, stays: S(["a", "b"], []) };
    const now = { ...t2, stays: S(["a", "b", "c"], []) };
    expect(rooms(takenBack(now, [stepOf(t0, { stays: t1.stays }), stepOf(t1, { stays: t2.stays })]))).toEqual([["c"], []]);
  });

  it("a removed room comes back with its people, a removed hotel too", () => {
    const t0 = T({ stays: S(["a"], ["b"]) });
    const less = { stays: [{ ...t0.stays![0], rooms: t0.stays![0].rooms.slice(1) }] };
    const back = takenBack({ ...t0, ...less }, [stepOf(t0, less)]);
    expect(back.stays![0].rooms.map((r) => [r.id, r.members])).toEqual([
      ["r0", ["a"]],
      ["r1", ["b"]],
    ]);
  });

  it("one ID ticked off by mistake: the others ticked since, and a number typed since, stay", () => {
    const t0 = T({ people: { a: rec({ phone: "1" }) } });
    const tick = { people: { ...t0.people, a: rec({ phone: "1", idReceived: true }) } };
    const now = T({ people: { a: rec({ phone: "22", idReceived: true }), b: rec({ idReceived: true }) } });
    expect(takenBack(now, [stepOf(t0, tick)]).people).toEqual({ a: rec({ phone: "22" }), b: rec({ idReceived: true }) });
  });

  it("names added by mistake go again, with their numbers, and one added since stays", () => {
    const t0 = T({});
    const add = { members: [...t0.members, M("x")], people: { x: rec({ phone: "9" }) } };
    const now = { ...t0, ...add, members: [...add.members, M("later")] };
    const back = takenBack(now, [stepOf(t0, add)]);
    expect(back.members!.map((m) => m.id)).toEqual(["a", "b", "c", "later"]);
    expect(back.people!.x).toEqual(rec());
  });

  it("someone taken off the list comes back to their room and with their details", () => {
    const t0 = T({ stays: S(["a", "b"], []), people: { b: rec({ phone: "7", idReceived: true }) } });
    const patch = withoutMember(t0, "b");
    const now = { ...t0, ...patch } as Trip;
    const back = { ...now, ...takenBack(now, [stepOf(t0, patch)]) };
    expect(back.members.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(rooms(back)).toEqual([["a", "b"], []]);
    expect(back.people!.b).toEqual(t0.people!.b);
    // The same as before when nothing else happened
    expect(back.stays).toEqual({ ...now, ...putBack(t0, patch) }.stays);
  });

  it("saved in the cloud it really undoes, also when the server has moved on", () => {
    const t0 = T({ people: { a: rec() } });
    const patch = { stays: S(["a"], []), people: { a: rec({ idReceived: true }) } };
    const mine = { ...t0, ...patch } as Trip;
    const server = { ...mine, stays: S(["a", "b"], ["c"]), people: { ...mine.people, b: rec({ idReceived: true }) } };
    const end = cloud(server, mine, takenBack(mine, [stepOf(t0, patch)]));
    expect(rooms(end)).toEqual([["b"], ["c"]]);
    expect(end.people).toEqual({ a: rec(), b: rec({ idReceived: true }) });
  });

  it("the trip's first hotel really goes (AGR-5)", () => {
    const t0 = T({ stays: undefined });
    const add = { stays: S(["a"]) };
    const now = { ...t0, ...add } as Trip;
    const back = takenBack(now, [stepOf(t0, add)]);
    expect(back).toEqual({ stays: [] });
    // Also after it waited on the phone as text
    expect(cloud(now, now, JSON.parse(JSON.stringify(back))).stays).toEqual([]);
  });
});
