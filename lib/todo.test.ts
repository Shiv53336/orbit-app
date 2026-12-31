import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { forgetDateStyle } from "./dates";
import { groupCount, guessCategory, hotelIn, isUrgent, neededBy, percentDone, punchMarks, todoCount, todoHeading, listChoices } from "./todo";
import type { Stop, Trip } from "./types";

const stop = (id: string, time: string, extra: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", ...extra });
const temple = stop("temple", "09:00");
const train = stop("train", "11:15");
const trip = { startDate: "2026-12-27", days: [{ title: "", stops: [] }, { title: "", stops: [temple] }, { title: "", stops: [] }, { title: "", stops: [train] }] } as unknown as Trip;
/** Monday, the second day, 8:20 in the morning */
const now = new Date(2026, 11, 28, 8, 20);

beforeAll(() => {
  vi.stubGlobal("navigator", { language: "en-IN" });
  forgetDateStyle();
});
afterAll(() => {
  vi.unstubAllGlobals();
  forgetDateStyle();
});

describe("to-do list", () => {
  it("counts under a name only what is listed there, without what is on a red card above", () => {
    // Four bookings, one of them urgent: three rows
    expect(groupCount(1, 3, 1)).toEqual({ text: "1 of 3", all: false });
    // The urgent one is all that is left: the list is not done yet
    expect(groupCount(3, 3, 1)).toEqual({ text: "3 of 3", all: false });
    expect(groupCount(4, 4)).toEqual({ text: "All done", all: true });
    expect(groupCount(0, 0, 2)).toEqual({ text: "", all: false });
  });
  it("counts bookings and checklist items together", () => {
    const bookings = [
      { tag: "Urgent", booked: false },
      { tag: "Optional", booked: false, status: "progress" },
      { tag: "Urgent", booked: true, status: "booked" },
    ] as never;
    expect(todoCount(bookings, [{ done: true }, { done: false }])).toEqual({ total: 5, done: 2, left: 3, urgent: 1 });
  });

  it("counts an urgent checklist item until it is ticked (TOD-26)", () => {
    expect(todoCount([], [{ done: false, urgent: true }, { done: true, urgent: true }, { done: false }]).urgent).toBe(1);
  });

  it("never gives a guessed time as a deadline (TOD-17)", () => {
    const guess = { ...train, said: "Afternoon" };
    expect(neededBy(trip, { stop: guess, day: 4 }, now)).toBe("Needed by Wed 30");
    expect(neededBy(trip, { stop: { ...temple, said: "Morning" }, day: 2 }, now)).toBe("Needed today");
  });

  it("is urgent until it is booked, in progress too", () => {
    expect(isUrgent({ tag: "Urgent", booked: false, status: "progress" })).toBe(true);
    expect(isUrgent({ tag: "Urgent", booked: true })).toBe(false);
    expect(isUrgent({ tag: "Book Early", booked: false })).toBe(false);
  });

  it("rounds the percent, and says 100 only when everything is done", () => {
    expect(percentDone({ total: 9, done: 4 })).toBe(44);
    expect(percentDone({ total: 3, done: 2 })).toBe(67);
    expect(percentDone({ total: 300, done: 299 })).toBe(99);
    expect(percentDone({ total: 300, done: 1 })).toBe(1);
    expect(percentDone({ total: 3, done: 3 })).toBe(100);
    expect(percentDone({ total: 0, done: 0 })).toBe(0);
  });

  it("says how much is left", () => {
    expect(todoHeading({ total: 9, left: 5 })).toBe("5 things left");
    expect(todoHeading({ total: 9, left: 1 })).toBe("1 thing left");
    expect(todoHeading({ total: 9, left: 0 })).toBe("All set");
    expect(todoHeading({ total: 0, left: 0 })).toBe("Nothing here yet");
  });

  it("says when an urgent booking is needed, and only while that is ahead", () => {
    expect(neededBy(trip, { stop: temple, day: 2 }, now)).toBe("Needed by 9:00 AM");
    expect(neededBy(trip, { stop: train, day: 4 }, now)).toBe("Needed by Wed 30, 11:15 AM");
    expect(neededBy(trip, { stop: temple, day: 2 }, new Date(2026, 11, 28, 9, 30))).toBe("Urgent");
    expect(neededBy(trip, { stop: { ...temple, done: true }, day: 2 }, now)).toBe("Urgent");
    expect(neededBy(trip, undefined, now)).toBe("Urgent");
  });
});

describe("a quick add", () => {
  it("guesses the kind of booking from its words", () => {
    for (const t of ["Apartment in Rome", "Motel in Reno", "B&B in York", "Cottage, Lake District", "Houseboat stay"]) expect([t, guessCategory(t)]).toEqual([t, "Hotels & Stays"]);
    for (const t of ["Escape room tickets", "Cable car tickets", "Car ferry to Bute", "Innsbruck museum", "Special entry darshan"]) expect([t, guessCategory(t)]).toEqual([t, "Tickets & Darshan"]);
    for (const t of ["Travel insurance", "Dinner at Osteria", "Walking tour of Hanoi"]) expect([t, guessCategory(t)]).toEqual([t, "Other"]);
    expect(guessCategory("Car hire in Split")).toBe("Car & Road");
    expect([guessCategory("Desert camp"), guessCategory("Dachau concentration camp tickets"), guessCategory("Hotel near Dachau concentration camp")]).toEqual(["Hotels & Stays", "Tickets & Darshan", "Hotels & Stays"]);
    expect(guessCategory("Hotel for day 3")).toBe("Hotels & Stays");
    expect(guessCategory("Airport taxi")).toBe("Car & Road");
    expect(guessCategory("Sunrise boat")).toBe("Tickets & Darshan");
    expect(guessCategory("Scarves from the market")).toBe("Tickets & Darshan");
  });
});

describe("the punch card", () => {
  const count = (m: string[]) => ({ hole: m.filter((x) => x === "hole").length, open: m.filter((x) => x === "open").length, urgent: m.filter((x) => x === "urgent").length });

  it("has one mark per task: holes first, urgent ones last", () => {
    expect(punchMarks({ total: 5, done: 2, urgent: 1 })).toEqual(["hole", "hole", "open", "open", "urgent"]);
    expect(punchMarks({ total: 3, done: 3, urgent: 0 })).toEqual(["hole", "hole", "hole"]);
    expect(punchMarks({ total: 0, done: 0, urgent: 0 })).toEqual([]);
  });

  it("keeps a very long list to one card, without calling it finished too early", () => {
    const m = count(punchMarks({ total: 300, done: 299, urgent: 1 }, 60));
    expect(m.hole + m.open + m.urgent).toBe(60);
    expect(m.hole).toBeLessThan(60);
    expect(m.urgent).toBe(1);
    expect(count(punchMarks({ total: 300, done: 300, urgent: 0 }, 60)).hole).toBe(60);
    expect(count(punchMarks({ total: 300, done: 1, urgent: 0 }, 60)).hole).toBe(1);
  });
});

describe("hotelIn", () => {
  it("names a hotel booking after its stop", () => {
    expect(hotelIn("Nashik", "Nashik — check-in")).toBe("Hotel in Nashik");
    expect(hotelIn("Tirupati")).toBe("Hotel in Tirupati");
    expect(hotelIn("Eiffel Tower")).toBe("Hotel near Eiffel Tower");
    expect(hotelIn("Tadoba Hotel", "Tadoba Hotel check-in")).toBe("Tadoba Hotel");
    expect(hotelIn("Lunch on the way")).toBe("Hotel stay");
    expect(hotelIn("")).toBe("Hotel stay");
  });
});

describe("the lists a new line can go to", () => {
  it("starts with one for ordinary tasks, then the trip's own and the usual ones", () => {
    expect(listChoices([])).toEqual(["To do", "Packing", "Documents"]);
    expect(listChoices(["Pack", "Dress code"])).toEqual(["To do", "Pack", "Dress code", "Documents"]);
    expect(listChoices(["Documents", "Car & road prep", "Dress code"])).toEqual(["To do", "Documents", "Car & road prep", "Dress code"]);
  });
  it("uses the trip's own when it has one, under its own name", () => {
    expect(listChoices(["Packing", "to-do", "Documents"])).toEqual(["to-do", "Packing", "Documents"]);
    expect(listChoices(["To do", "To buy", "Packing"])[1]).toBe("To buy");
  });
});
