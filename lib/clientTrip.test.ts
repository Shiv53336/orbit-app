import { describe, expect, it } from "vitest";
import { copyExtras } from "./agency";
import { bookingTrips, clashes, daysFromPlan, homeNeeds, lastCurrency, longDuration, monthGrid, monthStrip, namesRead, namesSkipped, newTripPay, planDays, planName, planStart, type ReadStop } from "./clientTrip";
import type { ImportDraft } from "./import/draft";
import { doToday, readPeople } from "./people";
import type { Booking, Member, Trip, TripPay } from "./types";

const m = (id: string, userId: string | null, role: Member["role"] = "member"): Member => ({ id, name: id, color: "indigo", userId, role });
const trip = (id: string, startDate: string, days: number, over: Partial<Trip> = {}) =>
  ({
    id,
    name: id,
    startDate,
    days: Array.from({ length: days }, () => ({ title: "", stops: [] })),
    ownerId: "agent",
    agency: { ownerId: "agent", name: "Shree Yatra Travels" },
    members: [m("m0", "agent", "owner"), m("Asha", "u1"), m("Meera", null)],
    createdAt: 1,
    ...over,
  }) as unknown as Trip;
const booking = (title: string, tag: Booking["tag"], status: Booking["status"] = "open") => ({ title, tag, status, booked: status === "booked" }) as Booking;
const NOW = new Date(2026, 11, 28, 8, 20);

describe("time on a ticket", () => {
  it("is said in hours and minutes", () => {
    expect(longDuration(40)).toBe("40 min");
    expect(longDuration(120)).toBe("2 h");
    expect(longDuration(100)).toBe("1 h 40 min");
    expect(longDuration(-5)).toBe("0 min");
  });
});

describe("needs you today", () => {
  const live = trip("Tirupati", "2026-12-27", 4, { rollCall: { label: "Lobby", at: NOW.getTime() - 60_000, by: "agent", here: ["Asha"] } });
  const soon = trip("Kashi", "2027-01-08", 6);
  const far = trip("Jaipur", "2027-03-05", 3);
  const past = trip("Hampi", "2026-11-20", 3);

  it("reads bookings for the trip that is on and the next month only", () => {
    expect(bookingTrips([live, soon, far, past], NOW).map((t) => t.id)).toEqual(["Tirupati", "Kashi"]);
    expect(bookingTrips([live, soon], NOW, 1)).toHaveLength(1);
  });

  it("puts a missing person first, then urgent bookings, then the rest of the app's own list", () => {
    const trips = [live, soon, far, past];
    const todo = doToday(trips, NOW, String);
    const list = homeNeeds(todo, trips, { Kashi: [booking("Return train", "Urgent"), booking("Boat", "Optional")], Jaipur: [booking("Fort", "Urgent")] }, NOW);
    expect(list.map((n) => `${n.kind} ${n.trip.id}`)).toEqual(["roll Tirupati", "book Kashi", "ids Kashi"]);
    expect(list[1]).toMatchObject({ title: "Book: Return train", text: "Kashi", urgent: true });
    // Nothing of doToday is dropped or changed
    expect(list.filter((n) => n.kind !== "book")).toEqual(todo);
  });

  it("counts several urgent bookings on a trip as one line, and forgets booked ones", () => {
    const two = homeNeeds([], [soon], { Kashi: [booking("Train", "Urgent"), booking("Hotel", "Urgent"), booking("Bus", "Urgent", "booked")] }, NOW);
    expect(two).toHaveLength(1);
    expect(two[0]).toMatchObject({ title: "2 urgent bookings", text: "Kashi: Train, Hotel" });
    expect(homeNeeds([], [soon], { Kashi: [booking("Bus", "Urgent", "booked")] }, NOW)).toEqual([]);
    expect(homeNeeds([], [soon], {}, NOW)).toEqual([]);
  });
});

describe("an itinerary becomes a trip", () => {
  const day = (n: number, date: string | null, title: string) => ({ day: n, date, title, stay: "", stops: [] });
  const stop = (dayIdx: number, time: string, place: string, over: Partial<ReadStop> = {}): ReadStop => ({ dayIdx, time, place, note: "", mode: "stop", estimated: false, coords: null, mapQuery: place, ...over });

  it("counts from the plan's first day, whatever it is numbered", () => {
    const draft: ImportDraft = { title: "", days: [day(3, null, "Three"), day(4, null, "Four"), day(6, null, "Six")] };
    expect(planDays(draft)).toEqual({ targets: [1, 2, 4], count: 4 });
  });

  it("keeps a gap in the dates, and lets days follow each other when the dates run backwards", () => {
    expect(planDays({ title: "", days: [day(1, "2027-01-05", ""), day(2, "2027-01-07", "")] })).toEqual({ targets: [1, 3], count: 3 });
    expect(planDays({ title: "", days: [day(1, "2027-01-05", ""), day(2, "2027-01-02", "")] })).toEqual({ targets: [1, 2], count: 2 });
    expect(planDays({ title: "", days: [] })).toEqual({ targets: [], count: 0 });
  });

  it("puts every stop on its day from the date the agency picked, not the one printed in the plan", () => {
    const draft: ImportDraft = { title: "Hampi", days: [day(1, "2027-02-05", "Arrival"), day(2, "2027-02-06", "Vittala")] };
    // One day before the printed date: matching by date would push everything a day later
    const days = daysFromPlan(draft, [stop(1, "09:00", "Vittala Temple"), stop(0, "10:00", "Bazaar", { coords: { lat: 15.3, lng: 76.4 } }), stop(0, "08:00", "Station")], "2027-02-04");
    expect(days.map((d) => [d.title, d.stops.map((s) => s.place)])).toEqual([
      ["Arrival", ["Station", "Bazaar"]],
      ["Vittala", ["Vittala Temple"]],
    ]);
    // A stop with no pin yet keeps what to search for
    expect(days[1].stops[0]).toMatchObject({ pinQuery: "Vittala Temple" });
    expect(days[0].stops[1].coords).toEqual({ lat: 15.3, lng: 76.4 });
  });

  it("names the trip after the plan, and never after a date nobody picked", () => {
    expect(planName({ title: "Hampi and Badami", days: [day(1, null, "")] }, null)).toBe("Hampi and Badami");
    expect(planName({ title: "", days: [day(1, null, "Pune to Hampi")] }, null)).toBe("Pune to Hampi");
    expect(planName({ title: "", days: [day(1, null, "Day 1")] }, null)).toBe("");
    expect(planName({ title: "", days: [day(1, null, "")] }, "2027-02-05")).toMatch(/Feb.*trip|5.*trip/);
  });

  it("offers the plan's own dates only when they are still to come", () => {
    const draft: ImportDraft = { title: "", days: [day(1, "2027-02-05", ""), day(3, "2027-02-07", "")] };
    expect(planStart(draft, "2026-12-28")).toEqual({ start: "2027-02-05", said: { from: "2027-02-05", to: "2027-02-07" } });
    expect(planStart(draft, "2027-02-06").start).toBeNull();
    expect(planStart({ title: "", days: [day(1, null, "")] }, "2026-12-28")).toEqual({ start: null, said: null });
  });
});

describe("dates of a new trip", () => {
  const kashi = trip("Kashi", "2027-01-08", 6);
  const bali = trip("Bali", "2027-01-12", 7);
  it("names the trips that run on the same days", () => {
    expect(clashes([bali, kashi], "2027-01-13", 1, NOW).map((t) => t.id)).toEqual(["Kashi", "Bali"]);
    expect(clashes([bali, kashi], "2027-01-05", 3, NOW)).toEqual([]);
    expect(clashes([bali, kashi], "2027-01-05", 4, NOW).map((t) => t.id)).toEqual(["Kashi"]);
    expect(clashes([trip("Hampi", "2026-11-20", 3)], "2026-11-20", 3, NOW)).toEqual([]);
  });

  it("lays out a month from Monday", () => {
    const dec = monthGrid(2026, 11);
    expect(dec.slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(dec).toHaveLength(32);
    // 1 February 2027 is a Monday
    expect(monthGrid(2027, 1)[0]).toBe("2027-02-01");
  });

  it("lays out a month from Sunday where the week starts there", () => {
    expect(monthGrid(2026, 11, 7).slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    // 1 August 2027 is a Sunday
    expect(monthGrid(2027, 7, 7)[0]).toBe("2027-08-01");
  });

  it("offers this month, two before it and two years after", () => {
    const strip = monthStrip(NOW);
    expect(strip[0]).toEqual({ year: 2026, month: 9 });
    expect(strip[2]).toEqual({ year: 2026, month: 11 });
    expect(strip.at(-1)).toEqual({ year: 2028, month: 11 });
  });
});

describe("people and price", () => {
  it("says what was read from the list, and who was left out", () => {
    const { people, skipped } = readPeople("Sunita Kale, 98220 11111\nVikram Nair\nVikram Nair\nShiv Rao", ["Shiv Rao"]);
    expect(namesRead(people)).toBe("2 names, 1 with a mobile number");
    expect(namesSkipped(skipped)).toBe("Vikram Nair (twice in this list), Shiv Rao (that is you)");
    expect(namesRead([])).toBeNull();
    expect(namesSkipped([])).toBeNull();
    expect(namesRead([{ name: "A", phone: "1" }])).toBe("1 name, with a mobile number");
    expect(namesRead([{ name: "A", phone: "" }])).toBe("1 name");
  });

  const old: TripPay = {
    price: 1000000,
    currency: "INR",
    due: "2026-11-10",
    parts: [{ amount: 300000, due: "2026-10-01" }],
    paid: { Asha: 1000000 },
    own: { Asha: { price: 500000 } },
    records: { r1: { id: "r1", memberId: "Asha", amount: 1000000, date: "2026-10-01", method: "upi", at: 1 } },
    tallied: { Asha: 1000000 },
    how: { upi: "shreeyatra@upi" },
  };

  it("sets a price with nobody's payments in it, and nothing without a price", () => {
    expect(newTripPay(1850000, "INR")).toEqual({ pay: { price: 1850000, currency: "INR", due: null, paid: {} }, stepsDropped: false });
    expect(newTripPay(null, "INR", old)).toEqual({ pay: null, stepsDropped: false });
  });

  it("never carries an earlier trip's payments, own prices or old dates into a copy", () => {
    const { pay } = newTripPay(1000000, "INR", copyExtras({ startDate: "2026-11-20", pay: old }, "2027-01-20").pay);
    expect(pay).toEqual({ price: 1000000, currency: "INR", due: "2027-01-10", parts: [{ amount: 300000, due: "2026-12-01" }], paid: {}, how: { upi: "shreeyatra@upi" } });
    // Handed the trip's payments as they stand, it still leaves the money out
    expect(newTripPay(1000000, "INR", old).pay).not.toHaveProperty("records");
    expect(newTripPay(1000000, "INR", old).pay).toMatchObject({ paid: {} });
    expect(newTripPay(1000000, "INR", old).pay).not.toHaveProperty("own");
  });

  it("lets the steps go when they no longer add up, or the currency changes", () => {
    const low = newTripPay(200000, "INR", old);
    expect(low.stepsDropped).toBe(true);
    expect(low.pay).not.toHaveProperty("parts");
    expect(newTripPay(1000000, "USD", old).stepsDropped).toBe(true);
    expect(newTripPay(900000, "INR", old).pay?.parts).toHaveLength(1);
  });

  it("starts in the currency of the newest priced trip", () => {
    const pay = (currency: TripPay["currency"]) => ({ price: 100, currency, paid: {} });
    expect(lastCurrency([trip("a", "2027-01-01", 1, { createdAt: 5, pay: pay("EUR") }), trip("b", "2027-01-01", 1, { createdAt: 9, pay: pay("THB") }), trip("c", "2027-01-01", 1, { createdAt: 12 })])).toBe("THB");
    expect(lastCurrency([trip("c", "2027-01-01", 1)])).toBeNull();
  });
});
