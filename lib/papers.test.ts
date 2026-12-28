import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { forgetDateStyle } from "./dates";
import { codeName, isUsed, maskCode, nextPaper, paperWhen, stayDays, stopOf, walletOrder } from "./papers";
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
  it("is the first ticket whose stop is ahead, and stays up for an hour after its time", () => {
    expect(nextPaper(trip, all, stops, at(28, 5, 0))).toMatchObject({ doc: { id: "boat-ticket" }, inMin: 30, staying: false });
    expect(nextPaper(trip, all, stops, at(28, 6, 15))?.doc.id).toBe("boat-ticket");
    expect(nextPaper(trip, all, stops, at(28, 8, 20))?.doc.id).toBe("train-ticket");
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
});

describe("the wallet", () => {
  it("puts what is ahead first and used tickets last", () => {
    expect(walletOrder(trip, all, stops, at(28, 8, 20)).map((d) => d.id)).toEqual(["train-ticket", "hotel-booking", "insurance", "id-card", "boat-ticket"]);
  });

  it("calls a ticket used once its time is well past, and a hotel only after the stay", () => {
    expect(isUsed(trip, boat, stopOf(boat, stops), at(28, 6, 0))).toBe(false);
    expect(isUsed(trip, boat, stopOf(boat, stops), at(28, 8, 20))).toBe(true);
    expect(isUsed(trip, hotel, stopOf(hotel, stops), at(30, 9, 0))).toBe(false);
    expect(isUsed(trip, hotel, stopOf(hotel, stops), at(31, 9, 0))).toBe(true);
    expect(isUsed(trip, id, undefined, at(31, 9, 0))).toBe(false);
    expect(isUsed(trip, doc("old", null, { day: 1 }), undefined, at(28, 9, 0))).toBe(true);
  });

  it("says when a paper is for", () => {
    expect(paperWhen(trip, train, stopOf(train, stops), at(28, 8, 0))).toBe("Wed 30, 11:15 AM");
    expect(paperWhen(trip, train, stopOf(train, stops), at(30, 8, 0))).toBe("Today, 11:15 AM");
    // Whether there is a comma after the weekday is up to the phone
    expect(paperWhen(trip, train, stopOf(train, stops), at(1, 8, 0))).toMatch(/^Wed,? 30 Dec, 11:15 AM$/);
    expect(paperWhen(trip, hotel, stopOf(hotel, stops), at(28, 8, 0))).toBe("27 to 30 December");
    expect(paperWhen(trip, insurance, undefined, at(28, 8, 0))).toBe("");
    expect(paperWhen(trip, doc("old", null, { day: 2 }), undefined, at(28, 8, 0))).toBe("28 December");
  });

  it("covers a stay from its stop to the morning it ends, and no other paper", () => {
    expect(stayDays(trip, hotel, stopOf(hotel, stops))).toEqual({ from: 1, to: 4 });
    expect(stayDays(trip, train, stopOf(train, stops))).toBeNull();
  });
});

describe("numbers on papers", () => {
  it("knows a PNR from any other number", () => {
    expect(codeName({ category: "Tickets & Darshan", code: "8412 556 203" })).toBe("PNR");
    expect(codeName({ category: "Tickets & Darshan", code: "K7QX2P" })).toBe("PNR");
    expect(codeName({ category: "Tickets & Darshan", code: "BT-5521" })).toBe("number");
    expect(codeName({ category: "Hotels & Stays", code: "8412556203" })).toBe("number");
  });

  it("covers a private number but for its end", () => {
    expect(maskCode("0000 1234 4821")).toBe("•••• •••• 4821");
    expect(maskCode("AB1234")).toBe("••••34");
  });
});
