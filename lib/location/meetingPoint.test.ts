import { describe, expect, it } from "vitest";
import { countdown, currentMeetingPoint, fmtWait, leavesAtMs, meetingFigures, meetingPointProblem, meetingPointsOn, withMeetingPoint, withoutMeetingPoint, type MeetingPoint } from "./meetingPoint";
import type { Trip } from "../types";

const GATE = { lat: 26.9239, lng: 75.8267 };
const north = (m: number) => ({ lat: GATE.lat + m / 111_320, lng: GATE.lng });
const trip = { startDate: "2027-01-11" };
const point = (over: Partial<MeetingPoint> = {}): MeetingPoint => ({ id: "p1", day: 2, name: "Gate 2 parking", coords: GATE, leavesAt: "17:30", by: "ravi", at: 1, ...over });
const at = (h: number, m: number, day = 12) => new Date(2027, 0, day, h, m, 20).getTime();

describe("a meeting point", () => {
  it("old trips have none, and nothing breaks", () => {
    const old = { startDate: "2027-01-11", days: [] } as unknown as Trip;
    expect(meetingPointsOn(old, 1)).toEqual([]);
    expect(currentMeetingPoint(old, new Date(at(10, 0)))).toBeNull();
  });
  it("needs a name and a place; the time is optional", () => {
    expect(meetingPointProblem(point())).toBeNull();
    expect(meetingPointProblem(point({ leavesAt: null }))).toBeNull();
    expect(meetingPointProblem(point({ name: " " }))).toBe("Give the meeting point a name");
    expect(meetingPointProblem(point({ coords: { lat: 200, lng: 0 } }))).toBe("Put the meeting point on the map");
    expect(meetingPointProblem(point({ leavesAt: "5pm" }))).toBe("Check the time the bus leaves");
  });
  it("is added, replaced by id and removed", () => {
    const one = withMeetingPoint(undefined, point());
    const two = withMeetingPoint(one, point({ id: "p2", leavesAt: "09:00" }));
    expect(withMeetingPoint(two, point({ name: "Gate 3" })).map((p) => p.name).sort()).toEqual(["Gate 2 parking", "Gate 3"]);
    expect(withoutMeetingPoint(two, "p1").map((p) => p.id)).toEqual(["p2"]);
  });
  it("the one to show is today's next to leave, for half an hour after its time", () => {
    const t = { ...trip, meetingPoints: [point(), point({ id: "p2", leavesAt: "09:00" }), point({ id: "p3", day: 3 })] };
    expect(meetingPointsOn(t, 2).map((p) => p.id)).toEqual(["p2", "p1"]);
    expect(currentMeetingPoint(t, new Date(at(8, 0)))?.id).toBe("p2");
    expect(currentMeetingPoint(t, new Date(at(9, 20)))?.id).toBe("p2");
    expect(currentMeetingPoint(t, new Date(at(9, 40)))?.id).toBe("p1");
    expect(currentMeetingPoint(t, new Date(at(18, 30)))).toBeNull();
    expect(currentMeetingPoint(t, new Date(at(8, 0, 13)))?.id).toBe("p3");
    expect(currentMeetingPoint({ ...trip, meetingPoints: [point({ leavesAt: null })] }, new Date(at(23, 0)))?.id).toBe("p1");
  });
});

describe("the countdown", () => {
  it("says when the bus leaves and how long that is from now", () => {
    expect(leavesAtMs(trip, point())).toBe(new Date(2027, 0, 12, 17, 30).getTime());
    expect(countdown(trip, point(), at(17, 5))).toMatchObject({ time: "5:30 PM", minutes: 24, line: "Bus leaves at 5:30 PM, in 24 min" });
    expect(countdown(trip, point(), at(15, 5))?.line).toBe("Bus leaves at 5:30 PM, in 2 h 24 min");
    expect(countdown(trip, point(), at(17, 28))?.line).toBe("Bus leaves at 5:30 PM, in 1 min");
  });
  it("in the last minute it says now, and afterwards how late", () => {
    expect(countdown(trip, point(), at(17, 29))?.line).toBe("Bus leaves at 5:30 PM, now");
    expect(countdown(trip, point(), at(17, 34))?.line).toBe("Bus was due to leave at 5:30 PM, 5 min ago");
  });
  it("other days, other vehicles, and no time at all", () => {
    expect(countdown(trip, point(), at(21, 0, 11))?.line).toBe("Bus leaves at 5:30 PM tomorrow");
    expect(countdown(trip, point(), at(9, 0, 13))?.line).toBe("Bus was due to leave at 5:30 PM yesterday");
    expect(countdown(trip, point(), at(17, 5), "Jeep")?.line).toBe("Jeep leaves at 5:30 PM, in 24 min");
    expect(countdown(trip, point({ leavesAt: null }), at(17, 5))).toBeNull();
    expect(fmtWait(120)).toBe("2 h");
  });
});

describe("the three figures for a traveller (worked out on their own phone)", () => {
  const fix = (m: number, accuracy = 12) => ({ ...north(m), accuracy, at: at(17, 5) });
  it("when it leaves, how long from now, and the walk", () => {
    expect(meetingFigures(trip, point(), fix(450), at(17, 5), "km")).toEqual({ leaves: "5:30 PM", fromNow: "24 min", walk: "9 min", distance: "450 m", late: false, line: "450 m away, about 9 min walk." });
  });
  it("warns when the walk is longer than the time left", () => {
    expect(meetingFigures(trip, point(), fix(1_500), at(17, 5), "km")).toMatchObject({ walk: "30 min", late: true });
  });
  it("without a reading, or with a rough one, it gives no walking time", () => {
    expect(meetingFigures(trip, point(), null, at(17, 5), "km")).toEqual({ leaves: "5:30 PM", fromNow: "24 min", walk: null, distance: null, late: false, line: null });
    expect(meetingFigures(trip, point(), fix(450, 900), at(17, 5), "km")).toMatchObject({ walk: null, distance: null, late: false });
  });
  it("after the bus was due, no 'from now'", () => {
    expect(meetingFigures(trip, point(), { ...fix(20), at: at(17, 40) }, at(17, 40), "km")).toMatchObject({ fromNow: null, late: false, line: "You're here." });
    // A reading from a while back says so
    expect(meetingFigures(trip, point(), fix(20), at(17, 40), "km").line).toBe("You're here. Position from 35 min ago.");
  });
});
