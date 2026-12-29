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
  it("offers the stops still open once the last one is ticked, to someone who can tick them", () => {
    const day = trip([stop("caves", "08:00"), stop("temple", "12:00"), stop("hotel", "18:00", true)]);
    const l = liveStop(day, at(19), true);
    expect([l?.stop?.id, l?.here, l?.earlier]).toEqual(["caves", false, true]);
    expect([liveStop(day, at(19), false)?.stop, liveStop(day, at(19))?.stop]).toEqual([null, null]);
    expect(liveStop(trip([stop("caves", "08:00"), stop("temple", "12:00")]), at(9), true)?.earlier).toBe(false);
  });
  it("leaves a place that has closed behind, for someone who can't tick it", () => {
    const shut = { ...stop("museum", "09:00"), closesAt: "11:00" } as Stop;
    const l = (h: number, canEdit?: boolean, ...more: Stop[]) => liveStop(trip([shut, ...more]), at(h), canEdit)?.stop?.id ?? null;
    expect([l(10, false), l(15, false), l(15, false, stop("dinner", "20:00"))]).toEqual(["museum", null, "dinner"]);
    expect([l(15, true), l(15)]).toEqual(["museum", "museum"]);
  });
  it("tells a free day from a finished one, and is null before the trip", () => {
    expect(liveStop(trip([]), at(9))?.count).toBe(0);
    expect(liveStop(trip([]), new Date(2026, 11, 1))).toBeNull();
  });
});

describe("guessCategory", () => {
  it("reads the usual words", () => {
    expect(["Petrol", "Auto to station", "Dinner at dhaba", "Hotel room", "Museum tickets", "Gifts", "Carpet"].map(guessCategory)).toEqual(["Fuel & FASTag", "Travel", "Food", "Stay", "Tickets", "Shopping", null]);
  });
});
