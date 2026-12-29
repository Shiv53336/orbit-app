import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { restoreResult, PEOPLE_LIMIT, accountTag, decideClaim, decideNewTrip, decideUnlock, isProActive, keepUntilFrom, photosKeptUntil, photoStop, proUntilFrom, tripHasPro, tripLimits, AI_IMPORTS_PER_DAY } from "./plans";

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

describe("the current terms", () => {
  const trip = (over: object = {}) => ({ terms: 2, plan: "free" as const, memberUserIds: ["a"], ...over });
  it("makes any number of trips free, Pro ones for Pro", () => {
    expect(decideNewTrip({ freeTripUsed: true }, false, NOW)).toMatchObject({ ok: true, plan: "free", big: false });
    expect(decideNewTrip({ proUntil: NOW + 1 }, false, NOW)).toMatchObject({ plan: "pro" });
  });
  it("gives an agency one client trip, then asks for a Big Group Pass each time, also with Pro", () => {
    const first = decideNewTrip({ proUntil: NOW + 1 }, true, NOW);
    expect(first).toMatchObject({ ok: true, plan: "pass", big: true, next: { agencyTripUsed: true } });
    expect(decideNewTrip({ agencyTripUsed: true, proUntil: NOW + 1, passCredits: 3 }, true, NOW)).toMatchObject({ ok: false });
    expect(decideNewTrip({ agencyTripUsed: true, bigCredits: 1 }, true, NOW)).toMatchObject({ ok: true, big: true, next: { bigCredits: 0 } });
  });
  it("sets the limits by plan, and none on earlier trips", () => {
    expect(tripLimits(trip(), NOW)).toEqual({ photos: 30, people: 15 });
    expect(tripLimits(trip({ plan: "pass" }), NOW)).toEqual({ photos: 200, people: 15 });
    expect(tripLimits(trip({ plan: "pass", big: true }), NOW)).toEqual({ photos: 200, people: 150 });
    expect(tripLimits(trip({ plan: "pro", proUntil: NOW + 1 }), NOW)).toEqual({ photos: 1500, people: 15 });
    expect(tripLimits(trip({ plan: "pro", proUntil: NOW - 1 }), NOW)).toEqual({ photos: 30, people: 15 });
    expect(tripLimits({ plan: "free" }, NOW)).toBeNull();
  });
  it("says why a photo can't be shared", () => {
    expect(photoStop(trip(), 29, NOW)).toBeNull();
    expect(photoStop(trip(), 30, NOW)).toBe("photos");
    expect(photoStop(trip({ memberUserIds: Array(16).fill("x") }), 0, NOW)).toBe("people");
    expect(photoStop(trip({ memberUserIds: Array(16).fill("x"), big: true }), 0, NOW)).toBeNull();
  });
  it("keeps photos 90 days, 6 months, or while Pro runs and 90 days more", () => {
    const day = 86_400_000;
    const end = NOW + 10 * day;
    expect(keepUntilFrom("free", end, NOW)).toBe(end + 90 * day);
    expect(keepUntilFrom("pass", end, NOW)).toBe(end + 183 * day);
    // A trip dated far ahead, or already over, counts from a year on, or from now
    expect(keepUntilFrom("free", NOW + 3000 * day, NOW)).toBe(NOW + 455 * day);
    expect(keepUntilFrom("free", NOW - 30 * day, NOW)).toBe(NOW + 90 * day);
    expect(photosKeptUntil(trip({ plan: "pro", keepUntil: NOW, proUntil: NOW + day }))).toBe(NOW + 91 * day);
    expect(photosKeptUntil({ plan: "free", keepUntil: NOW })).toBeNull();
  });
});

describe("the people limits are kept in one place", () => {
  const read = (file: string) => readFileSync(file, "utf8");
  /** "up to 50 people", "more than 15 people", "of 50 travellers": a size written out instead of read from PEOPLE_LIMIT */
  const WRITTEN = /\b\d+\s+(?:people|travellers|members)\b/gi;

  it("a Big Group Pass covers more people than any other trip, and nothing else decides it", () => {
    expect(PEOPLE_LIMIT.big).toBeGreaterThan(PEOPLE_LIMIT.normal);
    expect(tripLimits({ terms: 2, plan: "free" })!.people).toBe(PEOPLE_LIMIT.normal);
    expect(tripLimits({ terms: 2, plan: "pass" })!.people).toBe(PEOPLE_LIMIT.normal);
    expect(tripLimits({ terms: 2, plan: "pro", proUntil: NOW + 1 }, NOW)!.people).toBe(PEOPLE_LIMIT.normal);
    expect(tripLimits({ terms: 2, plan: "pass", big: true })!.people).toBe(PEOPLE_LIMIT.big);
    const members = (n: number) => ({ terms: 2, plan: "pass" as const, big: true, memberUserIds: Array.from({ length: n }, (_, i) => `u${i}`) });
    expect(photoStop(members(PEOPLE_LIMIT.big), 0)).toBeNull();
    expect(photoStop(members(PEOPLE_LIMIT.big + 1), 0)).toBe("people");
  });

  it("the security rules use the same two numbers", () => {
    const found = /memberUserIds\.toSet\(\)\.size\(\) <= \(trip\.get\('big', false\) == true \? (\d+) : (\d+)\)/.exec(read("firebase/firestore.rules"));
    expect(found, "the people check in roomForPhoto").not.toBeNull();
    expect([Number(found![1]), Number(found![2])]).toEqual([PEOPLE_LIMIT.big, PEOPLE_LIMIT.normal]);
  });

  it("the terms page and the upgrade screen read them, and write no size out themselves", () => {
    for (const file of ["app/terms/page.tsx", "components/screens/PaywallSheet.tsx"]) {
      const src = read(file);
      expect(src, file).toContain("PEOPLE_LIMIT.normal");
      expect(src, file).toContain("PEOPLE_LIMIT.big");
      expect(src.match(WRITTEN) ?? [], file).toEqual([]);
    }
  });

  it("PRO-21: the imports a day named on the tickets are the server's own limit", () => {
    expect(read("functions/src/index.ts")).toContain(`IMPORT_DAILY_LIMIT) || ${AI_IMPORTS_PER_DAY})`);
  });

  it("the billing notes for the store say the same", () => {
    const notes = read("store/BILLING.md");
    expect(notes).toContain(`for up to ${PEOPLE_LIMIT.normal} people`);
    expect(notes).toContain(`for up to ${PEOPLE_LIMIT.big} people`);
    expect((notes.match(WRITTEN) ?? []).map((m) => Number.parseInt(m, 10)).filter((n) => n !== PEOPLE_LIMIT.normal && n !== PEOPLE_LIMIT.big)).toEqual([]);
  });
});

describe("what Restore purchases reports", () => {
  const now = 1_800_000_000_000;
  it("says what came back", () => {
    expect(restoreResult({}, { proUntil: now + 86_400_000 }, now)).toEqual({ found: true, text: "Restored: Orbit Pro." });
    expect(restoreResult({ passCredits: 0 }, { passCredits: 2 }, now).text).toBe("Restored: 2 unused passes.");
    expect(restoreResult({}, { proUntil: now + 1000, bigCredits: 1 }, now).text).toBe("Restored: Orbit Pro and 1 unused pass.");
  });
  it("and says so plainly when nothing did, with what a restore cannot do", () => {
    const none = restoreResult({ passCredits: 1 }, { passCredits: 1 }, now);
    expect(none.found).toBe(false);
    expect(none.text).toMatch(/nothing to restore/);
    expect(none.text).toMatch(/pass already used/);
    expect(restoreResult({ proUntil: now + 1000 }, { proUntil: now + 1000 }, now).text).toMatch(/already on this account/);
    expect(restoreResult(null, null, now).found).toBe(false);
  });
});

