import { afterEach, describe, expect, it } from "vitest";
import { dateStyle, forgetDateStyle } from "./dates";
import { dayView, firstEmptyDay, inWords, leaveCard, prepLines, shortClock, spanOf, todayView } from "./homeTrip";
import type { Booking, ChecklistItem, Stop, Trip } from "./types";

const stop = (id: string, time: string, o: Partial<Stop> = {}) => ({ id, time, place: id, note: "", done: false, ...o }) as Stop;
const at = (lat: number, lng = 83) => ({ coords: { lat, lng } });
const trip = (...days: Stop[][]) => ({ startDate: "2026-12-28", days: days.map((stops) => ({ title: "", stops })) }) as unknown as Trip;
const now = (h: number, m = 0) => new Date(2026, 11, 28, h, m);
/** No-break spaces read like plain ones here */
const plain = (s: string | undefined) => s?.replace(/\u00a0/g, " ");

afterEach(forgetDateStyle);

describe("today on Home", () => {
  // About 11 km apart in a straight line
  const day = [stop("lunch", "13:00", at(25.4)), stop("boat", "05:30", { ...at(25.3), done: true }), stop("temple", "09:00", at(25.4))];

  it("puts the stops in order and says how far the next one is from the one before it", () => {
    const t = todayView(trip(day, []), now(8, 20))!;
    expect(t.stops.map((s) => s.id)).toEqual(["boat", "temple", "lunch"]);
    expect([t.at.stop?.id, t.index, t.done, t.day]).toEqual(["temple", 1, 1, 1]);
    expect(t.leg?.km).toBeGreaterThan(10);
    expect(t.route?.km).toBeGreaterThan(10);
  });
  it("leaves the distance out rather than guess: the first stop, no pin, or a pin that can't be right", () => {
    expect(todayView(trip([stop("temple", "09:00", at(25.4))]), now(8))!.leg).toBeNull();
    expect(todayView(trip([stop("boat", "05:30", { done: true }), stop("temple", "09:00", at(25.4))]), now(8))!.leg).toBeNull();
    const wrong = todayView(trip([stop("boat", "05:30", { ...at(25.3), done: true }), stop("temple", "06:30", at(45))]), now(6))!;
    expect(wrong.leg).toBeNull();
    expect(dayView(trip([stop("a", "09:00"), stop("b", "10:00")]), 1).route).toBeNull();
  });
  it("has nothing for a trip that is not live", () => {
    expect(todayView(trip(day), new Date(2026, 11, 20))).toBeNull();
  });
  it("counts what is left once every stop is ticked", () => {
    const t = todayView(trip([stop("a", "05:30", { done: true })], [stop("fort", "09:30")]), now(20))!;
    expect([t.at.stop, t.index, t.done, t.at.tomorrow?.id]).toEqual([null, -1, 1, "fort"]);
  });
});

describe("the step for the next trip", () => {
  it("is the first day with nothing on it", () => {
    expect(firstEmptyDay(trip([stop("a", "09:00")], [], []))).toEqual({ day: 2, blank: false });
    expect(firstEmptyDay(trip([], []))).toEqual({ day: 1, blank: true });
    expect(firstEmptyDay(trip([stop("a", "09:00")]))).toBeNull();
  });
});

describe("when to leave", () => {
  const boat = stop("boat", "05:30", { ...at(25.3), done: true });
  it("is counted back from the planned time with the drive", () => {
    const c = leaveCard(trip([boat, stop("temple", "09:00", at(25.4))]), now(8))!;
    expect(c.title).toMatch(/^Leave by 8:\d\d AM$/);
    expect(plain(c.when)).toBe("at 9:00 AM");
    expect(c.late).toBe(false);
  });
  it("goes by the closing time once the planned time can't be made, and then says how late it is", () => {
    const shut = leaveCard(trip([boat, stop("temple", "09:00", { ...at(25.4), closesAt: "11:00" })]), now(8, 58))!;
    expect(plain(shut.when)).toBe("closes at 11:00 AM");
    const late = leaveCard(trip([boat, stop("temple", "09:00", at(25.4))]), now(8, 58))!;
    expect(late.title).toBe("Leave now");
    expect(late.when).toMatch(/^you arrive around .+ late$/);
  });
  it("says nothing without a known way there, before the first stop, or hours ahead", () => {
    expect(leaveCard(trip([boat, stop("temple", "09:00")]), now(8))).toBeNull();
    expect(leaveCard(trip([stop("temple", "09:00", at(25.4))]), now(8))).toBeNull();
    expect(leaveCard(trip([boat, stop("dinner", "20:00", at(25.4))]), now(8))).toBeNull();
  });
});

describe("words", () => {
  it("counts down in hours and minutes", () => {
    expect([0, 40, 60, 280].map(inWords)).toEqual(["now", "in 40 min", "in 1 h", "in 4 h 40 min"]);
  });
  it("drops AM and PM from the row of dots, and keeps a 24 hour clock as it is", () => {
    expect(shortClock("13:30")).toBe(dateStyle().h24 ? "13:30" : "1:30");
  });
  it("adds the year to a trip from an earlier one only", () => {
    expect(spanOf(trip([]), now(8))).not.toContain("2026");
    expect(spanOf(trip([]), new Date(2027, 3, 1))).toMatch(/, 2026$/);
  });
});

describe("before you go", () => {
  const b = (id: string, tag: Booking["tag"], status: Booking["status"]) => ({ id, title: id, tag, status, booked: status === "booked", createdAt: 1 }) as Booking;
  const c = (id: string, done: boolean) => ({ id, text: id, done, createdAt: 1 }) as ChecklistItem;
  it("lists what is open first: urgent, other bookings, the checklist, then the optional ones", () => {
    const lines = prepLines([b("guide", "Optional", "open"), b("train", "Book Early", "booked"), b("ferry", "Book Early", "progress"), b("darshan", "Urgent", "open")], [c("shoes", false), c("id", true)]);
    expect(lines.map((l) => l.id)).toEqual(["darshan", "ferry", "shoes", "guide", "train", "id"]);
    expect(lines.filter((l) => l.done).length).toBe(2);
    expect(lines[0]).toMatchObject({ kind: "booking", urgent: true });
  });
});
