import { describe, expect, it } from "vitest";
import { computeLedger, formatMoney } from "../money";
import type { Expense, Member, Payment } from "../types";
import { BIG_SPLIT, balanceCounts, collectionLine, isBigGroup, settlePlan } from "./bigSplit";

const members = (n: number): Member[] => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, name: `Traveller ${i}`, color: "indigo", userId: null, role: "member" }));
const expense = (amountPaise: number, paidBy: string, splitAmong: string[]): Expense => ({ id: "e1", tripId: "t", title: "Zamzam water", amountPaise, currency: "MYR", category: "Food", paidBy, splitAmong, day: 1, createdAt: 1, createdBy: "u" });
const rm = (minor: number) => formatMoney(minor, "MYR");

describe("settling up in a big group", () => {
  it("RM 120 between 86 people: one line instead of 85", () => {
    const all = members(86);
    const ledger = computeLedger(all, [expense(12_000, "m0", all.map((m) => m.id))], [], "MYR");
    expect(ledger.transfers).toHaveLength(85);
    const plan = settlePlan(ledger.transfers);
    expect(plan.rest).toEqual([]);
    expect(plan.collections).toHaveLength(1);
    const c = plan.collections[0];
    expect(c.to).toBe("m0");
    expect(c.count).toBe(85);
    // The cents do not divide evenly: both real amounts are shown, and the total is exactly what lib/money.ts worked out
    expect([c.min, c.max]).toEqual([139, 140]);
    expect(c.total).toBe(ledger.transfers.reduce((n, t) => n + t.amountPaise, 0));
    expect(c.total).toBe(ledger.balances.m0);
    expect(collectionLine(c, rm)).toBe(`85 people owe ${rm(139)} to ${rm(140)} each`);
    expect(balanceCounts(ledger.balances)).toEqual({ owe: 85, owed: 1, settled: 0 });
  });

  it("an amount that divides evenly reads as one figure", () => {
    const all = members(41);
    const ledger = computeLedger(all, [expense(8_200, "m0", all.map((m) => m.id))], [], "MYR");
    const [c] = settlePlan(ledger.transfers).collections;
    expect(collectionLine(c, rm)).toBe(`40 people owe ${rm(200)} each`);
  });

  it("collecting it is the same payments lib/money.ts asked for: afterwards everyone is settled", () => {
    const all = members(86);
    const spent = [expense(12_000, "m0", all.map((m) => m.id))];
    const [c] = settlePlan(computeLedger(all, spent, [], "MYR").transfers).collections;
    const cash: Payment[] = c.transfers.map((t, i) => ({ id: `p${i}`, tripId: "t", from: t.from, to: t.to, amountPaise: t.amountPaise, currency: "MYR", createdAt: 2, createdBy: "u" }));
    const after = computeLedger(all, spent, cash, "MYR");
    expect(after.transfers).toEqual([]);
    expect(balanceCounts(after.balances)).toEqual({ owe: 0, owed: 0, settled: 86 });
  });

  it("a small group, and the few other payments in a big one, stay as lines", () => {
    const few = members(6);
    const small = computeLedger(few, [expense(6_000, "m0", few.map((m) => m.id))], [], "MYR");
    expect(settlePlan(small.transfers)).toEqual({ collections: [], rest: small.transfers });
    const transfers = [...Array.from({ length: BIG_SPLIT }, (_, i) => ({ from: `m${i + 2}`, to: "m0", amountPaise: 500 })), { from: "m90", to: "m1", amountPaise: 2_500 }, { from: "m91", to: "m1", amountPaise: 700 }];
    const plan = settlePlan(transfers);
    expect(plan.collections.map((c) => [c.to, c.count, c.total])).toEqual([["m0", BIG_SPLIT, 500 * BIG_SPLIT]]);
    expect(plan.rest).toEqual(transfers.slice(-2));
    expect(settlePlan(transfers.slice(1)).collections).toEqual([]);
  });

  it("a list is long from 21 people on", () => {
    expect(isBigGroup(20)).toBe(false);
    expect(isBigGroup(21)).toBe(true);
    expect(isBigGroup(86)).toBe(true);
  });
});
