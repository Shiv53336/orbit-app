import { describe, expect, it } from "vitest";
import { dayForTimestamp, fmtTime, fmtTripRange, sortStops, stopStatuses, tripPhase } from "./dates";
import type { Day } from "./types";

const trip = { startDate: "2026-11-27", days: Array.from({ length: 10 }, () => ({ title: "", stops: [] })) as Day[] };
const at = (iso: string) => new Date(iso);

describe("tripPhase", () => {
  it("knows when a trip is upcoming, live and done", () => {
    expect(tripPhase(trip, at("2026-11-20T10:00"))).toEqual({ phase: "upcoming", inDays: 7 });
    expect(tripPhase(trip, at("2026-11-29T21:42"))).toEqual({ phase: "live", day: 3 });
    expect(tripPhase(trip, at("2026-12-06T23:59"))).toEqual({ phase: "live", day: 10 });
    expect(tripPhase(trip, at("2026-12-08T09:00"))).toEqual({ phase: "done", daysAgo: 2 });
  });
});

describe("dayForTimestamp (EXIF auto-sort)", () => {
  it("maps capture time onto the right day", () => {
    expect(dayForTimestamp(trip, at("2026-11-27T00:05").getTime())).toBe(1);
    expect(dayForTimestamp(trip, at("2026-11-29T11:20").getTime())).toBe(3);
  });
  it("returns null outside the trip so the photo lands in Needs Tagging", () => {
    expect(dayForTimestamp(trip, at("2026-11-26T23:59").getTime())).toBeNull();
    expect(dayForTimestamp(trip, at("2026-12-07T08:00").getTime())).toBeNull();
  });
});

describe("stopStatuses", () => {
  const day3: Day = {
    title: "Atal Tunnel → Jispa",
    stops: sortStops([
      { id: "c", time: "16:30", place: "Jispa Camp", note: "", docId: null },
      { id: "a", time: "08:30", place: "Atal Tunnel", note: "", docId: null },
      { id: "b", time: "11:45", place: "Sissu", note: "", docId: null },
    ]),
  };

  it("derives completed / now / upcoming from the clock", () => {
    expect(day3.stops.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(stopStatuses(trip, 3, day3, at("2026-11-29T12:00"))).toEqual(["completed", "now", "upcoming"]);
    expect(stopStatuses(trip, 3, day3, at("2026-11-29T07:00"))).toEqual(["upcoming", "upcoming", "upcoming"]);
    expect(stopStatuses(trip, 3, day3, at("2026-11-29T21:42"))).toEqual(["completed", "completed", "now"]);
  });

  it("past days are completed, future days upcoming", () => {
    expect(stopStatuses(trip, 3, day3, at("2026-12-01T09:00"))).toEqual(["completed", "completed", "completed"]);
    expect(stopStatuses(trip, 3, day3, at("2026-11-28T09:00"))).toEqual(["upcoming", "upcoming", "upcoming"]);
  });
});

describe("formatting", () => {
  it("formats times and ranges like the prototype", () => {
    expect(fmtTime("08:30")).toBe("08:30 AM");
    expect(fmtTime("16:30")).toBe("04:30 PM");
    expect(fmtTime("00:15")).toBe("12:15 AM");
    expect(fmtTripRange(trip)).toBe("Nov 27 – Dec 6 • 10 Days");
  });
});
