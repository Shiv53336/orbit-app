import { describe, expect, it } from "vitest";
import { alongLine, altitudeFromText, climbOf, hikeSeconds, metresBetween, packProfile, thinProfile, unpackProfile } from "./estimate";

const HOUR = 3600;

describe("straight-line distance", () => {
  it("is about 111 km for one degree of latitude", () => {
    expect(metresBetween({ lat: 27, lng: 86 }, { lat: 28, lng: 86 })).toBeGreaterThan(111_000);
    expect(metresBetween({ lat: 27, lng: 86 }, { lat: 28, lng: 86 })).toBeLessThan(111_400);
    expect(alongLine([{ lat: 27, lng: 86 }, { lat: 27, lng: 86 }, { lat: 27.001, lng: 86 }]).map(Math.round)).toEqual([0, 0, 111]);
  });
});

describe("climb from a height profile", () => {
  it("adds up the ups and the downs", () => {
    const profile = [2610, 2700, 2650, 2900, 3440].map((height, i) => ({ at: i * 2500, height }));
    expect(climbOf(profile)).toEqual({ climb: 90 + 250 + 540, descent: 50 });
  });

  it("ignores wobble of a few metres, so a flat path does not climb", () => {
    const flat = Array.from({ length: 200 }, (_, i) => ({ at: i * 30, height: 800 + (i % 2 ? 3 : 0) }));
    expect(climbOf(flat)).toEqual({ climb: 0, descent: 0 });
  });
});

describe("how long a trek takes (Naismith's rule with Langmuir's corrections)", () => {
  it("is 4 km an hour on the flat", () => {
    expect(hikeSeconds({ metres: 8000 })).toBe(2 * HOUR);
  });

  it("adds an hour for every 600 m climbed", () => {
    expect(hikeSeconds({ metres: 8000, climb: 600 })).toBe(3 * HOUR);
    // Phakding to Namche Bazaar: 11 km and 830 m up
    expect(Math.round(hikeSeconds({ metres: 11_000, climb: 830 }) / 60)).toBe(248);
  });

  it("takes 10 minutes off for every 300 m down a gentle slope", () => {
    // 600 m down over 4 km is about 8.5 degrees
    expect(hikeSeconds({ metres: 4000, descent: 600 })).toBe(HOUR - 20 * 60);
  });

  it("adds 10 minutes for every 300 m down a steep slope", () => {
    // 600 m down over 2 km is about 16.7 degrees
    expect(hikeSeconds({ metres: 2000, descent: 600 })).toBe(HOUR / 2 + 20 * 60);
  });

  it("does not count a descent flatter than 5 degrees", () => {
    expect(hikeSeconds({ metres: 8000, descent: 300 })).toBe(2 * HOUR);
  });

  it("reads climb and each descent's slope from a profile", () => {
    // up 600 m over 4 km, then a steep 300 m down over 1 km
    const profile = [
      { at: 0, height: 1000 },
      { at: 2000, height: 1300 },
      { at: 4000, height: 1600 },
      { at: 4500, height: 1450 },
      { at: 5000, height: 1300 },
    ];
    expect(hikeSeconds({ metres: 5000, profile })).toBe(1.25 * HOUR + HOUR + 10 * 60);
  });

  it("never makes a long way down quicker than two thirds of its flat time", () => {
    expect(hikeSeconds({ metres: 3000, descent: 630 })).toBe(Math.round(0.75 * HOUR * (2 / 3)));
  });
});

describe("altitude written next to a place", () => {
  it("reads the ways organisers write it", () => {
    expect(altitudeFromText("Namche Bazaar (3,440m)")).toBe(3440);
    expect(altitudeFromText("Fly to Lukla (2,860 m)")).toBe(2860);
    expect(altitudeFromText("Gorak Shep (5164 m asl)")).toBe(5164);
    expect(altitudeFromText("Base camp, altitude 5364 m")).toBe(5364);
    expect(altitudeFromText("Kedarnath (11,755 ft)")).toBe(3583);
  });

  it("does not take a distance or a time for an altitude", () => {
    expect(altitudeFromText("Tea house, 500 m from the gate")).toBeNull();
    expect(altitudeFromText("Viewpoint (500 m walk)")).toBeNull();
    expect(altitudeFromText("Trek to Phakding – 3 to 4 hr, 8 km")).toBeNull();
    expect(altitudeFromText("")).toBeNull();
    expect(altitudeFromText(undefined)).toBeNull();
  });
});

describe("a profile saved with the trip", () => {
  it("packs to short text and back", () => {
    const profile = [
      { at: 0, height: 2610.4 },
      { at: 350.2, height: 2640 },
      { at: 11000, height: 3440 },
    ];
    expect(packProfile(profile)).toBe("0,2610;350,2640;11000,3440");
    expect(unpackProfile("0,2610;350,2640;11000,3440")).toEqual([
      { at: 0, height: 2610 },
      { at: 350, height: 2640 },
      { at: 11000, height: 3440 },
    ]);
    expect(unpackProfile("")).toEqual([]);
    expect(unpackProfile(undefined)).toEqual([]);
  });

  it("keeps at most 48 samples, with both ends", () => {
    const long = Array.from({ length: 500 }, (_, i) => ({ at: i * 20, height: 1000 + i }));
    const thin = thinProfile(long);
    expect(thin).toHaveLength(48);
    expect(thin[0]).toEqual(long[0]);
    expect(thin[47]).toEqual(long[499]);
    expect(packProfile(long).length).toBeLessThan(600);
  });
});
