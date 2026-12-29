import { describe, expect, it } from "vitest";
import { activityFor } from "./activity";
import type { Booking, Expense, Photo, Trip, TripDoc } from "./types";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const trip = {
  id: "t1",
  name: "Goa",
  code: "GOA4K2",
  startDate: "2026-12-05",
  days: [{ title: "", stops: [] }, { title: "", stops: [] }, { title: "", stops: [] }],
  theme: "orbit",
  ownerId: "u-me",
  memberUserIds: ["u-me", "u-asha"],
  members: [
    { id: "m-me", name: "Shiv G", color: "indigo", userId: "u-me", role: "owner" },
    { id: "m-asha", name: "Asha K", color: "rose", userId: "u-asha", role: "member" },
  ],
  joinRequests: [{ userId: "u-neha", name: "Neha", email: null, requestedAt: NOW - 3_600_000 }],
  createdAt: 0,
} as unknown as Trip;

const expense = (o: Partial<Expense>) => ({ id: "e1", tripId: "t1", title: "Scooters", amountPaise: 480000, paidBy: "m-asha", splitAmong: ["m-me", "m-asha"], createdAt: NOW - 1000, createdBy: "u-asha", ...o }) as Expense;

describe("activityFor", () => {
  it("lists what others did, newest first, and skips your own", () => {
    const items = activityFor(
      trip,
      "u-me",
      {
        expenses: [expense({}), expense({ id: "e2", createdBy: "u-me", paidBy: "m-me" })],
        docs: [{ id: "d1", title: "Boarding passes", createdBy: "u-asha", createdAt: NOW - 5000, visibility: "shared" } as TripDoc],
        photos: [1, 2, 3].map((i) => ({ id: `p${i}`, uploaderMemberId: "m-asha", day: 2, uploadedAt: NOW - 2000 }) as Photo),
        bookings: [{ id: "b1", title: "Permit", tag: "Urgent", booked: false, createdAt: NOW - 9000 } as Booking],
      },
      NOW,
    );
    expect(items.map((i) => i.title)).toEqual(["Asha added Scooters", "Asha added 3 photos", "Asha added Boarding passes", "Permit is urgent", "Neha wants to join Goa"]);
    expect(items[0].sub).toContain("your share ₹2,400");
  });

  it("drops anything older than a week and join requests on trips you don't own", () => {
    const old = activityFor({ ...trip, ownerId: "u-asha" }, "u-me", { expenses: [expense({ createdAt: NOW - 8 * 86_400_000 })], docs: [], photos: [], bookings: [] }, NOW);
    expect(old).toEqual([]);
  });
});

describe("day shifts in the feed", () => {
  it("tells the others when someone moves the rest of a day, not the person who did it", async () => {
    const { activityFor } = await import("./activity");
    const now = Date.now();
    const trip = {
      id: "t",
      name: "South India",
      ownerId: "u1",
      members: [
        { id: "m1", name: "Asha T", userId: "u1", color: "indigo", role: "owner" },
        { id: "m2", name: "Ravi", userId: "u2", color: "sky", role: "member" },
      ],
      lastShift: { by: "u1", day: 3, minutes: 75, stops: 4, at: now - 60_000 },
    } as never;
    const none = { expenses: [], docs: [], photos: [], bookings: [] };
    const forRavi = activityFor(trip, "u2", none, now);
    expect(forRavi.map((i) => i.title)).toContain("Asha moved the rest of Day 3 by 1 h 15 min");
    expect(forRavi.find((i) => i.icon === "timer")?.tab).toBe("itinerary");
    expect(activityFor(trip, "u1", none, now).some((i) => i.icon === "timer")).toBe(false);
    expect(activityFor(trip, "u2", none, now + 3 * 86_400_000).some((i) => i.icon === "timer")).toBe(false);
  });
});
