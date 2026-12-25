import { describe, expect, it } from "vitest";
import { accountTag, decideClaim, decideUnlock, isProActive, proUntilFrom, tripHasPro } from "./plans";

const NOW = 1_800_000_000_000;

describe("decideClaim", () => {
  it("gives the first trip free", () => {
    expect(decideClaim(null, NOW)).toEqual({ ok: true, plan: "free", next: { freeTripUsed: true } });
  });
  it("uses a Trip Pass once the free trip is used", () => {
    expect(decideClaim({ freeTripUsed: true, passCredits: 2 }, NOW)).toEqual({ ok: true, plan: "pass", next: { freeTripUsed: true, passCredits: 1 } });
  });
  it("asks for payment when nothing is left", () => {
    expect(decideClaim({ freeTripUsed: true, passCredits: 0 }, NOW)).toEqual({ ok: false, reason: "payment-required" });
  });
  it("uses nothing while Pro is active, not even the free trip", () => {
    const ent = { proUntil: NOW + 1000, passCredits: 1 };
    expect(decideClaim(ent, NOW)).toEqual({ ok: true, plan: "pro", next: ent });
  });
  it("ignores expired Pro", () => {
    expect(decideClaim({ freeTripUsed: true, proUntil: NOW - 1 }, NOW)).toEqual({ ok: false, reason: "payment-required" });
  });
});

describe("decideUnlock", () => {
  it("never uses the free trip to unlock", () => {
    expect(decideUnlock({}, NOW)).toEqual({ ok: false, reason: "payment-required" });
  });
  it("uses a pass, or nothing with Pro", () => {
    expect(decideUnlock({ passCredits: 1 }, NOW)).toEqual({ ok: true, plan: "pass", next: { passCredits: 0 } });
    expect(decideUnlock({ proUntil: NOW + 5 }, NOW)).toMatchObject({ ok: true, plan: "pro" });
  });
});

describe("helpers", () => {
  it("treats trips without a plan as unlocked", () => {
    expect(tripHasPro({})).toBe(true);
    expect(tripHasPro({ plan: "free" })).toBe(false);
    expect(tripHasPro({ plan: "pass" })).toBe(true);
  });
  it("reads Pro from subscription states", () => {
    expect(proUntilFrom("SUBSCRIPTION_STATE_ACTIVE", NOW + 10, NOW)).toBe(NOW + 10);
    expect(proUntilFrom("SUBSCRIPTION_STATE_CANCELED", NOW + 10, NOW)).toBe(NOW + 10);
    expect(proUntilFrom("SUBSCRIPTION_STATE_ON_HOLD", NOW + 10, NOW)).toBe(0);
    expect(proUntilFrom("SUBSCRIPTION_STATE_ACTIVE", NOW - 10, NOW)).toBe(0);
    expect(isProActive({ proUntil: NOW + 1 }, NOW)).toBe(true);
  });
  it("makes a stable account tag", async () => {
    const a = await accountTag("user-1");
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(await accountTag("user-1")).toBe(a);
    expect(await accountTag("user-2")).not.toBe(a);
  });
});
