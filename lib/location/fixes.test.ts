import { describe, expect, it } from "vitest";
import { fmtAge, fmtMeters, howFar, walkMinutes } from "./distance";
import { cleanFix, distanceM, pickFix, shouldSend, MAX_FIX_AGE_MS } from "./fixes";
import type { Fix } from "./types";

const HAWA = { lat: 26.9239, lng: 75.8267 };
/** About `m` metres north of a place */
const north = (p: { lat: number; lng: number }, m: number) => ({ lat: p.lat + m / 111_320, lng: p.lng });
const fix = (p: { lat: number; lng: number }, accuracy = 10, at = 0): Fix => ({ ...p, accuracy, at });
const T = 1_800_000_000_000;

describe("which readings are used", () => {
  it("accuracy and time travel with the place", () => {
    expect(cleanFix({ ...HAWA, accuracy: 12, timestamp: T - 4_000 }, T)).toEqual({ ...HAWA, accuracy: 12, at: T - 4_000 });
  });
  it("drops a reading with no accuracy, an impossible place or one too rough to mean anything", () => {
    expect(cleanFix({ ...HAWA, accuracy: null, timestamp: T }, T)).toBeNull();
    expect(cleanFix({ ...HAWA, accuracy: 0, timestamp: T }, T)).toBeNull();
    expect(cleanFix({ lat: 0, lng: 0, accuracy: 10, timestamp: T }, T)).toBeNull();
    expect(cleanFix({ lat: 95, lng: 10, accuracy: 10, timestamp: T }, T)).toBeNull();
    expect(cleanFix({ ...HAWA, accuracy: 20_000, timestamp: T }, T)).toBeNull();
  });
  it("drops the place the phone remembers from an hour ago (the dot across town)", () => {
    expect(cleanFix({ ...HAWA, accuracy: 10, timestamp: T - 3_600_000 }, T)).toBeNull();
    expect(cleanFix({ ...HAWA, accuracy: 10, timestamp: T - MAX_FIX_AGE_MS - 1 }, T)).toBeNull();
  });
  it("a phone whose clock is wrong: readings that keep coming in step are live", () => {
    const first = { ...HAWA, accuracy: 10, timestamp: T - 600_000 };
    expect(cleanFix(first, T)).toBeNull();
    const second = { ...HAWA, accuracy: 10, timestamp: T - 600_000 + 20_000 };
    expect(cleanFix(second, T + 20_000, { timestamp: first.timestamp, receivedAt: T })).toEqual({ ...HAWA, accuracy: 10, at: T + 20_000 });
    // The same old reading handed out twice is still old
    expect(cleanFix(first, T + 20_000, { timestamp: first.timestamp, receivedAt: T })).toBeNull();
    // A clock that runs behind makes readings look early: they count as measured now
    expect(cleanFix({ ...HAWA, accuracy: 10, timestamp: T + 90_000 }, T)?.at).toBe(T);
  });
  it("keeps a sharp reading over a much rougher one that agrees with it, for half a minute", () => {
    const sharp = fix(HAWA, 8, T);
    const rough = fix(north(HAWA, 200), 400, T + 10_000);
    expect(pickFix(sharp, rough)).toBe(sharp);
    expect(pickFix(sharp, { ...rough, at: T + 40_000 })).toEqual({ ...rough, at: T + 40_000 });
    // A rough reading somewhere else entirely is news
    const elsewhere = fix(north(HAWA, 3_000), 400, T + 10_000);
    expect(pickFix(sharp, elsewhere)).toBe(elsewhere);
    expect(pickFix(null, rough)).toBe(rough);
    expect(pickFix(sharp, fix(north(HAWA, 30), 12, T + 5_000)).accuracy).toBe(12);
  });
});

describe("sending, with the battery in mind", () => {
  const last = { fix: fix(HAWA, 10, T), sentAt: T };
  it("the first reading goes at once", () => expect(shouldSend(null, fix(HAWA), T)).toBe(true));
  it("standing still: once a minute", () => {
    expect(shouldSend(last, fix(north(HAWA, 5), 10), T + 30_000)).toBe(false);
    expect(shouldSend(last, fix(north(HAWA, 5), 10), T + 59_000)).toBe(false);
    expect(shouldSend(last, fix(north(HAWA, 5), 10), T + 60_000)).toBe(true);
  });
  it("after moving about 50 m: sooner, but never more than every 15 seconds", () => {
    expect(shouldSend(last, fix(north(HAWA, 60), 10), T + 20_000)).toBe(true);
    expect(shouldSend(last, fix(north(HAWA, 40), 10), T + 20_000)).toBe(false);
    expect(shouldSend(last, fix(north(HAWA, 500), 10), T + 10_000)).toBe(false);
  });
  it("a jump smaller than the readings' own doubt is not movement", () => {
    expect(shouldSend(last, fix(north(HAWA, 80), 120), T + 20_000)).toBe(false);
  });
});

describe("how far am I (nothing leaves the phone)", () => {
  it("distances are rounded the way a phone can know them", () => {
    expect(fmtMeters(453, "km")).toBe("450 m");
    expect(fmtMeters(4, "km")).toBe("10 m");
    expect(fmtMeters(1_130, "km")).toBe("1.1 km");
    expect(fmtMeters(12_400, "km")).toBe("12 km");
    expect(fmtMeters(120, "mi")).toBe("400 ft");
    expect(fmtMeters(1_130, "mi")).toBe("0.7 mi");
  });
  it("walking time is an estimate at 4 km an hour over streets", () => {
    expect(walkMinutes(450)).toBe(9); // 450 m × 1.3 at 67 m a minute
    expect(walkMinutes(10)).toBe(1);
  });
  it("says the distance and the walk", () => {
    const target = north(HAWA, 450);
    expect(Math.abs(distanceM(HAWA, target) - 450)).toBeLessThan(2);
    expect(howFar(fix(HAWA, 12, T), target, T, "km")).toMatchObject({ walkMin: 9, here: false, line: "450 m away, about 9 min walk." });
    expect(howFar(null, target, T)).toBeNull();
  });
  it("says you're here only with a sure reading", () => {
    expect(howFar(fix(north(HAWA, 20), 15, T), HAWA, T, "km")?.line).toBe("You're here.");
    expect(howFar(fix(north(HAWA, 20), 90, T), HAWA, T, "km")).toMatchObject({ here: false });
  });
  it("a rough reading is called rough, with no walking time", () => {
    const h = howFar(fix(north(HAWA, 700), 800, T), HAWA, T, "km")!;
    expect(h.rough).toBe(true);
    expect(h.walkMin).toBeUndefined();
    expect(h.line).toBe("About 700 m away. Your phone only knows where you are to within 800 m.");
  });
  it("no walking time for a place too far to walk, and an old reading says so", () => {
    expect(howFar(fix(north(HAWA, 12_000), 10, T), HAWA, T, "km")?.line).toBe("12 km away.");
    expect(howFar(fix(north(HAWA, 450), 10, T - 240_000), HAWA, T, "km")?.line).toBe("450 m away, about 9 min walk. Position from 4 min ago.");
  });
  it("ages", () => {
    expect(fmtAge(20_000)).toBe("just now");
    expect(fmtAge(4 * 60_000 + 30_000)).toBe("4 min ago");
    expect(fmtAge(125 * 60_000)).toBe("2 h ago");
  });
});
