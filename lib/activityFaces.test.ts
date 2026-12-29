import { describe, expect, it } from "vitest";
import { activityFor } from "./activity";
import { byDay, splitActivity, stillAhead, withFaces } from "./activityFaces";
import type { Booking, Expense, MoneyLogEntry, Photo, Trip, TripDoc } from "./types";

const NOW = new Date(2026, 11, 28, 8, 20).getTime();
const H = 3_600_000;
const trip = {
  id: "t1",
  name: "Goa · with friends",
  startDate: "2026-12-27",
  days: [{ title: "", stops: [] }, { title: "", stops: [{ id: "s1", time: "09:00", place: "Fort", note: "" }] }],
  ownerId: "u-me",
  members: [
    { id: "m-me", name: "Shiv G", color: "indigo", userId: "u-me", role: "owner" },
    { id: "m-asha", name: "Asha K", color: "rose", userId: "u-asha", role: "member" },
  ],
  joinRequests: [{ userId: "u-neha", name: "Neha", email: null, requestedAt: NOW - H }],
  lastShift: { by: "u-asha", day: 1, minutes: 45, stops: 2, at: NOW - 14 * H },
} as unknown as Trip;
const data = {
  expenses: [
    { id: "e1", title: "Scooters", amountPaise: 480000, paidBy: "m-asha", splitAmong: ["m-me", "m-asha"], createdAt: NOW - 2 * H, createdBy: "u-asha" },
    { id: "e2", title: "Hotel", amountPaise: 900000, paidBy: "m-me", splitAmong: ["m-me", "m-asha"], createdAt: NOW - 3 * H, createdBy: "u-me", edits: [{ at: NOW - H, by: "u-asha", amountPaise: 800000 }] },
  ] as Expense[],
  docs: [{ id: "d1", title: "Boarding passes", createdBy: "u-asha", createdAt: NOW - 50 * H, visibility: "shared" }] as TripDoc[],
  photos: [
    { id: "p1", uploaderMemberId: "m-asha", day: 2, uploadedAt: NOW - 3 * H, thumbKey: "new" },
    { id: "p2", uploaderMemberId: "m-asha", day: 2, uploadedAt: NOW - 5 * H, thumbKey: "old" },
  ] as Photo[],
  bookings: [{ id: "b1", title: "Permit", tag: "Urgent", booked: false, createdAt: NOW - 90 * H, stopId: "s1" }] as Booking[],
  moneyLog: [{ id: "l1", tripId: "t1", at: NOW - 4 * H, by: "u-asha", kind: "expense_deleted", itemId: "x", title: "Tea", amountPaise: 5000, from: "m-asha" }] as MoneyLogEntry[],
};
const items = withFaces(activityFor(trip, "u-me", data, NOW), trip, data);
const face = (start: string) => items.find((i) => i.title.startsWith(start))!.face;

describe("what a line of activity shows", () => {
  // The two files have to agree on the ids: without this a row would lose its face in silence
  it("knows who did each thing", () => {
    const news = splitActivity(items).news;
    expect(news.length).toBe(6);
    expect(news.map((i) => i.face.who?.id)).toEqual(news.map(() => "m-asha"));
  });
  it("puts the amount and the newest photo apart, and keeps the rest of the line without the trip's name", () => {
    expect(face("Asha added Scooters")).toMatchObject({ amount: "₹4,800", detail: "your share ₹2,400" });
    expect(face("Asha added 2 photos")).toMatchObject({ thumbKey: "new", detail: "day 2" });
    expect(face("Asha added Boarding").detail).toBe("Vault");
    expect(face("Asha changed").detail).toBe("expense changed");
    expect(face("Asha moved")).toMatchObject({ detail: "2 stops have new times", day: 1 });
  });
  it("finds the stop an urgent booking is for", () => {
    const f = face("Permit");
    expect([f.booking?.id, f.stop?.stop.id, f.stop?.day]).toEqual(["b1", "s1", 2]);
    expect(stillAhead(f.stop!, 2, 8 * 60)).toBe(true);
    expect(stillAhead(f.stop!, 2, 10 * 60)).toBe(false);
    expect(stillAhead(f.stop!, 1, 23 * 60)).toBe(true);
    expect(stillAhead(f.stop!, 3, 0)).toBe(false);
  });
  it("puts what needs an answer first, urgent bookings before join requests", () => {
    expect(splitActivity(items).needs.map((i) => i.title)).toEqual(["Permit is urgent", "Neha wants to join Goa · with friends"]);
  });
});

describe("news by day", () => {
  it("groups by the calendar and leaves empty groups out", () => {
    const groups = byDay(splitActivity(items).news, new Date(NOW));
    expect(groups.map((g) => [g.title, g.items.length])).toEqual([["Today", 4], ["Yesterday", 1], ["Earlier", 1]]);
    expect(byDay([{ at: NOW - 30 * H }], new Date(NOW)).map((g) => g.title)).toEqual(["Yesterday"]);
    expect(byDay([], new Date(NOW))).toEqual([]);
  });
});
