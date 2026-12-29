import { describe, expect, it } from "vitest";
import { makeInviteCode } from "./ids";
import { maskEmail, JOINED, makeLimiter, peekOf, previewTrip, tripFromRequest, withoutRequest, withRequest, type JoinRequestRecord } from "./invites";
import { addMember } from "./members";
import type { Trip } from "./types";

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: "t1",
  name: "Goa Trip",
  code: "ORB-GOA7K2M",
  startDate: "2026-12-20",
  days: [{ title: "Arrive", stops: [{ id: "s1", time: "07:15", place: "Airport", note: "PNR ABC123", chips: [] } as never] }, { title: "Beach", stops: [] }],
  theme: "beach" as Trip["theme"],
  ownerId: "owner",
  memberUserIds: ["owner", "u2"],
  members: [
    { id: "m1", name: "Shiv", color: "indigo", userId: "owner", role: "owner", upiId: "shiv@upi" },
    { id: "m2", name: "Asha", color: "violet", userId: "u2", role: "member", upiId: "asha@upi" },
    { id: "m3", name: "Ravi", color: "sky", userId: null, role: "member" },
  ],
  joinPolicy: "open",
  joinRequests: [{ userId: "x", name: "X", email: "x@e.com", requestedAt: 1 }],
  createdAt: 1,
  updatedAt: 2,
  ...over,
});

describe("invites", () => {
  it("previews a trip without stops, UPI IDs or other people's ids", () => {
    const p = previewTrip(trip(), "stranger");
    expect(p.days).toHaveLength(2);
    expect(p.days.every((d) => d.title === "" && d.stops.length === 0)).toBe(true);
    expect(JSON.stringify(p)).not.toMatch(/upi|PNR|Airport|"u2"|"ownerId":"owner"|"userId":"owner"/);
    expect(p.members.map((m) => m.userId)).toEqual([JOINED, JOINED, null]);
    expect(p.memberUserIds).toEqual([]);
    expect(p.joinRequests).toEqual([]);
    expect(p.ownerId).toBe(JOINED);
  });

  it("shows the viewer their own membership and request", () => {
    expect(previewTrip(trip(), "u2").memberUserIds).toEqual(["u2"]);
    expect(previewTrip(trip(), "u2").members[1].userId).toBe("u2");
    expect(previewTrip(trip(), "x").joinRequests?.map((r) => r.userId)).toEqual(["x"]);
  });

  it("adds and removes requests once", () => {
    const req = { userId: "y", name: "Y", email: null, requestedAt: 5 };
    const t = withRequest(trip(), req);
    expect(t.joinRequests?.map((r) => r.userId)).toEqual(["x", "y"]);
    expect(withRequest(t, req)).toBe(t);
    expect(withRequest(trip(), { ...req, userId: "u2" }).joinRequests).toHaveLength(1);
    expect(withoutRequest(t, "x").joinRequests?.map((r) => r.userId)).toEqual(["y"]);
  });

  it("claims a traveller slot by id or name, else adds a member", () => {
    expect(addMember(trip(), { id: "u3", name: "Someone", upiId: null }, "m3").members[2]).toMatchObject({ id: "m3", userId: "u3" });
    expect(addMember(trip(), { id: "u3", name: " ravi ", upiId: "r@upi" }, null).members[2]).toMatchObject({ id: "m3", userId: "u3", upiId: "r@upi" });
    const added = addMember(trip(), { id: "u3", name: "Neha", upiId: null }, null);
    expect(added.members).toHaveLength(4);
    expect(added.memberUserIds).toEqual(["owner", "u2", "u3"]);
    expect(addMember(added, { id: "u3", name: "Neha", upiId: null }, null)).toBe(added);
  });

  it("shows first names before sign-in, not titles", () => {
    const t = trip({ members: [{ id: "m1", name: "Dr. Henry Whitfield", color: "indigo", userId: "owner", role: "owner" }, { id: "m2", name: "Mrs Asha Kulkarni", color: "violet", userId: "u2", role: "member" }] });
    expect(peekOf(t).people).toEqual(["Henry", "Asha"]);
  });

  it("reads a request record for the requester", () => {
    const record: JoinRequestRecord = { tripId: "t1", status: "pending", trip: previewTrip(withRequest(trip(), { userId: "y", name: "Y", email: null, requestedAt: 5 }), "y"), requestedAt: 5, updatedAt: 5 };
    expect(tripFromRequest(record, "y").joinRequests?.map((r) => r.userId)).toEqual(["y"]);
    const declined = tripFromRequest({ ...record, status: "declined" }, "y");
    expect(declined.joinRequests).toEqual([]);
    expect(declined.memberUserIds).toEqual([]);
  });

  it("makes longer codes and limits lookups", () => {
    expect(makeInviteCode("Goa Trip")).toMatch(/^ORB-GOA[A-Z2-9]{8}$/);
    // Long enough not to be found by trying, short enough for every place a code is read (ORB- plus up to 12)
    expect(makeInviteCode("A")).toMatch(/^ORB-AOR[A-Z2-9]{8}$/);
    expect(new Set(Array.from({ length: 200 }, () => makeInviteCode("Goa"))).size).toBe(200);
    const limit = makeLimiter(2, 1000);
    expect([limit.hit("a", 0), limit.hit("a", 1), limit.hit("a", 2), limit.hit("b", 2), limit.hit("a", 1500)]).toEqual([false, false, true, false, false]);
  });
});

describe("what the trip's record and a code lookup give away", () => {
  it("an address on a join request keeps its ends and its domain, not its middle", () => {
    expect(maskEmail("kiran.rao@gmail.com")).toBe("k•••o@gmail.com");
    expect(maskEmail("ab@x.com")).toBe("a•••@x.com");
    expect(maskEmail("a@x.com")).toBe("a•••@x.com");
    expect(maskEmail(null)).toBeNull();
    expect(maskEmail("not an address")).toBeNull();
  });

  it("someone holding the code sees who joined by first name; a name nobody joined as stays whole, to pick", () => {
    const m = (id: string, name: string, userId: string | null, role: "owner" | "member" = "member") => ({ id, name, color: "indigo", userId, role });
    const t = { id: "t1", name: "Goa", code: "ORB-X", startDate: "2027-01-10", days: [], theme: "beach", ownerId: "o", memberUserIds: ["o", "u2"], members: [m("m1", "Asha Rao", "o", "owner"), m("m2", "Ravi Kulkarni", "u2"), m("m3", "Meera Joshi", null)], createdAt: 1, updatedAt: 1 } as unknown as Parameters<typeof previewTrip>[0];
    expect(previewTrip(t, "stranger").members.map((x) => x.name)).toEqual(["Asha", "Ravi", "Meera Joshi"]);
    // A member sees everyone as they are
    expect(previewTrip(t, "u2").members.map((x) => x.name)).toEqual(["Asha Rao", "Ravi Kulkarni", "Meera Joshi"]);
  });
});

