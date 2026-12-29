import { describe, expect, it } from "vitest";
import { fmtDateTime, dayForTimestamp, dayProgress, fmtDateRange, fmtSpan, fmtTime, fmtTripRange, nextLongWeekend, sortStops, spanDays, stopStatuses, tripEndISO, tripPhase, tripStatusText } from "./dates";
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
  it("writes the time after a date as everywhere else, with no zero in front", () => {
    expect(fmtDateTime(new Date(2026, 11, 29, 4, 30).getTime())).toMatch(/, 4:30 AM$/);
  });

  it("formats times and ranges like the prototype", () => {
    expect(fmtTime("08:30")).toBe("8:30 AM");
    expect(fmtTime("16:30")).toBe("4:30 PM");
    expect(fmtTime("00:15")).toBe("12:15 AM");
    expect(fmtTripRange(trip)).toBe("Nov 27 – Dec 6 · 10 days");
  });
});

describe("trip date ranges", () => {
  it("counts both ends of a range", () => {
    expect(spanDays("2026-12-13", "2026-12-16")).toBe(4);
    expect(spanDays("2026-12-13", "2026-12-13")).toBe(1);
    expect(spanDays("2026-12-30", "2027-01-02")).toBe(4);
  });

  it("finds the last day of a trip", () => {
    expect(tripEndISO({ startDate: "2027-02-25", days: Array.from({ length: 7 }, () => ({ title: "", stops: [] })) })).toBe("2027-03-03");
    expect(tripEndISO({ startDate: "2027-02-25", days: [] })).toBe("2027-02-25");
  });

  it("writes a range with and without the year", () => {
    expect(fmtDateRange("2026-12-13", "2026-12-16")).toBe("Dec 13 – Dec 16");
    expect(fmtDateRange("2026-12-13", "2026-12-16", true)).toBe("Dec 13 – Dec 16, 2026");
    expect(fmtDateRange("2026-12-30", "2027-01-02", true)).toBe("Dec 30, 2026 – Jan 2, 2027");
    expect(fmtDateRange("2026-12-13", "2026-12-13", true)).toBe("Dec 13, 2026");
  });
});

describe("nextLongWeekend", () => {
  it("suggests the coming Friday to Monday", () => {
    expect(nextLongWeekend(at("2026-12-07T17:44"))).toEqual({ start: "2026-12-11", end: "2026-12-14" }); // Monday
    expect(nextLongWeekend(at("2026-12-10T09:00"))).toEqual({ start: "2026-12-11", end: "2026-12-14" }); // Thursday
    expect(nextLongWeekend(at("2026-12-12T09:00"))).toEqual({ start: "2026-12-18", end: "2026-12-21" }); // Saturday
  });
  it("skips to next week on a Friday, and crosses months and years", () => {
    expect(nextLongWeekend(at("2026-12-11T08:00"))).toEqual({ start: "2026-12-18", end: "2026-12-21" });
    expect(nextLongWeekend(at("2026-12-28T08:00"))).toEqual({ start: "2027-01-01", end: "2027-01-04" });
  });
});

describe("tripStatusText", () => {
  it("says where a trip stands in the same words everywhere", () => {
    const trip = { startDate: "2026-12-23", days: Array.from({ length: 9 }, () => ({ title: "", stops: [] })) };
    expect(tripStatusText(trip, at("2026-12-25T10:00"))).toBe("Live · Day 3 of 9");
    expect(tripStatusText(trip, at("2026-12-22T10:00"))).toBe("Starts tomorrow");
    expect(tripStatusText(trip, at("2026-12-16T10:00"))).toBe("Starts in 7 days");
    expect(tripStatusText(trip, at("2027-01-02T10:00"))).toBe("Trip done");
  });
});

describe("the words and bars on a trip's picture", () => {
  it("says a stretch of days in words", () => {
    // Tests have no phone to ask, so the US order
    expect(fmtSpan("2026-12-27", "2026-12-30")).toBe("December 27 to 30");
    expect(fmtSpan("2026-12-31", "2027-01-02")).toBe("Dec 31 to Jan 2");
    expect(fmtSpan("2026-12-27", "2026-12-27")).toBe("December 27");
  });

  it("fills a bar per day: past days whole, today by the stops ticked off", () => {
    const day = (...done: boolean[]) => ({ title: "", stops: done.map((d, i) => ({ id: `${i}`, time: "09:00", place: "x", note: "", done: d })) }) as Day;
    const t = { startDate: "2026-12-27", days: [day(false), day(true, false, false, false), day(true), day()] };
    expect(dayProgress(t, at("2026-12-28T10:00"))).toEqual([1, 0.25, 0, 0]);
    expect(dayProgress(t, at("2026-12-20T10:00"))).toEqual([0, 0, 0, 0]);
    expect(dayProgress(t, at("2027-01-05T10:00"))).toEqual([1, 1, 1, 1]);
  });
});
