import { describe, expect, it } from "vitest";
import { agencyTotals, canManage, guests, isGuest, joinedCount, payState, rollCallState, stayState, tripsToRefresh } from "./agency";
import {
  andList,
  clashWith,
  confirmLeader,
  crewOf,
  crewState,
  dropLeader,
  guestsJoined,
  leadOn,
  leaderProblem,
  leadsOf,
  makeLeader,
  mendLeads,
  notLeader,
  overlap,
  pickLeader,
  samePeople,
  tripList,
  tripsToLead,
  withLeader,
  withPicks,
  type CrewLeader,
} from "./crew";
import { NO_DATES } from "./dates";
import type { Member, Trip } from "./types";

describe("words for several trips", () => {
  it("names two, and counts the rest", () => {
    expect(tripList(["Kashi yatra"])).toBe("Kashi yatra");
    expect(tripList(["Kashi yatra", "Coorg"])).toBe("Kashi yatra and Coorg");
    expect(tripList(["Kashi yatra", "Coorg", "Kashmir"])).toBe("Kashi yatra and 2 more trips");
  });
});

describe("trips without dates", () => {
  it("clash with nothing, not even each other", () => {
    const undated = { startDate: NO_DATES, days: [day, day] };
    expect(overlap(undated, undated)).toBe(false);
    expect(overlap(undated, { startDate: "2027-01-08", days: [day] })).toBe(false);
  });
});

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
    // One way to count, on every screen
    expect(joinedCount(t)).toEqual({ joined: 1, total: 2 });
    expect(agencyTotals([t], new Date(2026, 11, 28)).travellers).toBe(2);
  });
  it("picked twice is picked once", () => {
    const t = after(trip(), pickLeader(trip(), rohini));
    expect(pickLeader(t, rohini)).toEqual({});
  });
  it("a client of the same name stays one unless the agency says it is the same person", () => {
    const base = trip({ members: [...trip().members, m("m9", "rohini  SATHE")] });
    expect(samePeople(base, rohini).map((x) => x.id)).toEqual(["m9"]);
    // Not asked, or "Someone else": a row of her own, and nobody drops out of the count or the money due
    const other = after(base, pickLeader(base, rohini));
    expect(other.members).toHaveLength(5);
    expect(guests(other)).toHaveLength(3);
    expect(payState(other, "2026-12-28").due).toBe(payState(base, "2026-12-28").due);
    // "Yes, same person"
    const yes = after(base, pickLeader(base, rohini, "m9"));
    expect(yes.members).toHaveLength(4);
    expect(yes.agency?.toLead).toEqual([{ id: "c1", member: "m9" }]);
    expect(guests(yes)).toHaveLength(2);
  });
  it("a client in the app whose name fits stays one too, and is not asked about again", () => {
    const base = trip({ members: [...trip().members, m("m9", "Rohini", "uR")] });
    expect(samePeople(base, rohini).map((x) => x.id)).toEqual(["m9"]);
    const other = after(base, pickLeader(base, rohini));
    expect(other.agency?.toLead).toMatchObject([{ added: true, not: ["uR"] }]);
    expect(isGuest(other, "m9")).toBe(true);
    expect(leadsOf(other)).toMatchObject([{ state: "waiting", account: null }]);
    // The owner names the account: that is the confirmation, so it leads at once
    const yes = after(base, pickLeader(base, rohini, "m9"));
    expect(canManage(yes, "uR")).toBe(true);
    expect(yes.members).toHaveLength(4);
  });
  it("a traveller with the same name but another number, or who has paid, is a client and stays one", () => {
    const people = { m9: { phone: "+91 98765 43210", food: "", emergency: "", idReceived: false } };
    const twin = trip({ members: [...trip().members, m("m9", "Rohini Sathe")], people });
    expect(samePeople(twin, rohini)).toEqual([]);
    expect(pickLeader(twin, rohini).members).toHaveLength(5);
    const paid = trip({ members: [...trip().members, m("m9", "Rohini Sathe")], pay: { ...trip().pay!, paid: { m9: 500 } } });
    expect(pickLeader(paid, rohini).members).toHaveLength(5);
  });
  it("an account the agency confirmed before, already on this trip, leads at once", () => {
    const t = trip({ members: [...trip().members, m("m9", "R. Sathe", "uRohini")] });
    expect(pickLeader(t, known).agency?.leaders).toEqual(["uRohini"]);
    // The same known account, not on this trip yet: invited like anyone else
    expect(pickLeader(trip(), known).agency).toMatchObject({ leaders: [], toLead: [{ id: "c1", uid: "uRohini" }] });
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

describe("joined and not confirmed yet", () => {
  const stay = { id: "s", hotel: "H", when: "", rooms: [{ id: "r1", no: "1", kind: "Twin", members: ["m1", "mx"] }] };
  it("is not a client anywhere: not in the counts, the money, the roll call or the people without a room", () => {
    const t = joined("Rohini");
    expect(guests(t).map((x) => x.id)).toEqual(["m1", "m2"]);
    expect(isGuest(t, "mx")).toBe(false);
    expect(joinedCount(t)).toEqual({ joined: 1, total: 2 });
    expect(payState(t, "2026-12-28").due).toBe(2000);
    expect(rollCallState(t).total).toBe(2);
    expect(stayState(t, stay)).toMatchObject({ total: 2, placed: 1, heads: 3, unplaced: [{ id: "m2" }] });
    // The row that is kept for her has no room: nobody waits for one, and it can be given one
    expect(stayState(t, stay).staff.map((x) => x.name)).toEqual(["Rohini Sathe"]);
  });
  it("also under a short name", () => {
    for (const name of ["Rohini S", "ROHINI S.", "Rohini"]) expect(guests(joined(name))).toHaveLength(2);
    for (const name of ["Rohini K", "Rohan S", "Rohini Kale"]) expect(guests(joined(name))).toHaveLength(3);
  });
  it("the account confirmed on another trip is known by its id on every phone", () => {
    const t = { ...after(trip(), pickLeader(trip(), known)) };
    const on = { ...t, members: [...t.members, m("mx", "R. S.", "uRohini")] };
    expect(guests(on)).toHaveLength(2);
    expect(leadsOf(on)).toMatchObject([{ state: "joined", account: { id: "mx" } }]);
  });
  it("somebody whose name fits a client on the list better is that client", () => {
    const base = trip({ members: [...trip().members, m("m8", "Rohini Kale")] });
    const t = after(base, pickLeader(base, { ...rohini, name: "Rohini" }));
    const on = { ...t, members: [...t.members, m("mx", "Rohini Kale", "uKale")] };
    expect(isGuest(on, "mx")).toBe(true);
    expect(leadsOf(on)[0].state).toBe("waiting");
  });
  it('"Someone else" is kept on the trip: a traveller again, and the leader is still waited for', () => {
    const t = joined("Rohini");
    const no = after(t, notLeader(t, "c1", "uRohini"));
    expect(guests(no).map((x) => x.id)).toEqual(["m1", "m2", "mx"]);
    expect(leadsOf(no, [rohini])).toMatchObject([{ state: "waiting", account: null }]);
    expect(crewState([no], [rohini])).toMatchObject({ confirm: [], waiting: 1 });
    expect(notLeader(no, "c1", "uRohini")).toEqual({});
    // Not for good: the owner can still point at that account
    expect(confirmLeader(no, "c1", { id: "mx", userId: "uRohini" }).agency?.leaders).toEqual(["uRohini"]);
  });
  it("said of someone who asks to join, the request stays and is no longer taken for the leader's", () => {
    const t = { ...after(trip(), pickLeader(trip(), rohini)), joinRequests: [{ userId: "uX", name: "Rohini", email: null, requestedAt: 1 }] };
    expect(leadsOf(t)[0].state).toBe("asked");
    const no = after(t, notLeader(t, "c1", "uX"));
    expect(leadsOf(no)[0]).toMatchObject({ state: "waiting", request: null });
    expect(no.joinRequests).toHaveLength(1);
  });
});

describe("an older app that drops who was picked", () => {
  const t = after(trip(), pickLeader(trip(), rohini));
  const crew = withPicks([rohini], t);
  const wiped = { ...t, agency: { ownerId: "owner", name: "New name", leaders: [] } };
  it("the agency's list remembers, and the owner's phone puts them back with no rights", () => {
    expect(guests(wiped)).toHaveLength(3);
    const back = after(wiped, mendLeads(wiped, crew)!);
    expect(back.agency?.toLead).toEqual(t.agency?.toLead);
    expect(back.agency).toMatchObject({ name: "New name", leaders: [] });
    expect(guests(back)).toHaveLength(2);
    expect(mendLeads(back, crew)).toBeNull();
  });
  it("with who was said to be someone else", () => {
    const no = after(t, notLeader(t, "c1", "uX"));
    const back = mendLeads({ ...no, agency: wiped.agency }, withPicks(crew, no))!;
    expect(back.agency?.toLead).toMatchObject([{ not: ["uX"] }]);
  });
  it("not once they lead, were taken off, or were a client before", () => {
    const off = after(t, dropLeader(t, leadsOf(t)[0]));
    expect(mendLeads(off, crew)).toBeNull();
    expect(withPicks(crew, off)[0].picks).toBeUndefined();
    const on = joined("Rohini");
    const list = withPicks([rohini], on);
    const led = after(on, confirmLeader(on, "c1", { id: "mx", userId: "uRohini" }));
    expect(mendLeads(led, list)).toBeNull();
    const base = trip({ members: [...trip().members, m("m9", "Rohini Sathe")] });
    expect(withPicks([rohini], after(base, pickLeader(base, rohini, "m9")))).toEqual([rohini]);
  });
  it("a leader confirmed elsewhere since is known here from then on", () => {
    expect(mendLeads(t, [known])?.agency?.toLead).toMatchObject([{ id: "c1", uid: "uRohini" }]);
    expect(withPicks(crew, t)).toBe(crew);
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
    const t = after(base, pickLeader(base, rohini, "m9"));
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
