import { describe, expect, it } from "vitest";
import { computeLedger, currencyForLocale, expenseShares, formatINR, formatMoney, parseRupees, simplifyDebts, splitByUnits, splitLabel, splitShares, tripCurrencies } from "./money";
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

describe("shares split", () => {
  const base: Expense = { ...exp("dinner", 1250, "shiv"), splitMode: "shares" };

  it("weights by shares — a couple counted as 2", () => {
    const e = { ...base, shareUnits: { shiv: 1, aarav: 2, rohan: 1, priya: 1 } };
    expect(expenseShares(e, members)).toEqual({ shiv: 25000, aarav: 50000, rohan: 25000, priya: 25000 });
  });

  it("keeps the parts adding up to the paisa", () => {
    const parts = splitByUnits(100000, [
      ["a", 1],
      ["b", 1],
      ["c", 1],
    ]);
    expect(Object.values(parts).reduce((s, v) => s + v, 0)).toBe(100000);
    expect(parts).toEqual({ a: 33334, b: 33333, c: 33333 });
  });

  it("leaves out people with 0 shares and ignores ex-members", () => {
    const e = { ...base, shareUnits: { shiv: 3, aarav: 0, ghost: 4, priya: 1 } };
    expect(expenseShares(e, members)).toEqual({ shiv: 93750, priya: 31250 });
    expect(splitLabel(e, members).text).toBe("By shares (3:1)");
  });

  it("falls back to an equal split when no one has a share", () => {
    const e = { ...base, shareUnits: {} };
    expect(Object.keys(expenseShares(e, members))).toHaveLength(4);
  });
});

describe("currencies", () => {
  it("formats each currency with its symbol and decimals", () => {
    expect(formatMoney(4500, "USD")).toBe("$45");
    expect(formatMoney(4550, "EUR")).toBe("€45.50");
    expect(formatMoney(150000, "JPY")).toBe("¥1,500");
    expect(formatMoney(-125000)).toBe("−₹1,250");
  });

  it("keeps balances per currency — no mixing ₹ and $", () => {
    const expenses: Expense[] = [exp("fuel", 4000, "shiv"), { ...exp("ferry", 40, "aarav"), currency: "USD" }];
    const inr = computeLedger(members, expenses, [], "INR");
    const usd = computeLedger(members, expenses, [], "USD");
    expect(inr.totalPaise).toBe(400000);
    expect(usd.totalPaise).toBe(4000);
    expect(usd.balances.aarav).toBe(3000);
    expect(inr.balances.aarav).toBe(-100000);
  });

  it("applies a settle-up only to its own currency", () => {
    const expenses: Expense[] = [{ ...exp("ferry", 40, "aarav"), currency: "USD" }];
    const paid: Payment[] = [{ id: "p", tripId: "t", from: "shiv", to: "aarav", amountPaise: 1000, currency: "USD", createdAt: 0, createdBy: "u_shiv" }];
    expect(computeLedger(members, expenses, paid, "USD").balances.shiv).toBe(0);
    expect(computeLedger(members, expenses, paid, "INR").balances.shiv).toBe(0);
  });

  it("lists the trip's currencies, most used first and INR by default", () => {
    expect(tripCurrencies([])).toEqual(["INR"]);
    expect(tripCurrencies([{ currency: "USD" }, {}, { currency: "USD" }])).toEqual(["USD", "INR"]);
    expect(tripCurrencies([{ currency: "THB" }, {}])).toEqual(["INR", "THB"]);
  });
});

describe("first expense currency", () => {
  it("follows the phone's region", () => {
    expect(currencyForLocale("en-IN")).toBe("INR");
    expect(currencyForLocale("en-US")).toBe("USD");
    expect(currencyForLocale("en-GB")).toBe("GBP");
    expect(currencyForLocale("fr-FR")).toBe("EUR");
    expect(currencyForLocale("ja")).toBe("JPY"); // language only: the likely region
  });
  it("keeps INR where Orbit has no currency for the region", () => {
    expect(currencyForLocale("pt-BR")).toBe("INR");
    expect(currencyForLocale(undefined)).toBe("INR");
    expect(currencyForLocale("not a locale")).toBe("INR");
  });
});
