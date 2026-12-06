import { describe, expect, it } from "vitest";
import { planDeparture } from "./account";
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
