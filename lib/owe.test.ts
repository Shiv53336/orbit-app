import { describe, expect, it } from "vitest";
import { splitActivity } from "./activityFaces";
import { oweItems, oweTime } from "./owe";
import type { Expense, Payment, Trip } from "./types";

const trip = {
  id: "t1",
  name: "Goa",
  startDate: "2026-12-26",
  days: [{ title: "", stops: [] }, { title: "", stops: [] }, { title: "", stops: [] }],
  ownerId: "u-asha",
  members: [
    { id: "me", name: "Shiv G", userId: "u-me", color: "indigo", role: "member" },
    { id: "asha", name: "Asha K", userId: "u-asha", color: "rose", role: "owner" },
  ],
} as unknown as Trip;
const cost = (id: string, by: string, amountPaise: number, currency?: string) => ({ id, title: id, amountPaise, paidBy: by, splitAmong: ["me", "asha"], createdAt: 1, createdBy: "u", ...(currency ? { currency } : {}) }) as Expense;
const paid = (amountPaise: number) => ({ id: "p", from: "me", to: "asha", amountPaise, createdAt: 1 }) as Payment;

describe("what somebody owes as the trip ends", () => {
  it("counts from the last day on", () => {
    expect([27, 28, 29].map((d) => oweTime(trip, new Date(2026, 11, d, 9)))).toEqual([false, true, true]);
    expect(oweTime(trip, new Date(2026, 11, 20))).toBe(false);
  });
  it("comes from the books, less what was paid, and says nobody asked", () => {
    const [it1, ...rest] = oweItems(trip, "u-me", [cost("hotel", "asha", 1_000_000)], [paid(124_000)]);
    expect(rest).toEqual([]);
    expect(it1.title).toBe("You owe Asha ₹3,760");
    expect(it1.face).toMatchObject({ who: { id: "asha" }, owe: "INR", detail: "Your share of the costs" });
    expect(splitActivity([it1])).toEqual({ needs: [it1], news: [] });
  });
  it("is empty for who is owed, once settled, and for the agency's own people", () => {
    expect(oweItems(trip, "u-asha", [cost("hotel", "asha", 1_000_000)], [])).toEqual([]);
    expect(oweItems(trip, "u-me", [cost("hotel", "asha", 1_000_000)], [paid(500_000)])).toEqual([]);
    expect(oweItems({ ...trip, agency: { ownerId: "u-ag", name: "A", leaders: ["u-me"] } }, "u-me", [cost("hotel", "asha", 1_000_000)], [])).toEqual([]);
    expect(oweItems(trip, "u-stranger", [cost("hotel", "asha", 1_000_000)], [])).toEqual([]);
  });
  it("keeps currencies apart", () => {
    const items = oweItems(trip, "u-me", [cost("hotel", "asha", 1_000_000), cost("cab", "asha", 4_000, "USD")], []);
    expect(items.map((i) => i.face.owe).sort()).toEqual(["INR", "USD"]);
    expect(new Set(items.map((i) => i.id)).size).toBe(2);
  });
});
