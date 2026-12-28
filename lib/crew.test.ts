import { describe, expect, it } from "vitest";
import { canManage, guests, joinedCount, payState, tripsToRefresh } from "./agency";
import { andList, clashWith, confirmLeader, crewOf, crewState, dropLeader, guestsJoined, leadOn, leaderProblem, leadsOf, makeLeader, overlap, pickLeader, tripsToLead, withLeader, type CrewLeader } from "./crew";
import type { Member, Trip } from "./types";

const day = { title: "", stops: [] };
const m = (id: string, name: string, userId: string | null = null, role: "owner" | "member" = "member"): Member => ({ id, name, color: "sky", userId, role });
const trip = (over: Partial<Trip> = {}): Trip =>
  ({
    id: "t1",
    name: "Kashi yatra",
    startDate: "2027-01-08",
    days: [day, day, day, day, day, day],
    ownerId: "owner",
    memberUserIds: ["owner", "asha"],
    members: [m("m0", "Shiv Rao", "owner", "owner"), m("m1", "Asha Kale", "asha"), m("m2", "Vikram Nair")],
    agency: { ownerId: "owner", name: "Shree Yatra", leaders: [] },
    pay: { price: 1000, currency: "INR", due: "2027-01-01", paid: {} },
    ...over,
  }) as Trip;
const rohini: CrewLeader = { id: "c1", name: "Rohini Sathe", phone: "+91 90000 30227", at: 1 };
const known: CrewLeader = { ...rohini, uid: "uRohini" };
const after = (t: Trip, patch: Partial<Trip>): Trip => ({ ...t, ...patch });
/** Rohini picked, and then in the app under `name` */
const joined = (name: string, uid = "uRohini") => {
  const t = after(trip(), pickLeader(trip(), rohini));
  return { ...t, members: [...t.members, m("mx", name, uid)], memberUserIds: [...t.memberUserIds, uid] };
};

describe("picking a leader", () => {
  it("puts them on the trip's list with their number, and gives no rights", () => {
    const t = after(trip(), pickLeader(trip(), rohini));
    const row = t.members[t.members.length - 1];
    expect(row).toMatchObject({ name: "Rohini Sathe", userId: null, role: "member" });
    expect(t.people?.[row.id].phone).toBe("+91 90000 30227");
    expect(t.agency?.toLead).toEqual([{ id: "c1", member: row.id, added: true }]);
    expect(t.agency?.leaders).toEqual([]);
    expect(leadsOf(t)).toMatchObject([{ state: "waiting", name: "Rohini Sathe", crew: "c1" }]);
  });
  it("does not add a traveller to the count or to the money still due", () => {
    const before = trip();
    const t = after(before, pickLeader(before, rohini));
    expect(guests(t)).toHaveLength(2);
    expect(guestsJoined(t)).toMatchObject({ joined: 1, total: 2 });
    expect(payState(t, "2026-12-28").due).toBe(payState(before, "2026-12-28").due);
    // What everybody else counts with is as it was: they are on the trip
    expect(joinedCount(t).total).toBe(3);
  });
  it("picked twice is picked once", () => {
    const t = after(trip(), pickLeader(trip(), rohini));
    expect(pickLeader(t, rohini)).toEqual({});
  });
  it("uses their name when it is on the list already", () => {
    const base = trip({ members: [...trip().members, m("m9", "rohini  SATHE")] });
    const p = pickLeader(base, rohini);
    expect(p.members).toBeUndefined();
    expect(p.agency?.toLead).toEqual([{ id: "c1", member: "m9" }]);
  });
  it("a traveller with the same name but another number, or who has paid, is a client and stays one", () => {
    const people = { m9: { phone: "+91 98765 43210", food: "", emergency: "", idReceived: false } };
    const twin = trip({ members: [...trip().members, m("m9", "Rohini Sathe")], people });
    expect(pickLeader(twin, rohini).members).toHaveLength(5);
    const paid = trip({ members: [...trip().members, m("m9", "Rohini Sathe")], pay: { ...trip().pay!, paid: { m9: 500 } } });
    expect(pickLeader(paid, rohini).members).toHaveLength(5);
  });
  it("an account the agency confirmed before, already on this trip, leads at once", () => {
    const t = trip({ members: [...trip().members, m("m9", "R. Sathe", "uRohini")] });
    expect(pickLeader(t, known).agency?.leaders).toEqual(["uRohini"]);
    // The same known account, not on this trip yet: invited like anyone else
    expect(pickLeader(trip(), known).agency?.leaders).toEqual([]);
  });
  it("the agency's owner can lead a trip themselves", () => {
    const t = after(trip(), pickLeader(trip(), { id: "u-owner", name: "Shiv Rao", phone: "", uid: "owner", at: 0 }));
    expect(leadsOf(t)).toMatchObject([{ state: "leads", name: "Shiv Rao" }]);
    expect(guests(t)).toHaveLength(2);
  });
});

describe("making them a leader", () => {
  it("a matching name is a question to the owner, never a right", () => {
    const t = joined("Rohini Sathe");
    expect(canManage(t, "uRohini")).toBe(false);
    expect(leadsOf(t)).toMatchObject([{ state: "joined", account: { id: "mx" } }]);
  });
  it("the owner's yes makes one person of the two rows, and a leader", () => {
    const t = joined("Rohini");
    const done = after(t, confirmLeader(t, "c1", { id: "mx", userId: "uRohini" }));
    expect(canManage(done, "uRohini")).toBe(true);
    expect(done.agency?.toLead).toBeUndefined();
    expect(done.members.filter((x) => x.name.startsWith("Rohini"))).toEqual([expect.objectContaining({ id: "mx", name: "Rohini Sathe", userId: "uRohini" })]);
    expect(done.people?.mx.phone).toBe("+91 90000 30227");
    expect(guests(done)).toHaveLength(2);
  });
  it("asks about nobody when two accounts fit, and the owner can still point at one", () => {
    const t = joined("Rohini");
    const two = { ...t, members: [...t.members, m("my", "Rohini", "uOther")] };
    expect(leadsOf(two)[0].state).toBe("waiting");
    expect(confirmLeader(two, "c1", { id: "my", userId: "uOther" }).agency?.leaders).toEqual(["uOther"]);
  });
  it("does not ask about a traveller the agency has linked to its own list", () => {
    const t = joined("Rohini");
    const linked = { ...t, members: t.members.map((x) => (x.id === "mx" ? { ...x, was: ["m7"] } : x)) };
    expect(leadsOf(linked)[0].state).toBe("waiting");
  });
  it("knows a confirmed account by its id, whatever it is called now", () => {
    expect(leadsOf(joined("R. S."), [known])).toMatchObject([{ state: "joined", account: { id: "mx" } }]);
    expect(leadsOf(joined("R. S."))[0].state).toBe("waiting");
  });
  it("shows who asks to be let in", () => {
    const t = { ...after(trip(), pickLeader(trip(), rohini)), joinRequests: [{ userId: "uRohini", name: "Rohini Sathe", email: null, requestedAt: 1 }] };
    expect(leadsOf(t)).toMatchObject([{ state: "asked", request: { userId: "uRohini" } }]);
  });
  it("refuses an account that is not on the trip, the owner's own, and someone nobody picked", () => {
    const t = joined("Rohini");
    expect(confirmLeader(t, "c1", { id: "mx", userId: "someone" })).toEqual({});
    expect(confirmLeader(t, "c1", { id: "m0", userId: "owner" })).toEqual({});
    expect(confirmLeader(t, "c9", { id: "mx", userId: "uRohini" })).toEqual({});
  });
  it("the owner can make a traveller who joined a leader", () => {
    expect(makeLeader(trip(), "asha").agency?.leaders).toEqual(["asha"]);
    expect(makeLeader(trip(), "stranger")).toEqual({});
  });
});

describe("no longer leading", () => {
  it("a place kept for them goes with them", () => {
    const t = after(trip(), pickLeader(trip(), rohini));
    const off = after(t, dropLeader(t, leadsOf(t)[0]));
    expect(off.members.map((x) => x.id)).toEqual(["m0", "m1", "m2"]);
    expect(off.agency?.toLead).toBeUndefined();
  });
  it("a name that was on the list before stays on it, as a traveller again", () => {
    const base = trip({ members: [...trip().members, m("m9", "Rohini Sathe")] });
    const t = after(base, pickLeader(base, rohini));
    expect(guests(t)).toHaveLength(2);
    expect(guests(after(t, dropLeader(t, leadsOf(t)[0])))).toHaveLength(3);
  });
  it("someone who joined loses their rights and stays on the trip", () => {
    const t = trip({ agency: { ownerId: "owner", name: "Shree Yatra", leaders: ["asha"] } });
    const off = after(t, dropLeader(t, leadsOf(t)[0]));
    expect(canManage(off, "asha")).toBe(false);
    expect(off.members).toHaveLength(3);
  });
});

describe("the agency's list", () => {
  const now = new Date(2026, 11, 28, 9);
  const led = (id: string, start: string, leaders: string[], members: Member[] = []): Trip =>
    trip({ id, name: id, startDate: start, days: [day, day, day], members: [...trip().members, ...members], agency: { ownerId: "owner", name: "Shree Yatra", leaders } });
  it("takes in whoever leads a trip already, once, and never the owner", () => {
    const a = led("a", "2027-01-08", ["uRohini", "owner"], [m("ma", "Rohini Sathe", "uRohini")]);
    const b = led("b", "2027-02-08", ["uRohini"], [m("mb", "Rohini S", "uRohini")]);
    expect(crewOf(undefined, [a, b], "owner")).toEqual([{ id: "u-uRohini", name: "Rohini Sathe", phone: "", uid: "uRohini", at: 0 }]);
    expect(crewOf([known], [a, b], "owner")).toEqual([known]);
  });
  it("trips still to be led: not the finished ones, not other people's, soonest first", () => {
    const list = [led("later", "2027-02-01", []), led("done", "2026-11-01", []), led("live", "2026-12-27", []), { ...led("friend", "2027-01-01", []), agency: null }];
    expect(tripsToLead(list as Trip[], "owner", now).map((t) => t.id)).toEqual(["live", "later"]);
  });
  it("finds the trips with nobody, and a leader on two trips on the same days", () => {
    const row = m("mr", "Rohini Sathe", "uRohini");
    const a = led("a", "2027-01-08", ["uRohini"], [row]);
    const b = led("b", "2027-01-10", ["uRohini"], [row]);
    const c = led("c", "2027-01-11", []);
    expect(overlap(a, b)).toBe(true);
    expect(overlap(a, c)).toBe(false);
    const s = crewState([a, b, c], [known]);
    expect(s.without.map((t) => t.id)).toEqual(["c"]);
    expect(s.clash).toMatchObject({ leader: { id: "c1" }, a: { id: "a" }, b: { id: "b" } });
    expect(clashWith(known, c, [a, b, c])?.id).toBe("b");
    expect(crewState([a, c], [known]).clash).toBeNull();
  });
  it("counts picked leaders as covering a trip, and says how many are waited for", () => {
    const t = after(trip(), pickLeader(trip(), rohini));
    expect(crewState([t], [rohini])).toMatchObject({ without: [], waiting: 1 });
    expect(leadOn(t, rohini)?.state).toBe("waiting");
  });
  it("checks a new leader's name and number", () => {
    expect(leaderProblem([], { name: " ", phone: "1" })?.field).toBe("name");
    expect(leaderProblem([rohini], { name: "rohini sathe", phone: "9000030227" })?.text).toBe("rohini sathe is already on your list.");
    expect(leaderProblem([], { name: "Arjun", phone: "" })?.field).toBe("phone");
    expect(leaderProblem([], { name: "Arjun", phone: "123" })?.text).toBe("Check the mobile number.");
    expect(leaderProblem([rohini], { name: "Rohini Sathe", phone: "" }, "c1")).toBeNull();
    const added = withLeader([rohini], { name: " Arjun   Nadkarni ", phone: " 90000 30341 " }, 5);
    expect(added.leader).toMatchObject({ name: "Arjun Nadkarni", phone: "90000 30341", at: 5 });
    expect(withLeader([known], { name: "Rohini S", phone: "" }, 9, "c1").crew).toEqual([{ ...known, name: "Rohini S", phone: "" }]);
  });
  it("new agency details on a trip leave who was picked alone", () => {
    const t = after(trip(), pickLeader(trip(), rohini));
    const [fresh] = tripsToRefresh([t], "owner", { name: "New name", city: "", phone: "", createdAt: 0 }, now);
    expect(fresh.agency.toLead).toEqual(t.agency?.toLead);
  });
});

it("writes names as a person would", () => {
  expect([andList([]), andList(["Mahesh"]), andList(["Mahesh", "Rohini"]), andList(["Mahesh", "Rohini", "Arjun"])]).toEqual(["", "Mahesh", "Mahesh and Rohini", "Mahesh, Rohini and Arjun"]);
});
