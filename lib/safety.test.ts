import { describe, expect, it } from "vitest";
import { withoutMemberAccess } from "./members";
import { blockedMemberIds, buildReport, REPORT_REASONS } from "./safety";
import type { Member } from "./types";

const members: Member[] = [
  { id: "m1", name: "Asha", color: "indigo", userId: "u1", role: "owner", upiId: "asha@okaxis" },
  { id: "m2", name: "Rohan", color: "rose", userId: "u2", role: "member", upiId: "rohan@ybl" },
  { id: "m3", name: "Priya", color: "emerald", userId: null, role: "member" },
];

describe("reports", () => {
  it("builds a report under the reporter's id, trimmed to the stored limits", () => {
    const r = buildReport("u1", { kind: "photo", tripId: "t1", targetId: "p9", targetUserId: "u2", summary: " beach.jpg ", reason: "sexual", note: "x".repeat(900) }, 1700000000000);
    expect(r).toMatchObject({ reporterId: "u1", kind: "photo", tripId: "t1", targetId: "p9", targetUserId: "u2", summary: "beach.jpg", reason: "sexual", status: "new", createdAt: 1700000000000 });
    expect(r.note).toHaveLength(500);
    expect(r.id).toBeTruthy();
    // Exactly the fields the Firestore rule allows
    expect(Object.keys(r).sort()).toEqual(["createdAt", "id", "kind", "note", "reason", "reporterId", "status", "summary", "targetId", "targetUserId", "tripId"]);
  });

  it("offers reasons for people's content and for AI results", () => {
    expect(REPORT_REASONS.content.map((r) => r.key)).toContain("hate");
    expect(REPORT_REASONS.ai.map((r) => r.key)).toEqual(["wrong", "offensive", "other"]);
  });
});

describe("blocking and removing", () => {
  it("maps blocked people to their member slots in a trip", () => {
    expect([...blockedMemberIds(members, ["u2", "u-not-here"])]).toEqual(["m2"]);
    expect(blockedMemberIds(members, []).size).toBe(0);
  });

  it("removing a member takes their access but keeps their name for old expenses", () => {
    const next = withoutMemberAccess({ members, memberUserIds: ["u1", "u2"], ownerId: "u1" }, "u2");
    expect(next.memberUserIds).toEqual(["u1"]);
    expect(next.members.find((m) => m.id === "m2")).toMatchObject({ name: "Rohan", userId: null, upiId: null });
    expect(next.members).toHaveLength(3);
  });

  it("never removes the trip's admin", () => {
    expect(() => withoutMemberAccess({ members, memberUserIds: ["u1", "u2"], ownerId: "u1" }, "u1")).toThrow();
  });
});
