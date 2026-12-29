import { describe, expect, it } from "vitest";
import { dayRoute } from "./geo";
import { sampleTrip } from "./sampleTrip";
import { stopArt } from "./stopArt";

describe("the sample trip", () => {
  const trip = sampleTrip(new Date(2026, 11, 29));
  it("has stops in order, with a picture and a believable way between them", () => {
    for (const d of trip.days) {
      expect([...d.stops].sort((a, b) => a.time.localeCompare(b.time))).toEqual(d.stops);
      expect(d.stops.map((s) => stopArt(s, trip.destinations![0].coords)).filter((a) => !a)).toEqual([]);
      expect(dayRoute(d.stops).legs.some((l) => !l || l.suspect)).toBe(false);
    }
  });
  it("starts on a Friday that is still to come", () => {
    expect(trip.startDate).toBe("2027-01-01");
  });
});
