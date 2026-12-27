import { describe, expect, it } from "vitest";
import { initials, myDot, ring } from "./mapExtras";
import { distanceM } from "./location/fixes";

const NOW = 1_800_000_000_000;
const fix = (ageMs: number, accuracy = 12) => ({ lat: 27.78, lng: 86.72, accuracy, at: NOW - ageMs });

describe("my own dot", () => {
  it("a fresh reading is a live dot that says how sure it is", () => {
    expect(myDot(fix(5_000), NOW, "km")).toMatchObject({ current: true, rough: false, age: null, label: "You are here, within 10 m" });
  });
  it("shows its age after a minute", () => {
    expect(myDot(fix(2 * 60_000), NOW, "km")).toMatchObject({ current: true, age: "2 min ago" });
  });
  it("an old reading never looks current", () => {
    expect(myDot(fix(9 * 60_000), NOW, "km")).toMatchObject({ current: false, age: "9 min ago", label: "You were here 9 min ago, within 10 m" });
  });
  it("a rough reading is an area, not a dot", () => {
    expect(myDot(fix(0, 900), NOW, "km")).toMatchObject({ rough: true, label: "You are somewhere within 900 m" });
  });
  it("nothing without a reading", () => expect(myDot(null, NOW)).toBeNull());
});

it("a ring lies its own distance from the middle, all the way round", () => {
  const c = { lat: 27.78, lng: 86.72 };
  const pts = ring(c, 500, 12);
  expect(pts[0]).toEqual([expect.closeTo(pts[12][0], 9), expect.closeTo(pts[12][1], 9)]);
  for (const [lng, lat] of pts) expect(distanceM(c, { lat, lng })).toBeGreaterThan(485);
  for (const [lng, lat] of pts) expect(distanceM(c, { lat, lng })).toBeLessThan(515);
});

it("initials", () => {
  expect(initials("Asha Kulkarni")).toBe("AK");
  expect(initials(" Ravi ")).toBe("R");
  expect(initials("मीरा जोशी")).toBe("मज");
});
