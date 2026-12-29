import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { forgetDateStyle } from "./dates";
import { codeName, isRide, maskCode, nextPaper, paperFacts, paperNoun, paperState, paperWhen, seenBy, stayDays, stopOf, walletOrder } from "./papers";
import type { Day, Stop, Trip, TripDoc } from "./types";

const stop = (id: string, time: string, done = false): Stop => ({ id, time, place: id, note: "", done });
const day = (stops: Stop[], stay?: string): Day => ({ title: "", stops, ...(stay ? { stay } : {}) }) as Day;
const trip = {
  startDate: "2026-12-27",
  days: [day([stop("hotel", "16:00", true)], "BrijRama"), day([stop("boat", "05:30"), stop("temple", "09:00")], "BrijRama"), day([], "BrijRama"), day([stop("train", "11:15")])],
} as unknown as Trip;
const stops = new Map(trip.days.flatMap((d, i) => d.stops.map((s) => [s.id, { stop: s, day: i + 1 }] as const)));
const doc = (id: string, stopId: string | null, extra: Partial<TripDoc> = {}): TripDoc => ({ id, tripId: "t", title: id, category: "Tickets & Darshan", stopId, day: null, code: "", details: "", file: null, visibility: "shared", createdAt: 1, createdBy: "u", ...extra });

const boat = doc("boat-ticket", "boat");
const train = doc("train-ticket", "train");
const hotel = doc("hotel-booking", "hotel", { category: "Hotels & Stays" });
const id = doc("id-card", null, { category: "Personal IDs", visibility: "private" });
const insurance = doc("insurance", null, { category: "Other", createdAt: 5 });
const all = [id, insurance, hotel, train, boat];
const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m);

beforeAll(() => {
  vi.stubGlobal("navigator", { language: "en-IN" });
  forgetDateStyle();
});
afterAll(() => {
  vi.unstubAllGlobals();
  forgetDateStyle();
});

describe("the next paper", () => {
  it("is the first ticket whose stop is ahead, and stays up while the group is there", () => {
    const temple = doc("darshan", "temple");
    expect(nextPaper(trip, [temple, train], stops, at(28, 8, 30))).toMatchObject({ doc: { id: "darshan" }, inMin: 30, staying: false });
    expect(nextPaper(trip, [temple, train], stops, at(28, 9, 45))?.doc.id).toBe("darshan");
    // Nobody ticked it and nothing else is on that day: a late group still finds it on top
    expect(nextPaper(trip, [temple, train], stops, at(28, 10, 20))).toMatchObject({ doc: { id: "darshan" }, soon: false });
    expect(nextPaper(trip, [temple, train], stops, at(29, 0, 5))?.doc.id).toBe("train-ticket");
  });

  it("keeps a ticket on top until the place closes, or an hour into the day's next stop", () => {
    const list = [{ ...stop("museum", "10:00"), closesAt: "18:30" }, stop("lunch", "13:00"), stop("show", "20:00")];
    const on = { startDate: "2026-12-27", days: [day([]), day(list), day([stop("fort", "09:00")])] } as unknown as Trip;
    const where = (d: Stop[]) => new Map(d.map((s) => [s.id, { stop: s, day: 2 }] as const));
    const papers = [doc("museum-ticket", "museum"), doc("show-ticket", "show")];
    expect(nextPaper(on, papers, where(list), at(28, 11, 5))).toMatchObject({ doc: { id: "museum-ticket" }, soon: false });
    expect(nextPaper(on, papers, where(list), at(28, 18, 20))?.doc.id).toBe("museum-ticket");
    expect(nextPaper(on, papers, where(list), at(28, 18, 35))?.doc.id).toBe("show-ticket");
    // Another ticket within the hour goes first
    expect(nextPaper(on, [papers[0], doc("lunch-ticket", "lunch")], where(list), at(28, 12, 10))?.doc.id).toBe("lunch-ticket");
    // A later stop ticked off says the group has moved on
    const moved = [list[0], { ...list[1], done: true }, list[2]];
    expect(nextPaper({ ...on, days: [day([]), day(moved), day([])] }, papers, where(moved), at(28, 13, 40))?.doc.id).toBe("show-ticket");
    const open = [stop("museum", "10:00"), list[1], list[2]];
    const noHours = { ...on, days: [day([]), day(open), day([])] };
    expect(nextPaper(noHours, papers, where(open), at(28, 13, 40))?.doc.id).toBe("museum-ticket");
    expect(nextPaper(noHours, papers, where(open), at(28, 14, 5))?.doc.id).toBe("show-ticket");
  });

  it("never shows a time the import guessed, and keeps such a ticket up on its day", () => {
    const list = [{ ...stop("ghat", "08:00"), chips: [{ text: "⏱️ No time in the plan", tone: "slate" as const }] }, stop("lunch", "13:00"), { ...stop("fort", "14:00"), said: "After lunch" }];
    const on = { startDate: "2026-12-27", days: [day([]), day(list), day([])] } as unknown as Trip;
    const where = new Map(list.map((s) => [s.id, { stop: s, day: 2 }] as const));
    const ghat = doc("ghat-ticket", "ghat");
    const fort = doc("fort-ticket", "fort");
    expect(paperWhen(on, ghat, stopOf(ghat, where), at(27, 9, 0))).toBe("Mon 28");
    expect(paperFacts(on, ghat, stopOf(ghat, where), at(27, 9, 0))).toEqual([{ label: "Time", value: "Not in the plan" }]);
    // Ten minutes before the guess it is not "in 10 min", and after it the ticket is not late
    expect(nextPaper(on, [fort, ghat], where, at(28, 7, 50))).toMatchObject({ doc: { id: "ghat-ticket" }, soon: false });
    expect(nextPaper(on, [fort, ghat], where, at(28, 11, 0))?.doc.id).toBe("ghat-ticket");
    expect(nextPaper(on, [fort, ghat], where, at(28, 14, 10))?.doc.id).toBe("fort-ticket");
    // The time printed on the ticket is a real one
    const known = doc("ghat-ticket", "ghat", { facts: { time: "08:30", seats: "4" } });
    expect(paperWhen(on, known, stopOf(known, where), at(27, 9, 0))).toBe("Mon 28, 8:30 AM");
    expect(nextPaper(on, [known], where, at(28, 8, 0))).toMatchObject({ inMin: 30, soon: true });
  });

  it("brings up a ticket that has a day and a time but no stop", () => {
    const plain = doc("concert", null, { day: 2, facts: { time: "19:00" } });
    expect(nextPaper(trip, [plain], stops, at(28, 18, 30))).toMatchObject({ doc: { id: "concert" }, inMin: 30, soon: true });
    expect(paperWhen(trip, plain, stopOf(plain, stops), at(27, 9, 0))).toBe("Mon 28, 7:00 PM");
  });

  it("is the ticket of the train or boat the group is on until the next stop, unless another is needed within the hour", () => {
    expect(nextPaper(trip, all, stops, at(28, 8, 20))?.doc.id).toBe("boat-ticket");
    expect(nextPaper(trip, all, stops, at(28, 9, 5))?.doc.id).toBe("train-ticket");
    expect(nextPaper(trip, [boat, doc("darshan", "temple")], stops, at(28, 7, 50))?.doc.id).toBe("boat-ticket");
    expect(nextPaper(trip, [boat, doc("darshan", "temple")], stops, at(28, 8, 5))?.doc.id).toBe("darshan");
    // The last stop of the trip: all day
    expect(nextPaper(trip, [train], stops, at(30, 21, 0))?.doc.id).toBe("train-ticket");
  });

  it("skips a stop that is ticked off", () => {
    const done = new Map(stops).set("train", { stop: stop("train", "11:15", true), day: 4 });
    expect(nextPaper(trip, [train], done, at(28, 8, 0))).toBeNull();
  });

  it("is tonight's hotel when no ticket is ahead, and nothing once the trip is over", () => {
    expect(nextPaper(trip, [hotel, id, boat], stops, at(28, 20, 0))).toMatchObject({ doc: { id: "hotel-booking" }, staying: true });
    expect(nextPaper(trip, all, stops, new Date(2027, 0, 3, 9))).toBeNull();
    expect(nextPaper(trip, [id, insurance], stops, at(28, 8, 0))).toBeNull();
  });

  it("is the hotel the group moves to on the day it moves, and a hotel the plan does not name", () => {
    const move = { startDate: "2026-12-27", days: [day([stop("a", "10:00")], "A"), day([stop("b", "10:00")], "B"), day([])] } as unknown as Trip;
    const where = new Map(move.days.flatMap((d, i) => d.stops.map((s) => [s.id, { stop: s, day: i + 1 }] as const)));
    const stays = [doc("hotel-a", "a", { category: "Hotels & Stays" }), doc("hotel-b", "b", { category: "Hotels & Stays" })];
    expect(nextPaper(move, stays, where, at(28, 20, 0))).toMatchObject({ doc: { id: "hotel-b" }, staying: true });
    const unnamed = { ...move, days: [day([stop("a", "10:00")]), day([]), day([])] } as unknown as Trip;
    expect(nextPaper(unnamed, [stays[0]], where, at(28, 20, 0))).toMatchObject({ doc: { id: "hotel-a" }, staying: true });
  });
});

describe("a stop the group skipped", () => {
  const list = [{ ...stop("museum", "10:00"), closesAt: "18:30" }, { ...stop("lunch", "13:00", true), skipped: true }, stop("show", "20:00")];
  const on = { startDate: "2026-12-27", days: [day([]), day(list), day([])] } as unknown as Trip;
  const where = new Map(list.map((s) => [s.id, { stop: s, day: 2 }] as const));
  const lunch = doc("lunch-ticket", "lunch");

  it("leaves its ticket unused: nobody went, and it can be put back", () => {
    expect(paperState(on, lunch, where.get("lunch"), at(28, 12, 0))).toBeNull();
    expect(paperState(on, lunch, where.get("lunch"), at(29, 9, 0))).toBe("past");
    expect(nextPaper(on, [lunch, doc("show-ticket", "show")], where, at(28, 12, 30))?.doc.id).toBe("show-ticket");
  });

  it("doesn't say the group has left the stop before it", () => {
    expect(nextPaper(on, [doc("museum-ticket", "museum")], where, at(28, 13, 40))?.doc.id).toBe("museum-ticket");
  });
});

describe("the wallet", () => {
  it("puts what is ahead first and used tickets last", () => {
    const done = doc("darshan", "temple");
    expect(walletOrder(trip, [done, ...all], stops, at(28, 10, 20)).map((d) => d.id)).toEqual(["boat-ticket", "darshan", "train-ticket", "hotel-booking", "insurance", "id-card"]);
    // The next day both are past
    expect(walletOrder(trip, [done, ...all], stops, at(29, 10, 20)).map((d) => d.id)).toEqual(["train-ticket", "hotel-booking", "insurance", "id-card", "boat-ticket", "darshan"]);
    // Car papers for a stop that has passed don't push in front of the tickets
    const car = doc("car", "hotel", { category: "Car & Road", createdAt: 9 });
    expect(walletOrder(trip, [car, insurance, train], stops, at(28, 8, 20)).map((d) => d.id)).toEqual(["train-ticket", "car", "insurance"]);
  });

  it("calls a ticket used only when its stop is ticked, and past once its day is over; a hotel is past after the stay", () => {
    const temple = doc("darshan", "temple");
    expect(paperState(trip, temple, stopOf(temple, stops), at(28, 10, 20))).toBeNull();
    expect(paperState(trip, temple, stopOf(temple, stops), at(28, 23, 50))).toBeNull();
    expect(paperState(trip, temple, stopOf(temple, stops), at(29, 0, 5))).toBe("past");
    expect(paperState(trip, temple, { stop: stop("temple", "09:00", true), day: 2 }, at(28, 9, 10))).toBe("used");
    expect(paperState(trip, hotel, stopOf(hotel, stops), at(30, 9, 0))).toBeNull();
    expect(paperState(trip, hotel, stopOf(hotel, stops), at(31, 9, 0))).toBe("past");
    expect(paperState(trip, id, undefined, at(31, 9, 0))).toBeNull();
    const old = doc("old", null, { day: 1 });
    expect(paperState(trip, old, stopOf(old, stops), at(28, 9, 0))).toBe("past");
  });

  it("keeps a train, flight, bus or boat ticket until the next stop or the end of the day, whichever is later", () => {
    expect(paperState(trip, train, stopOf(train, stops), at(30, 23, 58))).toBeNull();
    expect(paperState(trip, train, stopOf(train, stops), at(31, 0, 5))).toBe("past");
    // A night train: until the first stop of the next day
    const night = { startDate: "2026-12-27", days: [day([stop("night", "22:10")]), day([stop("fort", "09:30")])] } as unknown as Trip;
    const ticket = doc("Night train", "night");
    const on = { stop: night.days[0].stops[0], day: 1 };
    expect(paperState(night, ticket, on, at(28, 9, 0))).toBeNull();
    expect(paperState(night, ticket, on, at(28, 9, 40))).toBe("past");
  });

  it("knows such a ticket by its name, its stop or its seat", () => {
    const place = (p: string, extra: Partial<Stop> = {}) => ({ ...stop("x", "09:00"), place: p, ...extra });
    expect(isRide(doc("IndiGo", "x"), place("Pune airport"))).toBe(true);
    expect(isRide(doc("IndiGo", "x"), place("Pune", { leg: { mode: "flight", at: "from" } }))).toBe(true);
    expect(isRide(doc("22436", "x", { details: "Coach C4, seats 21 to 24" }), place("Varanasi"))).toBe(true);
    expect(isRide(doc("Bus to Tirumala", "x"), place("Tirupati"))).toBe(true);
    expect(isRide(doc("Darshan", "x", { details: "Meet at the bus stand" }), place("Kashi Vishwanath Temple"))).toBe(false);
    expect(isRide(doc("Train papers", "x", { category: "Other" }), place("Station"))).toBe(false);
  });

  it("never calls car papers, insurance or a plan used, and a hotel the plan does not name only when the group sleeps elsewhere", () => {
    for (const category of ["Car & Road", "Other", "Itinerary & Plans", "Personal IDs"] as const) {
      const d = doc("paper", "hotel", { category });
      expect(paperState(trip, d, stopOf(d, stops), at(30, 22, 0))).toBeNull();
    }
    const plan = (...stays: (string | undefined)[]) => ({ startDate: "2026-12-27", days: stays.map((s, i) => day(i ? [] : [stop("in", "14:00", true)], s)) }) as unknown as Trip;
    const booking = doc("booking", "in", { category: "Hotels & Stays" });
    const on = { stop: stop("in", "14:00", true), day: 1 };
    expect(paperState(plan(undefined, undefined, undefined), booking, on, at(29, 12, 0))).toBeNull();
    expect(paperState(plan(undefined, undefined, undefined), booking, on, at(30, 12, 0))).toBe("past");
    expect(paperState(plan(undefined, "Taj", undefined), booking, on, at(28, 12, 0))).toBeNull();
    expect(paperState(plan(undefined, "Taj", undefined), booking, on, at(29, 12, 0))).toBe("past");
  });

  it("says when a paper is for", () => {
    expect(paperWhen(trip, train, stopOf(train, stops), at(28, 8, 0))).toBe("Wed 30, 11:15 AM");
    expect(paperWhen(trip, train, stopOf(train, stops), at(30, 8, 0))).toBe("Today, 11:15 AM");
    // Whether there is a comma after the weekday is up to the phone
    expect(paperWhen(trip, train, stopOf(train, stops), at(1, 8, 0))).toMatch(/^Wed,? 30 Dec, 11:15 AM$/);
    expect(paperWhen(trip, hotel, stopOf(hotel, stops), at(28, 8, 0))).toBe("27 to 30 December");
    expect(paperWhen(trip, insurance, undefined, at(28, 8, 0))).toBe("");
    const old = doc("old", null, { day: 4 });
    expect(paperWhen(trip, old, stopOf(old, stops), at(28, 8, 0))).toBe("Wed 30");
  });

  it("covers a stay from its stop to the morning it ends, and no other paper", () => {
    expect(stayDays(trip, hotel, stopOf(hotel, stops))).toEqual({ from: 1, to: 4 });
    expect(stayDays(trip, train, stopOf(train, stops))).toBeNull();
    // A hotel on the trip's last night is one night, not none
    const short = { startDate: "2026-12-27", days: [day([]), day([stop("in", "14:00")], "Taj")] } as unknown as Trip;
    expect(stayDays(short, doc("booking", "in", { category: "Hotels & Stays" }), { stop: stop("in", "14:00"), day: 2 })).toEqual({ from: 2, to: 3 });
  });
});

describe("who sees a ticket meant for one traveller", () => {
  it("names everyone who can open it", () => {
    const agency = { ownerId: "a", name: "Shree Yatra" };
    expect(seenBy({ agency: { ...agency, leaders: ["l"] } } as unknown as Trip, "Asha")).toBe("Asha, the agency and its tour leaders");
    expect(seenBy({ agency: { ...agency, leaders: [] } } as unknown as Trip, "Asha")).toBe("Asha and the agency");
    expect(seenBy({} as Trip, "Asha")).toBe("Asha and the organiser");
  });
});

describe("numbers on papers", () => {
  it("lists what is printed on the ticket, each in its place", () => {
    const ticket = doc("Vande Bharat", "train", { facts: { coach: "C4", seats: "21 to 24" } });
    expect(paperFacts(trip, ticket, stopOf(ticket, stops), at(28, 8, 0))).toEqual([
      { label: "Leaves", value: "11:15 AM" },
      { label: "Coach", value: "C4" },
      { label: "Seats", value: "21 to 24" },
    ]);
    expect(paperFacts(trip, hotel, stopOf(hotel, stops), at(28, 8, 0))[2]).toEqual({ label: "Nights", value: 3 });
  });

  it("asks for a ticket only where one lets you in", () => {
    expect([paperNoun("Tickets & Darshan"), paperNoun("Hotels & Stays"), paperNoun("Car & Road")]).toEqual(["ticket", "confirmation", "paper"]);
  });

  it("knows a PNR from any other number", () => {
    expect(codeName({ category: "Tickets & Darshan", title: "Train to Chennai", code: "8412 556 203" })).toBe("PNR");
    expect(codeName({ category: "Tickets & Darshan", title: "Entry", code: "K7QX2P" }, { ...stop("x", "09:00"), place: "Pune airport" })).toBe("PNR");
    expect(codeName({ category: "Tickets & Darshan", title: "Boat", code: "BT-5521" })).toBe("number");
    expect(codeName({ category: "Tickets & Darshan", title: "Salar Jung Museum", code: "SD7041" })).toBe("number");
    expect(codeName({ category: "Hotels & Stays", code: "8412556203" })).toBe("number");
  });

  it("covers a private number but for its end", () => {
    expect(maskCode("0000 1234 4821")).toBe("•••• •••• 4821");
    expect(maskCode("AB1234")).toBe("••••34");
  });
});
