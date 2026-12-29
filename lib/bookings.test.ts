import { describe, expect, it } from "vitest";
import { bookingStatus, nextStatus, sortBookings, statusPatch, ticketsOf } from "./bookings";
import type { Stop, TripDoc } from "./types";

const stop = (id: string, time: string): Stop => ({ id, time, place: id, note: "" });
const stops = new Map([
  ["tirumala", { stop: stop("tirumala", "05:30"), day: 3 }],
  ["srisailam", { stop: stop("srisailam", "09:15"), day: 1 }],
  ["mahanandi", { stop: stop("mahanandi", "18:00"), day: 1 }],
]);
const doc = (id: string, createdAt: number, bookingId?: string): TripDoc => ({ id, tripId: "t", title: id, category: "Tickets & Darshan", stopId: null, day: null, code: "", details: "", file: null, visibility: "shared", bookingId, createdAt, createdBy: "u" });

describe("booking status", () => {
  it("reads bookings saved before In progress existed", () => {
    expect(bookingStatus({ booked: true })).toBe("booked");
    expect(bookingStatus({ booked: false })).toBe("open");
    expect(bookingStatus({ booked: false, status: "progress" })).toBe("progress");
  });

  it("steps To book, In progress, Booked and round again", () => {
    expect(nextStatus("open")).toBe("progress");
    expect(nextStatus("progress")).toBe("booked");
    expect(nextStatus("booked")).toBe("open");
  });

  it("keeps the old booked flag true only when fully booked", () => {
    expect(statusPatch("progress")).toEqual({ status: "progress", booked: false });
    expect(statusPatch("booked")).toEqual({ status: "booked", booked: true });
    expect(statusPatch("open")).toEqual({ status: "open", booked: false });
  });
});

describe("bookings in trip order", () => {
  it("sorts by the day of the stop, then its time, with whole-trip bookings first", () => {
    const list = [
      { id: "darshan", stopId: "tirumala", createdAt: 1 },
      { id: "hotel", stopId: "mahanandi", createdAt: 2 },
      { id: "car", stopId: null, createdAt: 3 },
      { id: "sheeghra", stopId: "srisailam", createdAt: 4 },
    ];
    expect(sortBookings(list, stops).map((b) => b.id)).toEqual(["car", "sheeghra", "hotel", "darshan"]);
  });

  it("puts a booking for a whole day on that day, and one whose stop was deleted too (TOD-6, TOD-15)", () => {
    const list = [
      { id: "day2", stopId: null, day: 2, createdAt: 1 },
      { id: "gone", stopId: "removed-stop", day: 3, createdAt: 2 },
      { id: "car", stopId: null, createdAt: 3 },
      { id: "sheeghra", stopId: "srisailam", createdAt: 4 },
    ];
    expect(sortBookings(list, stops).map((b) => b.id)).toEqual(["car", "sheeghra", "day2", "gone"]);
  });

  it("keeps the order they were added in for the same stop, and treats a deleted stop as whole trip", () => {
    const list = [
      { id: "b", stopId: "srisailam", createdAt: 2 },
      { id: "a", stopId: "srisailam", createdAt: 1 },
      { id: "gone", stopId: "removed-stop", createdAt: 9 },
    ];
    expect(sortBookings(list, stops).map((b) => b.id)).toEqual(["gone", "a", "b"]);
  });
});

describe("tickets of a booking", () => {
  it("finds the first ticket and every later one, oldest first", () => {
    const docs = [doc("third", 30, "bk"), doc("first", 10), doc("other", 5, "another"), doc("second", 20, "bk")];
    expect(ticketsOf({ id: "bk", docId: "first" }, docs).map((d) => d.id)).toEqual(["first", "second", "third"]);
    expect(ticketsOf({ id: "bk", docId: null }, [doc("x", 1)])).toEqual([]);
  });
});
