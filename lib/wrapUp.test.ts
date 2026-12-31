import { describe, expect, it } from "vitest";
import { wrapUp } from "./wrapUp";

const kyoto = { days: 6, stops: 14, photos: 32, owed: [], owe: [], open: false, spent: true, seen: false };

describe("the card for a trip that has just ended", () => {
  it("opens with the trip and its video, and has the money second", () => {
    expect(wrapUp({ ...kyoto, owe: ["¥15,040"], open: true })).toEqual({ trip: "6 days, 14 stops, 32 photos.", money: "You owe ¥15,040.", steps: ["video", "settle"] });
  });
  it("leads with the money once the video was opened, then with the next trip", () => {
    expect(wrapUp({ ...kyoto, owed: ["₹200", "€5", "$9"], open: true, seen: true })).toMatchObject({ money: "You're owed ₹200, €5 and $9.", steps: ["settle"] });
    expect(wrapUp({ ...kyoto, seen: true }).steps).toEqual(["next"]);
  });
  it("says who is settled, and nothing about money nobody spent", () => {
    expect(wrapUp(kyoto).money).toBe("All settled.");
    expect(wrapUp({ ...kyoto, open: true }).money).toBe("You're settled.");
    expect(wrapUp({ ...kyoto, spent: false }).money).toBe("");
  });
  it("offers no video of a trip without stops, and counts no zeros", () => {
    expect(wrapUp({ ...kyoto, days: 1, stops: 0, photos: 1 })).toMatchObject({ trip: "1 day, 1 photo.", steps: ["next"] });
  });
});
