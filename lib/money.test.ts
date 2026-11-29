import { describe, expect, it } from "vitest";
import { computeLedger, formatINR, parseRupees, simplifyDebts, splitShares } from "./money";
import type { Expense, Member, Payment } from "./types";

const members: Member[] = ["shiv", "aarav", "rohan", "priya"].map((id, i) => ({
  id,
  name: id,
  color: "indigo",
  userId: i === 0 ? "u_shiv" : null,
  role: i === 0 ? "owner" : "member",
}));

function exp(id: string, rupees: number, paidBy: string, splitAmong: string[] = []): Expense {
  return { id, tripId: "t", title: id, amountPaise: rupees * 100, category: "Food", paidBy, splitAmong, day: 1, createdAt: 0, createdBy: "u_shiv" };
}

describe("parseRupees", () => {
  it("parses rupees into integer paise", () => {
    expect(parseRupees("1500")).toBe(150000);
    expect(parseRupees("₹1,250.5")).toBe(125050);
    expect(parseRupees("0.01")).toBe(1);
  });
  it("rejects junk and non-positive values", () => {
    expect(parseRupees("")).toBeNull();
    expect(parseRupees("abc")).toBeNull();
    expect(parseRupees("0")).toBeNull();
    expect(parseRupees("1.234")).toBeNull();
  });
});

describe("formatINR", () => {
  it("uses Indian digit grouping and hides zero paise", () => {
    expect(formatINR(4240000)).toBe("₹42,400");
    expect(formatINR(33333)).toBe("₹333.33");
  });
});

describe("splitShares", () => {
  it("keeps totals exact by giving leftover paise to the first members", () => {
    const s = splitShares(100, ["a", "b", "c"]);
    expect(s).toEqual({ a: 34, b: 33, c: 33 });
    expect(Object.values(s).reduce((x, y) => x + y, 0)).toBe(100);
  });
});

describe("computeLedger", () => {
  // The prototype's Himachal numbers: 42,400 total split 4 ways = 10,600 each.
  const expenses = [exp("cab", 24000, "shiv"), exp("villa", 11200, "priya"), exp("ropeway", 4400, "aarav"), exp("dinner", 2800, "rohan")];

  it("balances to zero and matches the prototype", () => {
    const l = computeLedger(members, expenses, []);
    expect(l.totalPaise).toBe(4240000);
    expect(l.shares.shiv).toBe(1060000);
    expect(l.balances).toEqual({ shiv: 1340000, priya: 60000, aarav: -620000, rohan: -780000 });
    expect(Object.values(l.balances).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it("suggests the minimal set of transfers", () => {
    const { transfers } = computeLedger(members, expenses, []);
    const sum = (id: string) => transfers.filter((t) => t.to === id).reduce((s, t) => s + t.amountPaise, 0) - transfers.filter((t) => t.from === id).reduce((s, t) => s + t.amountPaise, 0);
    expect(transfers.length).toBeLessThanOrEqual(3);
    expect(sum("shiv")).toBe(1340000);
    expect(sum("priya")).toBe(60000);
  });

  it("recorded payments settle the ledger, and new expenses still count afterwards", () => {
    const first = computeLedger(members, expenses, []);
    const payments: Payment[] = first.transfers.map((t, i) => ({ id: `p${i}`, tripId: "t", ...t, createdAt: 0, createdBy: "u_shiv" }));
    expect(computeLedger(members, expenses, payments).transfers).toEqual([]);

    const later = computeLedger(members, [...expenses, exp("chai", 400, "rohan")], payments);
    expect(later.balances.rohan).toBe(30000);
    expect(later.transfers.length).toBeGreaterThan(0);
  });

  it("only charges the people an expense is split among", () => {
    const l = computeLedger(members, [exp("taxi", 900, "shiv", ["shiv", "aarav", "rohan"])], []);
    expect(l.balances).toEqual({ shiv: 60000, aarav: -30000, rohan: -30000, priya: 0 });
  });

  it("ignores dust below 50 paise", () => {
    expect(simplifyDebts({ a: 30, b: -30 })).toEqual([]);
  });
});
