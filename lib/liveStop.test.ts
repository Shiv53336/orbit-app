import { describe, expect, it } from "vitest";
import { guessCategory } from "./expenseGuess";
import { liveStop } from "./liveStop";
import type { Stop, Trip } from "./types";

const stop = (id: string, time: string, done = false) => ({ id, time, place: id, note: "", done }) as unknown as Stop;
const trip = (one: Stop[], two: Stop[] = []) => ({ startDate: "2026-12-25", days: [{ title: "", stops: one }, { title: "", stops: two }] }) as unknown as Trip;
const at = (h: number, m = 0) => new Date(2026, 11, 25, h, m);

describe("liveStop", () => {
  it("shows the stop the group is at, not only the next one", () => {
    const l = liveStop(trip([stop("darshan", "08:30"), stop("checkin", "20:30")]), at(23));
    expect([l?.stop?.id, l?.here]).toEqual(["checkin", true]);
  });
  it("moves to the next stop once the current one is ticked", () => {
    const l = liveStop(trip([stop("darshan", "08:30", true), stop("checkin", "20:30")]), at(10));
    expect([l?.stop?.id, l?.here]).toEqual(["checkin", false]);
  });
  it("has nothing left only when the last stop is ticked, and names tomorrow's first", () => {
    const l = liveStop(trip([stop("checkin", "20:30", true)], [stop("late", "12:00"), stop("leave", "07:00")]), at(22));
    expect([l?.stop, l?.count, l?.tomorrow?.id]).toEqual([null, 1, "leave"]);
  });
  it("tells a free day from a finished one, and is null before the trip", () => {
    expect(liveStop(trip([]), at(9))?.count).toBe(0);
    expect(liveStop(trip([]), new Date(2026, 11, 1))).toBeNull();
  });
});

describe("guessCategory", () => {
  it("reads the usual words", () => {
    expect(["Petrol", "Auto to station", "Dinner at dhaba", "Hotel room", "Museum tickets", "Gifts", "Carpet"].map(guessCategory)).toEqual(["Fuel & FASTag", "Car/Parking", "Food", "Stay", "Tickets", null, null]);
  });
});
