import { describe, expect, it } from "vitest";
import { getTripUI, patchTripUI, saveScroll, savedScroll } from "./ui-state";
import { landing, placeIn } from "./planScroll";

describe("switching between Days, Map and Notes", () => {
  it("keeps the switch where it is when the page is far down the days", () => {
    expect(landing(1240, 430, null)).toBe(430);
  });

  it("goes back to the place in Days it was left at", () => {
    const place = placeIn(1240, 430);
    expect(landing(430, 430, place)).toBe(1240);
  });

  it("goes back to the same day when the ticket above has another height by then", () => {
    expect(landing(400, 400, placeIn(1240, 430))).toBe(1210);
  });

  it("stays put when neither view was scrolled past its top", () => {
    expect(placeIn(0, 430)).toBeNull();
    expect(placeIn(430.4, 430)).toBeNull();
    expect(landing(120, 430, null)).toBeNull();
    expect(landing(430, 430, null)).toBeNull();
  });

  it("starts with no days opened by hand", () => {
    expect(getTripUI("t").openDays).toBeNull();
    patchTripUI("t", { openDays: [2] });
    expect(getTripUI("t").openDays).toEqual([2]);
    saveScroll("t", "itinerary", 9);
    expect(savedScroll("t", "itinerary")).toBe(9);
  });
});
