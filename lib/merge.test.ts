import { describe, expect, it } from "vitest";
import { applyChange, joinChanges, mergeDays, mergeField, mergeRows, same } from "./merge";
import type { Day, Stop, Trip } from "./types";

const S = (id: string, time: string, extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });
const D = (title: string, ...stops: Stop[]): Day => ({ title, stops });
const places = (days: Day[]) => days.map((d) => d.stops.map((s) => s.id));

describe("mergeDays", () => {
  const before = [D("One", S("fort", "09:00")), D("Two", S("beach", "10:00"))];

  it("keeps three new stops when an offline tick arrives late", () => {
    const mine = [D("One", S("fort", "09:00", { done: true })), before[1]];
    const theirs = [D("One", S("fort", "09:00"), S("lunch", "12:00"), S("museum", "14:00"), S("dinner", "20:00")), before[1]];
    const out = mergeDays(before, mine, theirs);
    expect(places(out)).toEqual([["fort", "lunch", "museum", "dinner"], ["beach"]]);
    expect(out[0].stops[0].done).toBe(true);
  });

  it("merges two people's changes to different parts of one stop", () => {
    const mine = [D("One", S("fort", "09:00", { note: "tickets with Ravi" })), before[1]];
    const theirs = [D("One", S("fort", "08:30")), before[1]];
    expect(mergeDays(before, mine, theirs)[0].stops[0]).toMatchObject({ time: "08:30", note: "tickets with Ravi" });
  });

  it("puts a new stop in time order among stops added by others", () => {
    const mine = [D("One", S("fort", "09:00"), S("tea", "16:00")), before[1]];
    const theirs = [D("One", S("fort", "09:00"), S("dinner", "20:00")), before[1]];
    expect(places(mergeDays(before, mine, theirs))[0]).toEqual(["fort", "tea", "dinner"]);
  });

  it("moves a stop to another day with the edit someone made to it", () => {
    const mine = [D("One"), D("Two", S("fort", "09:00"), S("beach", "10:00"))];
    const theirs = [D("One", S("fort", "09:00", { note: "closed Fridays" })), before[1]];
    const out = mergeDays(before, mine, theirs);
    expect(places(out)).toEqual([[], ["fort", "beach"]]);
    expect(out[1].stops[0].note).toBe("closed Fridays");
  });

  it("a stop I deleted goes, a stop they deleted stays gone", () => {
    const mine = [D("One"), before[1]];
    const theirs = [before[0], D("Two")];
    expect(places(mergeDays(before, mine, theirs))).toEqual([[], []]);
    const edited = [before[0], D("Two", S("beach", "11:00"))];
    expect(places(mergeDays(before, edited, theirs))).toEqual([["fort"], []]);
  });

  it("a stop they deleted comes back with what I wrote on it meanwhile (STP-17)", () => {
    const theirs = [before[0], D("Two")];
    const wrote = [before[0], D("Two", S("beach", "10:00", { note: "Park behind the church, the gate code is 4471" }))];
    const out = mergeDays(before, wrote, theirs);
    expect(places(out)).toEqual([["fort"], ["beach"]]);
    expect(out[1].stops[0].note).toContain("4471");
    // Again on the result it changes nothing; a tick or a pin that was looked up does not bring one back
    expect(places(mergeDays(before, wrote, out))).toEqual([["fort"], ["beach"]]);
    const ticked = [before[0], D("Two", S("beach", "10:00", { done: true, coords: { lat: 1, lng: 2 } }))];
    expect(places(mergeDays(before, ticked, theirs))).toEqual([["fort"], []]);
  });

  it("does not cut a day that someone put a stop on while I shortened the trip", () => {
    const start = [...before, D("Three")];
    const mine = before;
    const theirs = [...before, D("Three", S("temple", "07:00"))];
    expect(places(mergeDays(start, mine, theirs))).toEqual([["fort"], ["beach"], ["temple"]]);
    expect(mergeDays(start, mine, start)).toHaveLength(2);
  });

  it("keeps a renamed day and a longer trip together", () => {
    const mine = [{ ...before[0], title: "Old town" }, before[1]];
    const theirs = [...before, D("Three")];
    const out = mergeDays(before, mine, theirs);
    expect(out.map((d) => d.title)).toEqual(["Old town", "Two", "Three"]);
  });

  it("gives the same plan when a change is applied twice", () => {
    const mine = [D("One", S("fort", "09:00", { done: true }), S("tea", "16:00")), D("Two")];
    const theirs = [D("One", S("fort", "09:00"), S("lunch", "12:00")), before[1]];
    const once = mergeDays(before, mine, theirs);
    expect(mergeDays(before, mine, once)).toEqual(once);
  });

  it("treats a pin as one value", () => {
    const b = [D("One", S("fort", "09:00", { coords: { lat: 1, lng: 1 } }))];
    const mine = [D("One", S("fort", "09:00", { coords: { lat: 2, lng: 1 } }))];
    const theirs = [D("One", S("fort", "09:00", { coords: { lat: 1, lng: 9 } }))];
    expect(mergeDays(b, mine, theirs)[0].stops[0].coords).toEqual({ lat: 2, lng: 1 });
  });

  it("clears a field I emptied", () => {
    const b = [D("One", S("fort", "09:00", { placeEn: "Fort" }))];
    const mine = [D("One", S("fort", "09:00", { placeEn: undefined }))];
    const theirs = [D("One", S("fort", "09:30", { placeEn: "Fort" }))];
    expect(mergeDays(b, mine, theirs)[0].stops[0]).toEqual(S("fort", "09:30"));
  });
});

describe("other shared lists", () => {
  it("meeting points: two organisers' edits to one, and one added on each phone, all stay", () => {
    const p = (id: string, more: object = {}) => ({ id, day: 1, name: id, coords: { lat: 1, lng: 2 }, by: "u", at: 1, ...more });
    const before = [p("gate"), p("hotel")];
    // I move the pin and add one; meanwhile a tour leader sets the time, removes the hotel and adds another
    const mine = [p("gate", { coords: { lat: 5, lng: 6 } }), p("hotel"), p("mine")];
    const theirs = [p("gate", { leavesAt: "17:30" }), p("theirs")];
    const out = mergeField("meetingPoints", before, mine, theirs)!;
    expect(out.map((x) => x.id)).toEqual(["gate", "mine", "theirs"]);
    expect(out[0]).toMatchObject({ coords: { lat: 5, lng: 6 }, leavesAt: "17:30" });
    // A trip that has none yet
    expect(mergeField("meetingPoints", undefined, [p("mine")], [p("theirs")])!.map((x) => x.id)).toEqual(["mine", "theirs"]);
  });

  it("two members added at once both stay", () => {
    const b = [{ id: "a", name: "Asha" }];
    expect(mergeRows(b, [...b, { id: "r", name: "Ravi" }], [...b, { id: "p", name: "Priya" }]).map((m) => m.id)).toEqual(["a", "r", "p"]);
  });
  it("someone who joins under a name just as it is taken off the list stays on the trip", () => {
    const m = (id: string, name: string, userId: string | null = null) => ({ id, name, color: "indigo", userId, role: "member" }) as Trip["members"][number];
    const before = [m("a", "Asha", "u1"), m("r", "Ravi"), m("k", "Kiran")];
    // The organiser, with no signal, takes both names off; Ravi joins meanwhile, Kiran doesn't
    const theirs = [m("a", "Asha", "u1"), m("r", "Ravi", "u2"), m("k", "Kiran")];
    expect(mergeField("members", before, [before[0]], theirs)!.map((x) => [x.id, x.userId])).toEqual([["a", "u1"], ["r", "u2"]]);
    // Someone who had joined already and is taken off goes
    expect(mergeField("members", theirs, [theirs[0], theirs[2]], theirs)!.map((x) => x.id)).toEqual(["a", "k"]);
  });
  it("two people let look only at once both stay", () => {
    expect(mergeField("lookers", ["x"], ["x", "a"], ["x", "b"])).toEqual(["x", "b", "a"]);
  });
  it("payments recorded for different travellers by two leaders both stay", () => {
    const pay = (paid: Record<string, number>) => ({ price: 100, currency: "INR", paid }) as Trip["pay"];
    expect(mergeField("pay", pay({ a: 10 }), pay({ a: 10, b: 50 }), pay({ a: 60 }))).toEqual(pay({ a: 60, b: 50 }));
  });
  it("two leaders ticking one head count", () => {
    const roll = (...here: string[]) => ({ label: "Bus", here, at: 1, by: "x" });
    expect(mergeField("rollCall", roll("a"), roll("a", "b"), roll("a", "c"))?.here).toEqual(["a", "c", "b"]);
    expect(mergeField("rollCall", roll("a"), { ...roll(), label: "Dinner" }, roll("a", "c"))?.label).toBe("Dinner");
  });
  it("a plain field: the last change wins", () => {
    expect(mergeField("name", "Goa", "Goa 2027", "Goa trip")).toBe("Goa 2027");
    expect(mergeField("name", "Goa", "Goa", "Goa trip")).toBe("Goa trip");
  });
});

it("same ignores keys set to undefined", () => {
  expect(same({ a: 1, b: undefined }, { a: 1 })).toBe(true);
  expect(same([{ a: 1 }], [{ a: 2 }])).toBe(false);
});

it("joins two waiting changes into one", () => {
  const theirs = { name: "Goa", days: [D("One", S("x", "08:00"))] } as Trip;
  const one = { before: { days: [D("One")] }, after: { days: [D("One", S("a", "09:00"))] } };
  const two = { before: { days: [D("One", S("a", "09:00"))], name: "Goa" }, after: { days: [D("One", S("a", "10:00"))], name: "Goa 2" } };
  const out = applyChange(joinChanges(one, two)!, theirs);
  expect(out.name).toBe("Goa 2");
  expect(out.days![0].stops.map((s) => [s.id, s.time])).toEqual([["x", "08:00"], ["a", "10:00"]]);
});

it("does not join changes when someone else's edit arrived in between", () => {
  const one = { before: { days: [D("One")] }, after: { days: [D("One", S("a", "09:00"))] } };
  const two = { before: { days: [D("One", S("a", "09:00"), S("x", "10:00"))] }, after: { days: [D("One", S("a", "09:00"))] } };
  expect(joinChanges(one, two)).toBeNull();
});

describe("two people moving the same traveller to different rooms", () => {
  const stay = (r1: string[], r2: string[], r3: string[]) => [
    { id: "s", hotel: "Makkah", when: "", rooms: [{ id: "r1", no: "201", kind: "Twin", members: r1 }, { id: "r2", no: "202", kind: "Twin", members: r2 }, { id: "r3", no: "203", kind: "Twin", members: r3 }] },
  ];
  const where = (stays: unknown, who: string) => (stays as ReturnType<typeof stay>)[0].rooms.filter((r) => r.members.includes(who)).map((r) => r.no);

  it("the traveller ends up in one room, the one chosen by whoever saves now", () => {
    const before = stay(["p", "q"], [], []);
    // I move p to 202; meanwhile (or while I was offline) someone moved p to 203
    const out = mergeField("stays", before, stay(["q"], ["p"], []), stay(["q"], [], ["p"]));
    expect(where(out, "p")).toEqual(["202"]);
    expect(where(out, "q")).toEqual(["201"]);
  });

  it("other people's moves made meanwhile are kept", () => {
    const before = stay(["p", "q"], ["x"], []);
    const out = mergeField("stays", before, stay(["q"], ["x", "p"], []), stay(["p"], ["x"], ["q"]));
    // I moved p to 202, they moved q to 203: both stand, and nobody is listed twice
    expect(where(out, "p")).toEqual(["202"]);
    expect(where(out, "q")).toEqual(["203"]);
    expect(where(out, "x")).toEqual(["202"]);
  });
});

describe("two people working on the rooming list", () => {
  it("both keep whom they placed in the same room", () => {
    const stay = (members: string[], no = "201") => [{ id: "s", hotel: "Makkah", when: "", rooms: [{ id: "r", no, kind: "Quad", members }] }];
    const out = mergeField("stays", stay(["a"]), stay(["a", "b"]), stay(["a", "c"], "305"));
    expect(out).toEqual(stay(["a", "c", "b"], "305"));
    expect(mergeField("stays", stay(["a", "b"]), stay(["b"]), stay(["a", "b", "c"]))).toEqual(stay(["b", "c"]));
  });
});

describe("two people giving one day a new order at once", () => {
  const day = (a: string, b: string, c: string) => [D("One", S("fort", a), S("tea", b), S("lake", c))];
  const times = (d: Day[]) => Object.fromEntries(d[0].stops.map((s) => [s.id, s.time]));
  const before = day("09:00", "11:00", "13:00");

  it("leaves one of the two orders whole, never two stops at one time", () => {
    // I swap the last two; the first two were swapped meanwhile
    const mine = day("09:00", "13:00", "11:00");
    const out = mergeDays(before, mine, day("11:00", "09:00", "13:00"));
    expect(times(out)).toEqual({ fort: "09:00", tea: "13:00", lake: "11:00" });
    expect(out[0].stops.map((s) => s.id)).toEqual(["fort", "lake", "tea"]);
    // The same change again changes nothing
    expect(mergeDays(before, mine, out)).toEqual(out);
  });

  it("keeps a time someone else gave one stop", () => {
    expect(times(mergeDays(before, day("11:00", "09:00", "13:00"), day("09:00", "11:00", "15:00")))).toEqual({ fort: "11:00", tea: "09:00", lake: "15:00" });
  });
});
