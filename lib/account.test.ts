import { describe, expect, it } from "vitest";
import { RECENT_SIGN_IN_MS, signedInRecently, wantsFreshSignIn, deletionWarnings, leavesBehind, planDeparture } from "./account";
import type { Member, Trip } from "./types";

const member = (id: string, userId: string | null, role: Member["role"] = "member", upiId: string | null = null): Member => ({ id, name: id.toUpperCase(), color: "indigo", userId, role, upiId });

function trip(over: Partial<Trip>): Trip {
  return {
    id: "t1",
    name: "Goa",
    code: "ORB-GOA1",
    startDate: "2026-12-20",
    days: [],
    theme: "beach" as Trip["theme"],
    ownerId: "a",
    memberUserIds: ["a"],
    members: [member("ma", "a", "owner")],
    createdAt: 1,
    updatedAt: 1,
    ...over,
  };
}

describe("planDeparture", () => {
  it("deletes a trip the user is alone in", () => {
    expect(planDeparture(trip({}), "a")).toEqual({ kind: "delete" });
  });

  it("deletes a solo trip even with name-only travellers", () => {
    const t = trip({ members: [member("ma", "a", "owner"), member("mx", null)] });
    expect(planDeparture(t, "a").kind).toBe("delete");
  });

  it("hands ownership to the first joined member and frees the owner's slot", () => {
    const t = trip({
      memberUserIds: ["a", "b", "c"],
      members: [member("ma", "a", "owner", "a@upi"), member("mx", null), member("mc", "c"), member("mb", "b")],
    });
    const d = planDeparture(t, "a");
    if (d.kind !== "update") throw new Error(d.kind);
    expect(d.patch.ownerId).toBe("c");
    expect(d.patch.memberUserIds).toEqual(["b", "c"]);
    expect(d.patch.members.find((m) => m.id === "ma")).toMatchObject({ userId: null, upiId: null, role: "member", name: "MA" });
    expect(d.patch.members.find((m) => m.id === "mc")?.role).toBe("owner");
    expect(d.patch.members.find((m) => m.id === "mb")?.role).toBe("member");
  });

  it("a member leaving keeps the owner and drops their UPI ID", () => {
    const t = trip({ memberUserIds: ["a", "b"], members: [member("ma", "a", "owner"), member("mb", "b", "member", "b@upi")] });
    const d = planDeparture(t, "b");
    if (d.kind !== "update") throw new Error(d.kind);
    expect(d.patch.ownerId).toBe("a");
    expect(d.patch.memberUserIds).toEqual(["a"]);
    expect(d.patch.members[1]).toMatchObject({ userId: null, upiId: null });
  });

  it("removes a pending join request on a trip the user isn't in", () => {
    const t = trip({ joinRequests: [{ userId: "z", name: "Z", email: null, requestedAt: 1 }, { userId: "y", name: "Y", email: null, requestedAt: 2 }] });
    const d = planDeparture(t, "z");
    if (d.kind !== "update") throw new Error(d.kind);
    expect(d.patch.joinRequests?.map((r) => r.userId)).toEqual(["y"]);
    expect(d.patch.memberUserIds).toEqual(["a"]);
  });

  it("leaves unrelated trips alone", () => {
    expect(planDeparture(trip({}), "z")).toEqual({ kind: "none" });
  });
});

describe("deleting an account that runs an agency trip", () => {
  const agencyTrip = (over: Partial<Trip> = {}): Trip =>
    trip({
      ownerId: "agency",
      memberUserIds: ["agency", "client1", "client2"],
      members: [
        { id: "m1", name: "Sahyadri Tours", color: "indigo", userId: "agency", role: "owner" },
        { id: "m2", name: "Asha", color: "rose", userId: "client1", role: "member" },
        { id: "m3", name: "Ravi", color: "emerald", userId: "client2", role: "member" },
      ],
      agency: { ownerId: "agency", name: "Sahyadri Tours" },
      ...over,
    } as Partial<Trip>);

  it("never hands the trip to a client: with no tour leader it is deleted", () => {
    expect(planDeparture(agencyTrip(), "agency")).toEqual({ kind: "delete" });
  });

  it("passes to a tour leader the agency named, who then runs it as its owner", () => {
    const d = planDeparture(agencyTrip({ agency: { ownerId: "agency", name: "Sahyadri Tours", leaders: ["client2"] } }), "agency");
    expect(d.kind).toBe("update");
    if (d.kind !== "update") return;
    expect(d.patch.ownerId).toBe("client2");
    expect(d.patch.memberUserIds).toEqual(["client1", "client2"]);
    expect(d.patch.agency).toMatchObject({ ownerId: "client2", leaders: [] });
    expect(d.patch.members.find((m) => m.userId === "client2")?.role).toBe("owner");
    expect(d.patch.members.find((m) => m.id === "m2")?.role).toBe("member");
  });

  it("a leader named on the trip who is no longer in it doesn't count", () => {
    expect(planDeparture(agencyTrip({ agency: { ownerId: "agency", name: "Sahyadri Tours", leaders: ["gone"] } }), "agency")).toEqual({ kind: "delete" });
  });

  it("a client leaving changes nothing about who runs it; a leader leaving stops being one", () => {
    const client = planDeparture(agencyTrip(), "client1");
    expect(client.kind === "update" && [client.patch.ownerId, "agency" in client.patch]).toEqual(["agency", false]);
    const leader = planDeparture(agencyTrip({ agency: { ownerId: "agency", name: "Sahyadri Tours", leaders: ["client2", "client1"] } }), "client2");
    expect(leader.kind === "update" && leader.patch.agency).toMatchObject({ ownerId: "agency", leaders: ["client1"] });
  });
});

describe("an agency account that is not the trip's owner", () => {
  it("leaves the trip with its owner, who becomes the agency's account on it", () => {
    const t = trip({
      ownerId: "lead",
      memberUserIds: ["lead", "agency", "client1"],
      members: [member("m1", "lead", "owner"), member("m2", "agency"), member("m3", "client1")],
      agency: { ownerId: "agency", name: "Sahyadri Tours" },
    } as Partial<Trip>);
    const d = planDeparture(t, "agency");
    expect(d.kind === "update" && [d.patch.ownerId, d.patch.agency?.ownerId, d.patch.memberUserIds]).toEqual(["lead", "lead", ["lead", "client1"]]);
  });
});

describe("what a person is told before deleting an account they have paid on", () => {
  const now = 1_800_000_000_000;
  it("an active Orbit Pro must be cancelled in Google Play: deleting the account doesn't stop the charge", () => {
    expect(deletionWarnings({ proUntil: now + 86_400_000 }, now)).toEqual({ pro: true, passes: 0 });
    expect(deletionWarnings({ proUntil: now - 1 }, now).pro).toBe(false);
    expect(deletionWarnings({ proUntil: 0 }, now).pro).toBe(false);
  });
  it("unused passes of both kinds are counted, and nothing bought means nothing to say", () => {
    expect(deletionWarnings({ passCredits: 2, bigCredits: 1 }, now)).toEqual({ pro: false, passes: 3 });
    expect(deletionWarnings({ passCredits: -1 }, now).passes).toBe(0);
    expect(deletionWarnings(null, now)).toEqual({ pro: false, passes: 0 });
    expect(deletionWarnings({}, now)).toEqual({ pro: false, passes: 0 });
  });
});


describe("signing out on a phone", () => {
  it("clears the phone's copy for a cloud account once everything is uploaded, and never while something is waiting", async () => {
    const { signOutClears } = await import("./wipe");
    expect(signOutClears(true, true)).toBe(true);
    expect(signOutClears(true, false)).toBe(false);
    // A profile that lives only on the phone has nowhere else to be
    expect(signOutClears(false, true)).toBe(false);
  });
});

describe("deleting an account needs a sign-in made just now", () => {
  const now = 1_800_000_000_000;
  it("a session opened weeks ago is not enough; one from a few minutes ago is", () => {
    expect(signedInRecently((now - 2 * 60_000) / 1000, now)).toBe(true);
    expect(signedInRecently((now - RECENT_SIGN_IN_MS - 1000) / 1000, now)).toBe(false);
    expect(signedInRecently((now - 30 * 86_400_000) / 1000, now)).toBe(false);
    // No time on the session, or a nonsense one: refused
    expect(signedInRecently(undefined, now)).toBe(false);
    expect(signedInRecently("soon", now)).toBe(false);
    expect(signedInRecently((now + 3_600_000) / 1000, now)).toBe(false);
  });
  it("the app tells that refusal apart from any other, so it can sign the person in again and retry", () => {
    expect(wantsFreshSignIn({ code: "functions/failed-precondition", details: { reason: "recent-login" } })).toBe(true);
    expect(wantsFreshSignIn({ code: "functions/failed-precondition" })).toBe(false);
    expect(wantsFreshSignIn(new Error("offline"))).toBe(false);
    expect(wantsFreshSignIn(null)).toBe(false);
  });
});


describe("PRO-2: what is said before an account is deleted", () => {
  const many = (over: Partial<Trip>) => trip({ memberUserIds: ["a", "b", "c"], members: [member("ma", "a", "owner"), member("mb", "b"), member("mc", "c")], ...over });
  it("names client trips that go for everyone, trips that go alone, and who takes the others over", () => {
    const agency = { ownerId: "a", name: "Tours", city: "", phone: "" } as unknown as Trip["agency"];
    const client = many({ id: "client", agency });
    const led = many({ id: "led", agency: { ...agency!, leaders: ["c"] } });
    const friends = many({ id: "friends" });
    const guest = many({ id: "guest", ownerId: "b" });
    const alone = trip({ id: "alone" });
    const asked = trip({ id: "asked", ownerId: "z", memberUserIds: ["z"], joinRequests: [{ userId: "a", name: "A", email: null, requestedAt: 1 }] as Trip["joinRequests"] });
    const r = leavesBehind([client, led, friends, guest, alone, asked], "a");
    expect(r.forAll.map((t) => t.id)).toEqual(["client"]);
    expect(r.alone.map((t) => t.id)).toEqual(["alone"]);
    expect(r.passed.map((p) => [p.trip.id, p.to])).toEqual([["led", "MC"], ["friends", "MB"]]);
    expect(r.left.map((t) => t.id)).toEqual(["guest"]);
  });
});
