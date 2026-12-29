import { describe, expect, it } from "vitest";
import { lateChoices, latePlan, laterPoints, lateSoFar } from "./lateDay";
import type { MeetingPoint, Stop } from "./types";

const S = (id: string, time: string, over: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...over }) as Stop;
const at = (h: number, m = 0) => h * 60 + m;
const day = [S("bus", "10:00"), S("darshan", "12:00"), S("lunch", "15:00", { closesAt: "15:30" }), S("back", "18:30")];

describe("running late", () => {
  it("before the first stop everything moves", () => {
    const p = latePlan(day, 30, at(9, 10))!;
    expect(p.at).toBeNull();
    expect(p.moved.map((x) => [x.stop.id, x.time])).toEqual([
      ["bus", "10:30"],
      ["darshan", "12:30"],
      ["lunch", "15:30"],
      ["back", "19:00"],
    ]);
    expect(p.checks.find((c) => c.stop.id === "lunch")?.buffer).toBe(0);
  });
  it("never gives a time that has passed: the stop the group is at keeps its own", () => {
    const p = latePlan(day, 30, at(10, 47))!;
    expect(p.at?.id).toBe("bus");
    expect(p.moved.map((x) => [x.stop.id, x.time])).toEqual([
      ["darshan", "12:30"],
      ["lunch", "15:30"],
      ["back", "19:00"],
    ]);
    // Late enough for the bus to be still to come
    expect(latePlan(day, 60, at(10, 47))!.moved[0]).toMatchObject({ stop: { id: "bus" }, time: "11:00" });
    // An earlier stop nobody ticked is behind the group once a later one has begun
    expect(latePlan(day, 180, at(12, 30))!.moved.map((x) => x.stop.id)).toEqual(["darshan", "lunch", "back"]);
  });
  it("offers how late it really is, and only what can be", () => {
    expect(lateChoices(day, 0, at(9, 10))).toEqual([15, 30, 60]);
    // 15 minutes would be a time the group can no longer make
    expect(lateChoices(day, 20, at(9, 10))).toEqual([20, 30, 60]);
    // 47 minutes after the bus: 50 is the delay that puts it in the future again
    expect(lateChoices(day, 0, at(10, 47))).toEqual([15, 30, 50, 60]);
    expect(lateChoices(day, 25, at(10, 47))).toEqual([25, 30, 50, 60]);
    expect(lateChoices(day, 0, at(11, 55))).toEqual([15, 30, 60]);
  });
  it("at the end of the day nothing lands in the past or before its own time", () => {
    const night = [S("a", "22:30"), S("b", "23:20"), S("c", "23:50")];
    expect(latePlan(night, 60, at(22, 20))!.moved.map((x) => x.time)).toEqual(["23:30", "23:50", "23:55"]);
    expect(latePlan(night, 60, at(23, 56))).toBeNull();
    expect(lateChoices(night, 0, at(23, 56))).toEqual([]);
    expect(latePlan([S("x", "09:00", { done: true })], 30, at(10))).toBeNull();
    expect(lateChoices([], 0, at(10))).toEqual([]);
  });
  it("30 and 30 is an hour, on that day only", () => {
    const shift = { by: "o", day: 2, minutes: 30, stops: 3, at: 1 };
    expect(lateSoFar({}, 2)).toBe(0);
    // Saved by an app that only knows the last one
    expect(lateSoFar({ lastShift: shift }, 2)).toBe(30);
    expect(lateSoFar({ lastShift: { ...shift, total: 60 } }, 2)).toBe(60);
    expect(lateSoFar({ lastShift: { ...shift, total: 60 } }, 3)).toBe(0);
  });
  it("moves the meeting points that are still ahead", () => {
    const P = (id: string, d: number, leavesAt?: string) => ({ id, day: d, name: id, coords: { lat: 1, lng: 1 }, by: "o", at: 1, ...(leavesAt ? { leavesAt } : {}) }) as MeetingPoint;
    expect(laterPoints([P("gone", 2, "09:45"), P("gate", 2, "18:30"), P("any", 2), P("other", 3, "18:30"), P("last", 2, "23:58")], 2, 30, at(10))).toEqual({ gate: "19:00" });
    expect(laterPoints(undefined, 2, 30, 0)).toEqual({});
  });
});
