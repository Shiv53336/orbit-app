import { afterEach, describe, expect, it } from "vitest";
import { dateStyle, forgetDateStyle } from "./dates";
import { asksEarlier, dayView, firstEmptyDay, inWords, leadFirst, plannedWords, prepLines, shortClock, spanOf, todayOver, todayView } from "./homeTrip";
import { roadKey } from "./roads";
import type { Booking, ChecklistItem, Stop, Trip } from "./types";

const stop = (id: string, time: string, o: Partial<Stop> = {}) => ({ id, time, place: id, note: "", done: false, ...o }) as Stop;
const at = (lat: number, lng = 83) => ({ coords: { lat, lng } });
const trip = (...days: Stop[][]) => ({ startDate: "2026-12-28", days: days.map((stops) => ({ title: "", stops })) }) as unknown as Trip;
const now = (h: number, m = 0) => new Date(2026, 11, 28, h, m);

afterEach(forgetDateStyle);

describe("today on Home", () => {
  const day = [stop("lunch", "13:00", at(25.4)), stop("boat", "05:30", { ...at(25.3), done: true }), stop("temple", "09:00", at(25.4))];
  /** The same day once its roads are saved, as the trip's own page does it */
  const routed = [day[0], ...[[day[1], day[2], 13.6], [day[2], day[0], 1.2]].map(([a, b, km]) => ({ ...(a as Stop), road: { key: roadKey(a as Stop, b as Stop), km: km as number, minutes: 20, line: "" } }))];

  it("puts the stops in order and says how far the next one is from the one before it", () => {
    const t = todayView(trip(routed, []), now(8, 20))!;
    expect(t.stops.map((s) => s.id)).toEqual(["boat", "temple", "lunch"]);
    expect([t.at.stop?.id, t.index, t.done, t.day]).toEqual(["temple", 1, 1, 1]);
    expect(t.leg).toMatchObject({ km: 13.6, estimated: false });
    expect(t.route).toEqual({ km: 14.8, estimated: false });
  });
  it("tells no distance until the road is known: the map would have another one", () => {
    const t = todayView(trip(day, []), now(8, 20))!;
    expect([t.leg, t.route]).toEqual([null, null]);
    // One road of the two: the next stop's distance is right, the day's is not yet
    const half = todayView(trip([routed[0], routed[1], day[2]], []), now(8, 20))!;
    expect([half.leg?.km, half.route]).toEqual([13.6, null]);
    // The way from last night's place counts too
    expect(dayView(trip([stop("camp", "20:00", at(26.4))], routed), 2).route).toBeNull();
  });
  it("keeps the guess of a way that never gets a road, and what the organiser typed", () => {
    const train = stop("Night train", "05:30", { ...at(25.3), done: true, leg: { mode: "train", at: "from" } });
    expect(todayView(trip([train, stop("fort", "09:00", at(26.4))]), now(8))!.leg).toMatchObject({ mode: "train", estimated: true });
    const typed = stop("pier", "05:30", { ...at(25.3), done: true, legOverride: { km: 20, minutes: 30 } });
    expect(todayView(trip([typed, stop("fort", "09:00", at(25.4))]), now(8))!).toMatchObject({ leg: { km: 20 }, route: { km: 20, estimated: false } });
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

describe("two trips on at once", () => {
  it("lets the one with a stop to come lead, then the one that is done, then the empty one", () => {
    const [empty, done, due] = [trip([]), trip([stop("a", "05:30", { done: true })]), trip([stop("b", "18:00")])];
    expect(leadFirst([empty, done, due], now(9))).toEqual([due, done, empty]);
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
  it("adds the year to a trip from an earlier one, or more than a year ahead", () => {
    expect(spanOf(trip([]), now(8))).not.toContain("2026");
    expect(spanOf(trip([]), new Date(2027, 3, 1))).toMatch(/, 2026$/);
    expect(spanOf({ ...trip([]), startDate: "2027-02-06" }, now(8))).not.toContain("2027");
    expect(spanOf({ ...trip([]), startDate: "2028-02-06" }, now(8))).toMatch(/, 2028$/);
  });
  it("gives each end of a trip over New Year its own year", () => {
    const over = { ...trip([], [], []), startDate: "2025-12-30" };
    expect(spanOf(over, now(8))).toMatch(/2025 to .*2026$/);
    expect(spanOf({ ...over, startDate: "2026-12-30" }, now(8))).not.toMatch(/202/);
  });
  it("counts the planned days the way people say it", () => {
    expect([plannedWords(0, 1), plannedWords(0, 4), plannedWords(1, 1), plannedWords(2, 2), plannedWords(3, 3), plannedWords(2, 5)]).toEqual(["Nothing planned yet", "Nothing planned yet", "The day is planned", "Both days planned", "All 3 days planned", "2 of 5 days planned"]);
  });
  it("calls a day done only when every stop is", () => {
    expect(todayOver([{ done: true }, { done: true }])).toBe("Today is done");
    expect(todayOver([{ done: true }, { done: false }])).not.toContain("done");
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
