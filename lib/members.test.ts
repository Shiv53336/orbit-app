import { describe, expect, it } from "vitest";
import { payState, roomsOf } from "./agency";
import { staysOf } from "./groups/rooming";
import { canEditPlan, sharesBookings } from "./agency";
import { addMember, handOver, linkHints, linkMember, putBack, slotFor, withoutMember, withoutMemberAccess } from "./members";
import { applyChange } from "./merge";
import type { Member, Trip } from "./types";

const m = (id: string, name: string, userId: string | null = null): Member => ({ id, name, color: "indigo", userId, role: userId === "agent" ? "owner" : "member" });
const LIST = [m("m0", "Al-Hidayah Travel", "agent"), m("m1", "Nik Muhammad Faiz Hakimi bin Nik Abdul Rahman"), m("m2", "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli"), m("m3", "Hajjah Siti Nurhaliza binti Haji Tarudin"), m("m4", "Asha Kulkarni")];
const trip = (over: Partial<Trip> = {}): Trip => ({ id: "t", name: "Umrah", ownerId: "agent", memberUserIds: ["agent"], members: LIST, ...over }) as Trip;

describe("joining with a name that is on the list", () => {
  it("takes the place on the list instead of becoming an extra member", () => {
    // The hands-on case: she joined as "Wan Nur Aisyah" and became member 86 beside 84 names
    const next = addMember(trip(), { id: "u2", name: "Wan Nur Aisyah", upiId: null }, null);
    expect(next.members).toHaveLength(LIST.length);
    expect(next.members[2]).toMatchObject({ id: "m2", userId: "u2", name: "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli" });
  });

  it("matches whatever the capitals, spacing or title", () => {
    expect(slotFor(LIST, "mrs asha  KULKARNI")?.id).toBe("m4");
    expect(slotFor(LIST, "Siti Nurhaliza Binti Haji Tarudin")?.id).toBe("m3");
    expect(slotFor(LIST, "Asha R. Kulkarni")?.id).toBe("m4");
  });

  it("does not guess between two names, or from one word, or take a parent for a child", () => {
    const two = [m("m5", "Asha R. Kulkarni"), m("m6", "Asha M. Kulkarni")];
    expect(slotFor(two, "Asha Kulkarni")).toBeUndefined();
    expect(slotFor(LIST, "Asha")).toBeUndefined();
    expect(slotFor(LIST, "Nik Abdul Rahman")).toBeUndefined();
    expect(addMember(trip(), { id: "u9", name: "Asha", upiId: null }, null).members).toHaveLength(LIST.length + 1);
    // A place someone already took is not given away
    const taken = LIST.map((x) => (x.id === "m4" ? { ...x, userId: "u4" } : x));
    expect(slotFor(taken, "Asha Kulkarni")).toBeUndefined();
  });

  it("keeps a new member's long name whole", () => {
    const long = "Tengku Abdul Rahman Putra Al-Haj ibni Almarhum Sultan Abdul Hamid Halim Shah the Second";
    expect(long.length).toBeGreaterThan(80);
    expect(addMember(trip(), { id: "u7", name: long, upiId: null }, null).members.at(-1)?.name).toBe(long);
  });
});

describe("linking someone who joined beside the list", () => {
  const joined = [...LIST, m("x1", "Aisyah", "u2"), m("x2", "sunny_travels", "u3")];

  it("suggests the name they most likely are", () => {
    expect(linkHints(joined, ["agent"]).map((h) => [h.joined.id, h.listed.id])).toEqual([["x1", "m2"]]);
    // Two names fit equally: no suggestion, the organiser picks
    expect(linkHints([...joined, m("m6", "Aisyah binti Omar")], ["agent"])).toEqual([]);
    // The agency itself and its tour leaders are never suggested
    expect(linkHints([m("m0", "Asha", "agent"), m("m1", "Asha Rao")], ["agent"])).toEqual([]);
  });

  it("makes one person of the two, keeping the list's name, money, room and tick", () => {
    const before = trip({
      members: joined,
      memberUserIds: ["agent", "u2", "u3"],
      people: { m2: { phone: "+60134567890", food: "", emergency: "Wan Mohd, +60 12-222 3333", idReceived: true }, x1: { phone: "", food: "No nuts", emergency: "", idReceived: false } },
      pay: { price: 890_000, currency: "MYR", paid: { m2: 445_000, m1: 890_000 } },
      stays: [{ id: "s", hotel: "Makkah", when: "", rooms: [{ id: "r1", no: "1201", kind: "Quad", members: ["m2", "m3"] }, { id: "r2", no: "1202", kind: "", members: ["x1"] }] }],
      rollCall: { label: "Lobby", here: ["m2", "m3"], at: 1, by: "agent" },
    });
    const patch = linkMember(before, "m2", "x1");
    expect(patch.members?.map((x) => x.id)).toEqual(["m0", "m1", "x1", "m3", "m4", "x2"]);
    expect(patch.members?.[2]).toMatchObject({ id: "x1", userId: "u2", name: "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli" });
    expect(patch.people?.x1).toEqual({ phone: "+60134567890", food: "No nuts", emergency: "Wan Mohd, +60 12-222 3333", idReceived: true });
    expect(patch.people?.m2).toEqual({ phone: "", food: "", emergency: "", idReceived: false });
    expect(patch.pay?.paid).toEqual({ m1: 890_000, m2: 0, x1: 445_000 });
    expect(patch.stays?.[0].rooms.map((r) => r.members)).toEqual([["x1", "m3"], []]);
    expect(patch.rollCall?.here).toEqual(["x1", "m3"]);
  });

  it("changes nothing when either side is not what it should be", () => {
    expect(linkMember(trip({ members: joined }), "m2", "m3")).toEqual({});
    expect(linkMember(trip({ members: joined }), "x1", "x2")).toEqual({});
    expect(linkMember(trip({ members: joined }), "m4", "x2")).toEqual({ members: [LIST[0], LIST[1], LIST[2], LIST[3], { ...joined[6], name: "Asha Kulkarni", was: ["m4"] }, joined[5]] });
  });
});

describe("taking a traveller off the list", () => {
  const full = trip({
    agency: { ownerId: "agent", name: "Al-Hidayah" },
    memberUserIds: ["agent", "u4"],
    members: LIST.map((x) => (x.id === "m4" ? { ...x, userId: "u4" } : x)),
    people: { m4: { phone: "+9198", food: "Veg", emergency: "", idReceived: true }, m1: { phone: "+601", food: "", emergency: "", idReceived: false } },
    pay: { price: 1000, currency: "MYR", paid: { m4: 400, m1: 1000 } },
    stays: [
      { id: "s1", hotel: "Makkah", when: "", rooms: [{ id: "r1", no: "1", kind: "Twin", members: ["m4", "m1"] }] },
      { id: "s2", hotel: "Madinah", when: "", rooms: [{ id: "r2", no: "2", kind: "Twin", members: ["m2"] }] },
    ],
    groups: [
      { id: "g1", name: "Bus A", kind: "bus", members: ["m1", "m4"] },
      { id: "g2", name: "Bus B", kind: "bus", members: ["m2", "m3"] },
    ],
  });

  it("frees their bed at every hotel and their seat on the bus, and touches nobody else", () => {
    const patch = withoutMember(full, "m4");
    const after = { ...full, ...patch };
    expect(after.members.map((x) => x.id)).toEqual(["m0", "m1", "m2", "m3"]);
    expect(after.stays?.[0].rooms[0].members).toEqual(["m1"]);
    expect(after.stays?.[1]).toBe(full.stays?.[1]);
    expect(after.groups?.map((g) => g.members)).toEqual([["m1"], ["m2", "m3"]]);
    expect(after.people?.m4).toEqual({ phone: "", food: "", emergency: "", idReceived: false });
    expect(after.people?.m1).toEqual(full.people?.m1);
    expect(payState(after, "2027-01-01")).toMatchObject({ received: 1000, due: 2000 });
  });

  it("changes only the list on a trip with no rooms or groups", () => {
    expect(Object.keys(withoutMember(trip(), "m4"))).toEqual(["members"]);
  });

  it("Undo puts them back in their room and bus without undoing what someone else did meanwhile", () => {
    const patch = withoutMember(full, "m4");
    const after = { ...full, ...patch };
    const server: Trip = { ...after, members: [...after.members, m("m9", "Added Meanwhile")], stays: after.stays!.map((s) => (s.id === "s2" ? { ...s, hotel: "Madinah Hilton" } : s)) };
    const undo = putBack(full, patch);
    const back = { ...server, ...applyChange({ before: Object.fromEntries(Object.keys(undo).map((k) => [k, after[k as keyof Trip]])), after: undo }, server) };
    expect(back.members.map((x) => x.id)).toEqual(["m0", "m1", "m2", "m3", "m4", "m9"]);
    expect(roomsOf(back, "m4").map((r) => r.room.id)).toEqual(["r1"]);
    expect(back.groups?.[0].members).toEqual(["m1", "m4"]);
    expect(back.stays?.[1].hotel).toBe("Madinah Hilton");
  });

  it("does not let someone an older app removed go on holding a bed", () => {
    const old = { ...full, members: full.members.filter((x) => x.id !== "m4") };
    expect(staysOf(old)[0].rooms[0].members).toEqual(["m1"]);
    expect(staysOf(old)[1]).toBe(full.stays?.[1]);
  });

  it("takes a tour leader's standing with their access, so the open link does not give it back", () => {
    const led = trip({ memberUserIds: ["agent", "u4", "u5"], members: full.members, agency: { ownerId: "agent", name: "Al-Hidayah", leaders: ["u4", "u5"] } });
    expect(withoutMemberAccess(led, "u4").agency?.leaders).toEqual(["u5"]);
    expect("agency" in withoutMemberAccess(trip({ members: full.members, memberUserIds: ["agent", "u4"] }), "u4")).toBe(false);
  });
});

describe("a friends' trip and who may do what on it", () => {
  const list: Member[] = [{ ...m("m1", "Asha", "u1"), role: "owner" }, m("m2", "Vikram", "u2"), m("m3", "Meera", "u3"), m("m4", "Ravi")];
  const friends = (over: Partial<Trip> = {}) => ({ id: "t", name: "Goa", ownerId: "u1", memberUserIds: ["u1", "u2", "u3"], members: list, ...over }) as Trip;

  it("goes to someone else on it, and the one who ran it stays", () => {
    const patch = handOver(friends({ lookers: ["u2", "u3"] }), "u2")!;
    expect(patch.ownerId).toBe("u2");
    expect(patch.members!.map((x) => [x.name, x.role, x.userId])).toEqual([["Asha", "member", "u1"], ["Vikram", "owner", "u2"], ["Meera", "member", "u3"], ["Ravi", "member", null]]);
    // Whoever runs it can always change it
    expect(patch.lookers).toEqual(["u3"]);
    // The old organiser can leave now
    expect(withoutMemberAccess({ ...friends(), ...patch }, "u1").memberUserIds).toEqual(["u2", "u3"]);
  });

  it("stays with an agency, and with an organiser who names no one that joined", () => {
    expect(handOver(friends({ agency: { ownerId: "u1", name: "Tours" } }), "u2")).toBeNull();
    expect(handOver(friends(), "u1")).toBeNull();
    expect(handOver(friends(), "u9")).toBeNull();
  });

  it("keeps the Pro of the one who made it", () => {
    expect(handOver(friends({ plan: "pro", proUntil: 5 }), "u2")).toMatchObject({ proBy: "u1" });
    expect(handOver(friends({ plan: "pro", proBy: "u3" }), "u2")).not.toHaveProperty("proBy");
    expect(handOver(friends({ plan: "free" }), "u2")).not.toHaveProperty("proBy");
  });

  it("lets some only look at the plan; to-do and bookings stay everyone's", () => {
    const t = friends({ lookers: ["u1", "u2"] });
    expect(["u1", "u2", "u3"].map((u) => canEditPlan(t, u))).toEqual([true, false, true]);
    expect(sharesBookings(t, "u2")).toBe(true);
    // On an agency trip the agency's own rule holds
    expect(canEditPlan({ ...t, agency: { ownerId: "u1", name: "Tours" } }, "u3")).toBe(false);
  });
});
