import { describe, expect, it } from "vitest";
import { nudgeTime, suggestTime } from "./stopTime";
import type { Stop } from "./types";

const stop = (time: string, extra: Partial<Stop> = {}): Stop => ({ id: time, time, place: `Stop ${time}`, note: "", ...extra });

describe("time for a new stop", () => {
  it("starts an empty day at 9", () => {
    expect(suggestTime([]).time).toBe("09:00");
  });
  it("follows the day's last stop by about an hour", () => {
    expect(suggestTime([stop("08:30"), stop("13:30")]).time).toBe("14:30");
    expect(suggestTime([stop("13:40")]).time).toBe("14:45"); // rounded up to 15 minutes
  });
  it("adds the drive when both places are on the map", () => {
    const last = stop("13:30", { coords: { lat: 13.75, lng: 79.7 } });
    const s = suggestTime([last], { lat: 13.65, lng: 79.42 });
    expect(s.driveMin).toBeGreaterThan(0);
    expect(s.time > "14:30").toBe(true);
  });
  it("is never in the past on the day itself", () => {
    expect(suggestTime([stop("08:00")], null, 16 * 60 + 5).time).toBe("16:15");
  });
  it("nudges within the day", () => {
    expect(nudgeTime("10:00", 15)).toBe("10:15");
    expect(nudgeTime("00:10", -15)).toBe("00:00");
    expect(nudgeTime("23:40", 30)).toBe("23:45");
  });
});
