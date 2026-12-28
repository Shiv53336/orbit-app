import { describe, expect, it } from "vitest";
import { payChange } from "../agencyPrivate";
import type { PayRecord, TripPay } from "../types";
import { latestPay, lostPay, savedPay, sawPay } from "./latest";
import { paidOf, setRecordGone, withOwnPrice, withRecord } from "./plan";

const rec = (id: string, memberId: string, amount: number, x: Partial<PayRecord> = {}): PayRecord => ({ id, memberId, amount, date: "2026-12-10", method: "upi", at: 1, ...x });
const START: TripPay = withRecord({ price: 1850000, currency: "INR", due: "2027-01-01", paid: {} }, rec("r1", "a", 1000000, { ref: "TX 1" }));

/** The database as lib/repo/firebase.ts writes to it: only what changed, merged in field by field */
function cloud(id: string, start: TripPay) {
  const merge = (a: unknown, b: unknown): unknown =>
    a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b) ? Object.entries(b).reduce((o, [k, v]) => ({ ...o, [k]: merge((a as Record<string, unknown>)[k], v) }), a) : b;
  const db = { pay: start };
  // The screen has drawn the trip as it was. Its copy does not change until the save has gone round
  sawPay(id, start);
  const save = (change: (now: TripPay) => TripPay) => {
    const now = latestPay(id);
    const next = change(now!);
    savedPay(id, next);
    db.pay = merge(db.pay, JSON.parse(JSON.stringify(payChange(now, next)))) as TripPay;
    return next;
  };
  return { db, save };
}

describe("undo, saved the way the cloud saves", () => {
  it("set against the screen's own old copy it writes nothing: why the change stayed", () => {
    const edited = withRecord(START, rec("r1", "a", 900000));
    expect(payChange(START, withRecord(edited, START.records!.r1))).toEqual({});
  });

  it("puts a changed payment back, with its reference", () => {
    const { db, save } = cloud("t1", START);
    save((now) => withRecord(now, rec("r1", "a", 900000, { method: "cash" })));
    expect(paidOf(db.pay, "a")).toBe(900000);
    save((now) => withRecord(now, START.records!.r1));
    expect(db.pay.records!.r1).toMatchObject({ amount: 1000000, method: "upi", ref: "TX 1" });
    expect([paidOf(db.pay, "a"), db.pay.paid.a, db.pay.tallied!.a]).toEqual([1000000, 1000000, 1000000]);
  });

  it("brings a deleted payment back, and takes an added one out", () => {
    const { db, save } = cloud("t2", START);
    save((now) => setRecordGone(now, "r1", true));
    expect(paidOf(db.pay, "a")).toBe(0);
    save((now) => setRecordGone(now, "r1", false));
    expect(paidOf(db.pay, "a")).toBe(1000000);
    save((now) => withRecord(now, rec("r2", "a", 50000)));
    save((now) => setRecordGone(now, "r2", true));
    expect(paidOf(db.pay, "a")).toBe(1000000);
  });

  it("puts a price of their own back, or the trip's", () => {
    const { db, save } = cloud("t3", START);
    save((now) => withOwnPrice(now, "a", { price: 500000, why: "Child" }));
    save((now) => withOwnPrice(now, "a", null));
    expect(db.pay.own!.a).toBeNull();
    save((now) => withOwnPrice(now, "a", { price: 500000, why: "Child" }));
    save((now) => withOwnPrice(now, "a", { price: 0, why: "" }));
    save((now) => withOwnPrice(now, "a", { price: 500000, why: "Child" }));
    expect(db.pay.own!.a).toEqual({ price: 500000, why: "Child" });
  });

  it("puts the trip's price, date and steps back", () => {
    const { db, save } = cloud("t4", START);
    save((now) => ({ ...now, price: 4000000, due: null, parts: [{ amount: 100, due: "2026-12-30" }] }));
    expect(db.pay).toMatchObject({ price: 4000000, due: null });
    save((now) => ({ ...now, price: START.price, due: START.due, parts: START.parts ?? [] }));
    expect(db.pay).toMatchObject({ price: 1850000, due: "2027-01-01", parts: [] });
  });

  it("leaves alone what was recorded after the change", () => {
    const { db, save } = cloud("t5", START);
    save((now) => withRecord(now, rec("r2", "a", 11100)));
    save((now) => withRecord(now, rec("r3", "b", 22200)));
    save((now) => setRecordGone(now, "r2", true));
    expect([paidOf(db.pay, "a"), paidOf(db.pay, "b")]).toEqual([1000000, 22200]);
  });
});

describe("the payments as they stand now", () => {
  it("are what was saved here until the trip comes with something new", () => {
    const saved = { ...START, price: 1 };
    const fromCloud = { ...START, price: 2 };
    sawPay("t9", START);
    savedPay("t9", saved);
    // The screen draws once more, still with the copy from before
    sawPay("t9", START);
    expect(latestPay("t9")).toBe(saved);
    sawPay("t9", fromCloud);
    expect(latestPay("t9")).toBe(fromCloud);
  });

  it("go back when saving did not work", () => {
    const saved = { ...START, price: 1 };
    sawPay("t10", START);
    savedPay("t10", saved);
    lostPay("t10", saved);
    expect(latestPay("t10")).toBe(START);
    expect(latestPay("no such trip")).toBeNull();
  });
});
