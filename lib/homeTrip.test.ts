import { afterEach, describe, expect, it } from "vitest";
import { dateStyle, forgetDateStyle } from "./dates";
import { asksEarlier, dayView, firstEmptyDay, inWords, prepLines, shortClock, spanOf, todayView } from "./homeTrip";
import type { Booking, ChecklistItem, Stop, Trip } from "./types";

const stop = (id: string, time: string, o: Partial<Stop> = {}) => ({ id, time, place: id, note: "", done: false, ...o }) as Stop;
const at = (lat: number, lng = 83) => ({ coords: { lat, lng } });
const trip = (...days: Stop[][]) => ({ startDate: "2026-12-28", days: days.map((stops) => ({ title: "", stops })) }) as unknown as Trip;
const now = (h: number, m = 0) => new Date(2026, 11, 28, h, m);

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

describe("a stop that asks for an earlier time in its own words", () => {
  const due = 11 * 60 + 15;
  const asks = (note: string, o: Partial<Stop> = {}) => asksEarlier(stop("train", "11:15", { note, ...o }), due);
  it("reads times and \"early\" in the note, its English copy and the tags", () => {
    expect(asks("Reach the station by 10:45 AM")).toBe(true);
    expect(asks("Be there at 10.45am")).toBe(true);
    expect(asks("Gates at 10:30")).toBe(true);
    expect(asks("Reach 45 min early for seats")).toBe(true);
    expect(asks("Come 2 hours before")).toBe(true);
    expect(asks("", { chips: [{ text: "Report 10 AM", tone: "amber" }] })).toBe(true);
    expect(asks("स्टेशन", { noteEn: "At the station by 10:45 AM" })).toBe(true);
  });
  it("leaves other words, later times and distances alone", () => {
    for (const note of ["Phones not allowed inside", "Museum shuts at 5:00 PM", "Coach C4, seats 21 to 24", "Arrives 7:05 PM", ""]) expect(asks(note)).toBe(false);
  });
  it("keeps a booked time that comes before the place closes", () => {
    expect(asksEarlier(stop("lunch", "13:00", { fixedTime: true }), 15 * 60)).toBe(true);
    expect(asksEarlier(stop("lunch", "13:00", { fixedTime: true }), 13 * 60)).toBe(false);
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
