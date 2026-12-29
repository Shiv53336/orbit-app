import { describe, expect, it } from "vitest";
import { lockedOwnTrips, offerFor } from "./paywallOffer";
import { PEOPLE_LIMIT } from "./plans";

const NOW = 1_800_000_000_000;
const trip = (n: number, x: object = {}) => ({ plan: "free" as const, terms: 2, memberUserIds: Array.from({ length: n }, (_, i) => `u${i}`), ...x });
const kinds = (o: ReturnType<typeof offerFor>) => o.tickets.map((t) => t.kind).join(" ");
const base = { reason: "unlock" as const, entitlement: null, now: NOW };

describe("which tickets are offered", () => {
  it("a small group gets the pass and Pro, the pass ticked", () => {
    const o = offerFor({ ...base, feature: "menu", trip: trip(PEOPLE_LIMIT.normal) });
    expect(kinds(o)).toBe("pass pro");
    expect(o.first).toBe("pass");
    expect(o.tickets.every((t) => !t.tooMany)).toBe(true);
  });
  it("PRO-1: with more people than that, the Big Group Pass comes first and the others say what they don't do", () => {
    const o = offerFor({ ...base, feature: "menu", trip: trip(30) });
    expect(kinds(o)).toBe("big pass pro");
    expect(o.first).toBe("big");
    expect(o.tickets.map((t) => t.tooMany)).toEqual([undefined, 30, 30]);
  });
  it("only the Big Group Pass when photos are what they want, on a trip that is unlocked, and on a client trip", () => {
    expect(kinds(offerFor({ ...base, feature: "photos", trip: trip(30) }))).toBe("big");
    expect(kinds(offerFor({ ...base, feature: "people", trip: trip(30) }))).toBe("big");
    expect(kinds(offerFor({ ...base, feature: "menu", trip: trip(30, { plan: "pass" }) }))).toBe("big");
    expect(kinds(offerFor({ ...base, feature: "menu", trip: trip(3, { agency: {} }) }))).toBe("big");
    expect(kinds(offerFor({ reason: "new-trip", big: true, entitlement: null, now: NOW }))).toBe("big");
  });
  it("for an import or the video in a big group, the cheaper ones stay first and still warn", () => {
    const o = offerFor({ ...base, feature: "ai_import", trip: trip(30) });
    expect(kinds(o)).toBe("pass pro big");
    expect(o.tickets[0].tooMany).toBe(30);
  });
  it("trips from before the limits have no limit on people", () => {
    expect(kinds(offerFor({ ...base, feature: "menu", trip: trip(30, { terms: undefined }) }))).toBe("pass pro");
  });
  it("what is paid for already is used instead of sold again", () => {
    expect(offerFor({ ...base, trip: trip(3), entitlement: { proUntil: NOW + 1 } }).tickets).toEqual([{ kind: "pro", have: 1 }]);
    expect(offerFor({ ...base, trip: trip(3), entitlement: { passCredits: 2 } }).tickets).toEqual([{ kind: "pass", have: 2 }]);
    // Pro running in a big group: it still doesn't bring photos back, and that is said beside the pass that does
    const o = offerFor({ ...base, feature: "menu", trip: trip(30), entitlement: { proUntil: NOW + 1 } });
    expect(kinds(o)).toBe("big pro");
    expect(o.tickets[1]).toEqual({ kind: "pro", have: 1, tooMany: 30 });
  });
});

it("Pro unlocks the trips its owner made that are still locked, and no others", () => {
  const t = (id: string, x: object) => ({ id, ownerId: "me", plan: "free" as const, terms: 2, ...x });
  const list = [t("mine", {}), t("theirs", { ownerId: "x" }), t("client", { agency: {} }), t("passed", { plan: "pass" }), t("old", { plan: undefined }), t("ended", { plan: "pro", proUntil: NOW - 1 }), t("on", { plan: "pro", proUntil: NOW + 1 })];
  expect(lockedOwnTrips(list, "me", NOW).map((x) => (x as unknown as { id: string }).id)).toEqual(["mine", "ended"]);
});
