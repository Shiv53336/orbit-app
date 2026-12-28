import { afterEach, describe, expect, it } from "vitest";
import { dateStyle, stopStatuses, todayIndex, tripPhase } from "./dates";
import { liveStop } from "./liveStop";
import { leavesAtMs } from "./location/meetingPoint";
import { anchorOf, clockIn, setZoneLookup, tripClock, tripMinutes, zoneOfDay } from "./tripClock";
import type { Day, Stop, Trip } from "./types";

const PUNE = { lat: 18.52, lng: 73.85 };
const DUBAI = { lat: 25.2, lng: 55.27 };
const LONDON = { lat: 51.5, lng: -0.12 };
// A stand-in for the table of zones: by longitude, enough for these three places
const zones = (c: { lat: number; lng: number }) => (c.lng > 70 ? "Asia/Kolkata" : c.lng > 50 ? "Asia/Dubai" : "Europe/London");
const stop = (id: string, time: string, coords?: { lat: number; lng: number }): Stop => ({ id, time, place: id, note: "", ...(coords ? { coords } : {}) });
const day = (...stops: Stop[]): Day => ({ title: "", stops });
const hm = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

afterEach(() => setZoneLookup(null));

describe("the clock where the trip is", () => {
  // 10 Jan 2027, 20:00 in London = 11 Jan 01:30 in India = 11 Jan 00:00 in Dubai
  const moment = new Date("2027-01-10T20:00:00Z");
  const india = { startDate: "2027-01-10", days: [day(stop("fort", "09:00", PUNE), stop("dinner", "20:00", PUNE)), day(stop("temple", "01:00", PUNE), stop("lake", "10:00", PUNE))] } as unknown as Trip;

  it("reads the wall clock of a zone, whatever zone the phone is in", () => {
    expect(hm(clockIn("Asia/Kolkata", moment))).toBe("2027-01-11 01:30");
    expect(hm(clockIn("Asia/Dubai", moment))).toBe("2027-01-11 00:00");
    expect(hm(clockIn("Europe/London", moment))).toBe("2027-01-10 20:00");
    expect(clockIn(null, moment)).toBe(moment);
    expect(clockIn("Not/AZone", moment)).toBe(moment);
  });

  it("the live day and the stop that is on are the trip's, for someone watching from another country", () => {
    setZoneLookup(zones);
    // In India it is already day 2, half past one at night: the 01:00 temple is on, whatever the viewer's clock says
    expect(hm(tripClock(india, moment))).toBe("2027-01-11 01:30");
    expect(todayIndex(india, moment)).toBe(2);
    expect(tripPhase(india, moment)).toEqual({ phase: "live", day: 2 });
    expect(tripMinutes(india, moment)).toBe(90);
    expect(stopStatuses(india, 2, india.days[1], moment)).toEqual(["now", "upcoming"]);
    expect(liveStop(india, moment)?.stop?.id).toBe("temple");
  });

  it("a trip through several zones follows the zone of the day", () => {
    setZoneLookup(zones);
    const hop = { startDate: "2027-01-10", days: [day(stop("pune", "09:00", PUNE)), day(stop("dubai", "09:00", DUBAI)), day(stop("london", "09:00", LONDON))] } as unknown as Trip;
    expect(zoneOfDay(hop.days, 0)).toBe("Asia/Kolkata");
    expect(zoneOfDay(hop.days, 1)).toBe("Asia/Dubai");
    // Day 2 by the starting zone's date, so the time of day is Dubai's
    expect(hm(tripClock(hop, moment))).toBe("2027-01-11 00:00");
    // A day with no pin takes the place the group was last
    const gap = [day(stop("pune", "09:00", PUNE)), day(stop("free", "09:00")), day(stop("london", "09:00", LONDON))];
    expect(anchorOf(gap, 1)).toEqual(PUNE);
    expect(anchorOf([day(stop("free", "09:00")), day(stop("london", "09:00", LONDON))], 0)).toEqual(LONDON);
  });

  it("with no pinned stop, or before the table of zones is in, the phone's own clock is used as before", () => {
    expect(tripClock(india, moment)).toBe(moment);
    setZoneLookup(zones);
    const bare = { startDate: "2027-01-10", days: [day(stop("somewhere", "09:00"))] } as unknown as Trip;
    expect(tripClock(bare, moment)).toBe(moment);
    expect(tripClock({ startDate: "2027-01-10" }, moment)).toBe(moment);
  });

  it("a meeting time is the trip's own: the moment is the same from any phone", () => {
    setZoneLookup(zones);
    const trip = { startDate: "2027-01-10", days: [day(stop("fort", "09:00", PUNE))] } as unknown as Trip;
    // 10:00 in India on 10 Jan is 04:30 UTC
    expect(new Date(leavesAtMs(trip, { day: 1, leavesAt: "10:00" })!).toISOString()).toBe("2027-01-10T04:30:00.000Z");
  });
});

describe("dates and times the way the phone writes them", () => {
  it("day before month and a 24-hour clock where the phone uses them; names stay English", () => {
    expect(dateStyle("en-US")).toEqual({ locale: "en-US", h24: false });
    expect(dateStyle("en-IN")).toEqual({ locale: "en-GB", h24: false });
    expect(dateStyle("en-GB")).toEqual({ locale: "en-GB", h24: true });
    expect(dateStyle("de-DE")).toEqual({ locale: "en-GB", h24: true });
    expect(dateStyle(undefined)).toEqual({ locale: "en-US", h24: false });
  });
});
