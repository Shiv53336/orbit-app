import { describe, expect, it } from "vitest";
import { copyExtras } from "./agency";
import { addPlan, bookingTrips, clashes, copyCards, dateName, daysFromPlan, homeNeeds, lastCurrency, leftOut, longDuration, monthGrid, monthStrip, namesRead, namesSkipped, needLabel, newTripPay, payDatesAhead, payDatesNote, payWithoutDates, planDays, planName, planStart, readSeats, seatsTaken, stopsOf, willSave, type ReadStop } from "./clientTrip";
import { NO_DATES } from "./dates";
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
    expect(list.map((n) => `${n.kind} ${n.trip.id}`)).toEqual(["roll Tirupati", "book Kashi", "ids Tirupati", "ids Kashi"]);
    expect(list[1]).toMatchObject({ title: "Book: Return train", text: "Kashi", urgent: true });
    // Nothing of doToday is dropped or changed
    expect(list.filter((n) => n.kind !== "book")).toEqual(todo);
  });

  it("is read out without saying Book twice", () => {
    expect(needLabel({ kind: "book", action: "Open", title: "Book: Return train", text: "Kashi" })).toBe("Open the booking: Return train, Kashi");
    expect(needLabel({ kind: "book", action: "Open", title: "2 urgent bookings", text: "Kashi: Train, Hotel" })).toBe("Open: 2 urgent bookings, Kashi: Train, Hotel");
    expect(needLabel({ kind: "pay", action: "Remind", title: "₹500 overdue", text: "Kashi, 1 traveller" })).toBe("Remind: ₹500 overdue, Kashi, 1 traveller");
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

  it("counts only the stops that will be saved, and says what is left out", () => {
    const draft: ImportDraft = { title: "", days: [day(1, null, ""), day(2, null, "")] };
    const row = (key: string, dayIdx: number, time: string, place: string, included = true) => ({ ...stop(dayIdx, time, place), key, included });
    const stops = [row("a", 0, "09:00", "Red Fort"), row("b", 0, "09:00", "Red fort "), row("c", 0, "13:00", "Red Fort"), row("d", 1, "09:00", "Red Fort"), row("e", 1, "10:00", "  "), row("f", 1, "11:00", "India Gate", false)];
    const { saved, twice, unnamed } = willSave(draft, stops);
    expect([saved, [...twice], [...unnamed]]).toEqual([3, ["b"], ["e"]]);
    // The same number the trip gets
    const days = daysFromPlan(draft, stops.filter((s) => s.included).map(({ key: _k, included: _i, ...s }) => s), "2027-02-04");
    expect(days.flatMap((d) => d.stops)).toHaveLength(saved);
    expect(leftOut(1, 1)).toBe("1 written twice and 1 without a name left out");
    expect(leftOut(2, 0)).toBe("2 written twice left out");
    expect(leftOut(0, 0)).toBe("");
  });

  it("is read into a trip that exists already: added at the end, by day number, over nothing that is there", () => {
    const draft: ImportDraft = { title: "", days: [{ ...day(1, "2024-01-05", "Old Goa"), stops: [] }, { ...day(2, "2024-01-06", "Beach"), stops: [] }] };
    const mine = { id: "s1", time: "07:00", place: "Tea at the station", note: "", done: false };
    const base = { startDate: "2027-02-04", days: [{ title: "", stops: [mine] }] } as unknown as Trip;
    const r = addPlan(base, draft, [stop(0, "09:00", "Basilica"), stop(1, "10:00", "Calangute"), stop(1, "10:00", "Calangute")]);
    expect([r.added, r.skipped]).toEqual([2, 1]);
    expect(r.days.map((d) => d.stops.map((s) => s.place))).toEqual([["Tea at the station", "Basilica"], ["Calangute"]]);
    expect(base.days).toHaveLength(1);
    expect(stopsOf({ title: "", days: [{ ...day(1, null, ""), stops: [{ ...stop(0, "09:00", "Basilica"), mapQuery: "Basilica" }] }] })).toMatchObject([{ dayIdx: 0, place: "Basilica", coords: null }]);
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

  it("a pay date that has gone is not copied, so nobody is overdue on the first day", () => {
    const was: TripPay = { price: 1850000, currency: "INR", due: "2027-01-01", parts: [{ amount: 500000, due: "2026-12-10" }, { amount: 200000, due: "2026-12-20" }], paid: {} };
    // The trip is moved from 8 January to 31 December, eight days earlier
    const moved = copyExtras({ startDate: "2027-01-08", pay: was }, "2026-12-31").pay!;
    expect(moved.due).toBe("2026-12-24");
    const ahead = payDatesAhead(moved, "2026-12-28");
    expect(ahead).toMatchObject({ last: "2026-12-24", steps: 2, pay: { due: null, parts: [{ amount: 500000, due: null }, { amount: 200000, due: null }] } });
    const { pay } = newTripPay(1850000, "INR", ahead.pay);
    const made = trip("new", "2026-12-31", 6, { pay });
    expect(doToday([made], NOW, String).filter((d) => d.kind === "pay" || d.kind === "due")).toEqual([]);
    // Only what has gone is dropped: today still counts, and so does every later date
    expect(payDatesAhead({ ...was, due: "2026-12-28" }, "2026-12-28")).toMatchObject({ last: null, steps: 2, pay: { due: "2026-12-28" } });
    expect(payDatesAhead({ price: 5, currency: "INR", due: "2027-02-01", paid: {} }, "2026-12-28")).toEqual({ last: null, steps: 0, pay: { price: 5, currency: "INR", due: "2027-02-01", paid: {} } });
  });

  it("a copy without dates keeps the price and its steps, and none of the pay dates", () => {
    expect(payWithoutDates(old)).toMatchObject({ had: true, pay: { price: 1000000, due: null, parts: [{ amount: 300000, due: null }], how: { upi: "shreeyatra@upi" } } });
    expect(payWithoutDates({ price: 5, currency: "INR", due: null, paid: {} })).toEqual({ had: false, pay: { price: 5, currency: "INR", due: null, paid: {} } });
  });

  it("reads the seats, and counts the names against them", () => {
    expect(readSeats("40")).toBe(40);
    expect(readSeats(" 12 seats")).toBe(12);
    for (const none of ["", "0", "forty"]) expect(readSeats(none)).toBeNull();
    expect(seatsTaken(12, 40)).toBe("12 of 40");
    expect(seatsTaken(12, null)).toBe("12");
  });

  it("says on the ticket which pay dates are missing", () => {
    expect(payDatesNote(false, 0)).toBe("");
    expect(payDatesNote(true, 0)).toBe("The price has no pay date: the earlier trip's would have gone already. Set it in Payments.");
    expect(payDatesNote(false, 1)).toBe("1 payment step has no pay date: the earlier trip's would have gone already. Set it in Payments.");
    expect(payDatesNote(true, 2)).toBe("2 payment steps and the balance have no pay date: the earlier trip's would have gone already. Set them in Payments.");
  });

  it("starts in the currency of the newest priced trip", () => {
    const pay = (currency: TripPay["currency"]) => ({ price: 100, currency, paid: {} });
    expect(lastCurrency([trip("a", "2027-01-01", 1, { createdAt: 5, pay: pay("EUR") }), trip("b", "2027-01-01", 1, { createdAt: 9, pay: pay("THB") }), trip("c", "2027-01-01", 1, { createdAt: 12 })])).toBe("THB");
    expect(lastCurrency([trip("c", "2027-01-01", 1)])).toBeNull();
  });
});

describe("copying an earlier trip", () => {
  const a = trip("a", "2026-12-24", 6, { name: "Kashi yatra" });
  it("says when it was and what is in its plan", () => {
    const stops = [{ title: "", stops: [{ id: "1" }, { id: "2" }] }, { title: "", stops: [] }] as unknown as Trip["days"];
    const cards = copyCards([{ ...a, startDate: "2026-11-10", days: stops }, trip("b", "2027-03-08", 6)], NOW);
    expect(cards.get("a")).toEqual({ when: expect.stringMatching(/Nov/), what: "2 days, 2 stops" });
    expect(cards.get("a")!.when).not.toMatch(/2026/);
    expect(cards.get("b")).toEqual({ when: expect.stringMatching(/March.*2027$/), what: "6 days, no stops yet" });
  });

  it("says that a trip has no dates yet, never the year Orbit keeps for it", () => {
    expect(copyCards([trip("u", NO_DATES, 5)], NOW).get("u")).toEqual({ when: "No dates yet", what: "5 days, no stops yet" });
  });

  it("tells two trips with one name apart, also when their dates are the same", () => {
    const line = (list: Trip[]) => [...copyCards(list, NOW).values()].map((c) => `${c.when} ${c.what}`);
    const [x, y] = line([a, { ...a, id: "b", startDate: "2027-03-08" }]);
    expect(x).not.toBe(y);
    expect(line([a, { ...a, id: "b", members: a.members.slice(0, 2) }]).map((l) => l.replace(/^.*yet, /, ""))).toEqual(["2 travellers", "1 traveller"]);
    const made = line([{ ...a, createdAt: new Date(2026, 10, 3).getTime() }, { ...a, id: "b", createdAt: new Date(2026, 10, 9).getTime() }]);
    expect(made[0]).not.toBe(made[1]);
  });

  it("gives a plan with no name of its own one that says when it starts", () => {
    expect(planName({ title: "", days: [] }, "2027-02-05")).toBe(dateName("2027-02-05"));
    expect(dateName("2027-02-05")).not.toBe(dateName("2027-02-06"));
  });
});
