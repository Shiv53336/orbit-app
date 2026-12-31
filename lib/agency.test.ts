import { describe, expect, it } from "vitest";
import { asTravellerView, agencyInitials, agencyTotals, agencyTrips, canSeeDoc, copyExtras, copyPlan, fmtAgo, joinedCount, latestUpdate, needsAttention, newSplit, splitByDefault, ticketsFor, tripsToRefresh, travellers, tripAgency, updateMessage, withUpdate } from "./agency";
import type { Member, Trip } from "./types";

const m = (id: string, name: string, userId: string | null, role: Member["role"] = "member"): Member => ({ id, name, color: "indigo", userId, role });
const AGENCY = { ownerId: "agent", name: "Shree Yatra Travels", phone: "+91 98220 00000" };
const trip = (over: Partial<Trip> = {}) =>
  ({
    startDate: "2026-12-18",
    days: [{ title: "", stops: [] }, { title: "", stops: [] }],
    ownerId: "agent",
    agency: AGENCY,
    members: [m("m0", "Ravi (agency)", "agent", "owner"), m("m1", "Asha", "u1"), m("m2", "Meera", null), m("m3", "Imran", "u3")],
    ...over,
  }) as Trip;

describe("an agency's trips", () => {
  it("copies the agency onto a trip without empty fields", () => {
    expect(tripAgency({ name: "Shree Yatra Travels", city: "", phone: "+91 98220 00000", logo: null, createdAt: 1 }, "agent")).toEqual(AGENCY);
  });

  it("lists only the trips this person runs as an agency", () => {
    const trips = [trip(), trip({ agency: { ...AGENCY, ownerId: "someone-else" } }), trip({ agency: null })];
    expect(agencyTrips(trips, "agent")).toHaveLength(1);
  });

  it("makes two-letter initials for the logo tile", () => {
    expect(agencyInitials("Shree Yatra Travels")).toBe("SY");
    expect(agencyInitials("orbit")).toBe("OR");
    expect(agencyInitials("  ")).toBe("?");
  });

  it("counts travellers without the agency itself", () => {
    expect(travellers(trip()).map((x) => x.name)).toEqual(["Asha", "Meera", "Imran"]);
    expect(joinedCount(trip())).toEqual({ joined: 2, total: 3 });
  });

  it("totals live and upcoming trips, leaving finished ones out", () => {
    const now = new Date("2026-12-18T10:00:00");
    const totals = agencyTotals([trip(), trip({ startDate: "2026-12-25" }), trip({ startDate: "2026-11-01" })], now);
    expect(totals).toEqual({ live: 1, upcoming: 1, travellers: 6 });
  });
});

describe("tickets for travellers", () => {
  const file = { blobKey: "k", name: "t.pdf", mime: "application/pdf", bytes: 1 };
  const docs = [
    { forMemberId: null, visibility: "shared" as const, file },
    { forMemberId: "m1", visibility: "shared" as const, file },
    { forMemberId: "m3", visibility: "shared" as const, file },
    { forMemberId: null, visibility: "private" as const, file },
    { forMemberId: null, visibility: "shared" as const, file: null },
  ];

  it("counts a traveller's own tickets and the ones shared with everyone", () => {
    expect(ticketsFor("m1", docs)).toEqual({ own: 1, shared: 1 });
    expect(ticketsFor("m2", docs)).toEqual({ own: 0, shared: 1 });
  });

  it("hides a ticket meant for one traveller from the others, but not from the agency or its sender", () => {
    const d = { forMemberId: "m1", createdBy: "agent" };
    expect(canSeeDoc(d, "m1", "u1", false)).toBe(true);
    expect(canSeeDoc(d, "m3", "u3", false)).toBe(false);
    expect(canSeeDoc(d, "m0", "agent", true)).toBe(true);
    expect(canSeeDoc({ forMemberId: null, createdBy: "agent" }, "m3", "u3", false)).toBe(true);
  });
});

describe("what needs attention on a trip", () => {
  const b = (title: string, tag: "Urgent" | "Book Early" | "Optional", status: "open" | "progress" | "booked") => ({ title, tag, status, booked: status === "booked" });

  it("puts urgent bookings first, then the rest, then travellers and tickets", () => {
    const got = needsAttention(trip(), [b("Hotel", "Book Early", "open"), b("Return train", "Urgent", "progress"), b("Boat ride", "Optional", "open"), b("Cab", "Urgent", "booked")], []);
    expect(got.map((a) => a.key)).toEqual(["urgent", "book", "join", "tickets"]);
    expect(got[0]).toMatchObject({ tone: "red", title: "1 urgent booking", text: "Return train" });
    expect(got[1]).toMatchObject({ title: "1 booking to make", text: "Hotel" });
    expect(got[2].title).toBe("1 traveller hasn't joined");
  });

  it("is empty when everything is in hand", () => {
    const all = trip({ members: [m("m0", "Agency", "agent", "owner"), m("m1", "Asha", "u1")] });
    const file = { blobKey: "k", name: "t.pdf", mime: "application/pdf", bytes: 1 };
    expect(needsAttention(all, [b("Hotel", "Book Early", "booked")], [{ forMemberId: null, visibility: "shared", file }])).toEqual([]);
  });

  it("asks for travellers on a trip that has none", () => {
    const none = trip({ members: [m("m0", "Agency", "agent", "owner")] });
    expect(needsAttention(none, [], []).map((a) => a.title)).toEqual(["No travellers yet"]);
  });
});

describe("updates to the group", () => {
  it("keeps the newest first and only the latest twenty", () => {
    let list = withUpdate(undefined, "time", "  Bus at 5:30  ", "agent", 1000);
    expect(list[0]).toMatchObject({ kind: "time", text: "Bus at 5:30", by: "agent", at: 1000 });
    for (let i = 0; i < 25; i++) list = withUpdate(list, "note", `n${i}`, "agent", 2000 + i);
    expect(list).toHaveLength(20);
    expect(latestUpdate({ updates: list })?.text).toBe("n24");
    expect(latestUpdate({})).toBeNull();
  });

  it("words the WhatsApp message with the trip and agency", () => {
    expect(updateMessage({ name: "Kashi yatra", agency: AGENCY }, "meeting", "Lobby at 5:15 ")).toBe("Kashi yatra: meeting point from Shree Yatra Travels\n\nLobby at 5:15");
  });

  it("says how long ago an update was sent", () => {
    const now = new Date("2026-12-18T12:00:00").getTime();
    expect(fmtAgo(now - 20_000, now)).toBe("Just now");
    expect(fmtAgo(now - 10 * 60_000, now)).toBe("10 min ago");
    expect(fmtAgo(now - 3 * 3_600_000, now)).toBe("3 h ago");
    // Yesterday is the day before, not any time up to two days ago; the date is in the words the rest of Orbit uses
    const [asked, today] = [new Date(2026, 11, 27, 11, 30).getTime(), (d: number, h: number) => new Date(2026, 11, d, h).getTime()];
    expect(fmtAgo(asked, today(28, 12))).toBe("Yesterday");
    expect(fmtAgo(asked, today(29, 10))).toMatch(/^(27 December|December 27)$/);
    expect(fmtAgo(asked, new Date(2027, 0, 5).getTime())).toMatch(/2026$/);
  });
});

describe("copying an earlier trip", () => {
  it("keeps the plan, clears what was ticked off and gives stops new ids", () => {
    const days = [{ title: "Day one", stops: [{ id: "a", time: "09:00", place: "Ghat", note: "", done: true, docId: "d1", legOverride: { km: 4, minutes: 10, toStopId: "b" } }, { id: "b", time: "11:00", place: "Temple", note: "" }] }];
    const { days: copy, ids } = copyPlan(days);
    expect(copy[0].title).toBe("Day one");
    expect(copy[0].stops.map((s) => s.place)).toEqual(["Ghat", "Temple"]);
    expect(copy[0].stops[0]).not.toHaveProperty("done");
    expect(copy[0].stops[0]).not.toHaveProperty("docId");
    expect(copy[0].stops[0].id).toBe(ids.get("a"));
    expect(copy[0].stops[0].id).not.toBe("a");
    expect(copy[0].stops[0].legOverride?.toStopId).toBe(ids.get("b"));
    // The original is left as it was
    expect(days[0].stops[0].done).toBe(true);
  });
});

describe("who shares a trip's costs, and who a new expense starts with", () => {
  const m = (id: string, userId: string | null): Member => ({ id, name: id, color: "indigo", userId, role: "member" });
  it("on an agency trip: the travellers, without the agency and its tour leaders", () => {
    const trip = { ownerId: "agency", agency: { ownerId: "agency", name: "Sahyadri", leaders: ["lead"] }, members: [m("m0", "agency"), m("m1", "lead"), m("m2", "asha"), m("m3", null)] } as unknown as Trip;
    expect([...splitByDefault(trip)].sort()).toEqual(["m2", "m3"]);
    // They don't know each other: a new expense is only for the one who adds it
    expect([...newSplit(trip, "m2")]).toEqual(["m2"]);
  });
  it("on a friends trip: everyone", () => {
    const trip = { ownerId: "asha", members: [m("m1", "asha"), m("m2", "ravi"), m("m3", null)] } as unknown as Trip;
    expect([...splitByDefault(trip)].sort()).toEqual(["m1", "m2", "m3"]);
    expect([...newSplit(trip, "m1")].sort()).toEqual(["m1", "m2", "m3"]);
  });
});

describe("changing the agency's details", () => {
  const now = new Date(2027, 0, 10, 12);
  const t = (id: string, startDate: string, agency: object | undefined) => ({ id, startDate, days: [{ title: "", stops: [] }, { title: "", stops: [] }], agency }) as unknown as Trip;
  const was = { ownerId: "ag", name: "Shree Yatra", phone: "+919822011111", leaders: ["lead"] };
  const next = { name: "Shree Yatra Travels", city: "Pune", phone: "+919822099999", createdAt: 1 } as never;

  it("reaches the trips still to come or under way, keeps their tour leaders, and leaves finished trips as they were", () => {
    const trips = [t("soon", "2027-02-01", was), t("live", "2027-01-10", was), t("over", "2026-12-01", was), t("mine", "2027-02-01", undefined), t("theirs", "2027-02-01", { ...was, ownerId: "other" })];
    const out = tripsToRefresh(trips, "ag", next, now);
    expect(out.map((o) => o.trip.id)).toEqual(["soon", "live"]);
    expect(out[0].agency).toEqual({ ownerId: "ag", name: "Shree Yatra Travels", city: "Pune", phone: "+919822099999", leaders: ["lead"] });
    // Nothing changed: nothing to save
    expect(tripsToRefresh([t("soon", "2027-02-01", out[0].agency)], "ag", next, now)).toEqual([]);
  });
});

describe("what a copied trip brings besides its plan", () => {
  const src = {
    startDate: "2027-01-10",
    pay: { price: 1850000, currency: "INR", due: "2027-01-05", parts: [{ amount: 500000, due: "2026-12-20" }], how: { upi: "agency@upi" }, paid: { m1: 500000 }, own: { m1: { price: 900000, why: "Child" } }, records: { r1: { id: "r1", memberId: "m1", amount: 500000, date: "2026-12-18", method: "upi", at: 1 } }, tallied: { m1: 500000 } },
    contacts: [{ id: "c1", name: "Driver Raju", note: "MH12 AB 1234", phone: "+919822011111" }],
    stays: [{ id: "s1", hotel: "Hotel Ganges View", when: "Jan 10 – 12", rooms: [{ id: "r1", no: "201", kind: "Twin", members: ["m1", "m2"] }] }],
    info: [{ id: "i1", title: "Dress code", text: "Covered shoulders at the temples" }],
  } as unknown as Trip;

  it("the price and its instalments move with the dates; no payment, own price or room list comes along", () => {
    const out = copyExtras(src, "2027-03-10");
    // 59 days later
    expect(out.pay).toEqual({ price: 1850000, currency: "INR", due: "2027-03-05", parts: [{ amount: 500000, due: "2027-02-17" }], how: { upi: "agency@upi" }, paid: {} });
    expect(out.contacts).toMatchObject([{ name: "Driver Raju", phone: "+919822011111" }]);
    expect(out.contacts![0].id).not.toBe("c1");
    expect(out.stays).toMatchObject([{ hotel: "Hotel Ganges View", when: "", rooms: [{ no: "201", kind: "Twin", members: [] }] }]);
    expect(out.info).toMatchObject([{ title: "Dress code", text: "Covered shoulders at the temples" }]);
  });

  it("a trip with none of these brings nothing", () => {
    expect(copyExtras({ startDate: "2027-01-10" } as Trip, "2027-03-10")).toEqual({});
  });
});

describe("seeing a trip as a traveller", () => {
  it("gives whoever runs the trip a client's rights: nothing to edit, no Manage", () => {
    expect(asTravellerView(true, true, true)).toEqual({ runs: false, canEdit: false, preview: true });
    expect(asTravellerView(true, true, false)).toEqual({ runs: true, canEdit: true, preview: false });
  });
  it("means nothing for someone who doesn't run the trip: a friend planning with friends keeps editing", () => {
    expect(asTravellerView(false, true, true)).toEqual({ runs: false, canEdit: true, preview: false });
    expect(asTravellerView(false, false, true)).toEqual({ runs: false, canEdit: false, preview: false });
  });
});

