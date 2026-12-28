import { describe, expect, it } from "vitest";
import { payState } from "../agency";
import type { Member, PayRecord, Trip, TripPay } from "../types";
import { csvCell, payCsv } from "./export";
import { askLine, recordAmount, recordLine, standingLine } from "./lines";
import { hasPayments, paidOf, recordsOf, setRecordGone, standing, withOwnPrice, withRecord } from "./plan";
import { receiptText } from "./remind";

const fmt = (n: number) => `₹${(n / 100).toLocaleString("en-IN")}`;
const date = (iso: string) => iso;
const rec = (id: string, memberId: string, over: Partial<PayRecord>): PayRecord => ({ id, memberId, amount: 0, date: "2027-01-05", method: "bank", at: 1, ...over });
const base: TripPay = { price: 1000000, paid: {} } as TripPay;
const TODAY = "2027-01-10";

describe("a refund is a record of its own", () => {
  const paid = withRecord(base, rec("r1", "m1", { amount: 1000000 }));
  const refunded = withRecord(paid, rec("r2", "m1", { refund: 400000, date: "2027-01-08" }));

  it("takes away from what the traveller has paid, and both stay in the books", () => {
    expect(paidOf(paid, "m1")).toBe(1000000);
    expect(paidOf(refunded, "m1")).toBe(600000);
    expect(refunded.paid.m1).toBe(600000);
    const list = recordsOf(refunded, "m1");
    expect(list.map((r) => recordAmount(r, fmt))).toEqual(["₹10,000", "−₹4,000"]);
    expect(recordLine(list[1], date)).toBe("Refund, 2027-01-08, Bank transfer");
    // Stored with amount 0, so an app from before refunds never counts it as money in
    expect(refunded.records!.r2).toMatchObject({ amount: 0, refund: 400000 });
    expect(standing(refunded, "m1", TODAY)).toMatchObject({ paid: 600000, owes: 400000, over: 0 });
  });

  it("deleting the refund puts the money back; an edit can turn it into a payment", () => {
    expect(paidOf(setRecordGone(refunded, "r2", true), "m1")).toBe(1000000);
    const turned = withRecord(refunded, rec("r2", "m1", { amount: 50000 }));
    expect(turned.records!.r2).toMatchObject({ amount: 50000, refund: 0 });
    expect(paidOf(turned, "m1")).toBe(1050000);
    // Never below nothing, whatever is typed
    expect(paidOf(withRecord(base, rec("x", "m2", { refund: 500 })), "m2")).toBe(0);
    expect(hasPayments(withRecord(base, rec("x", "m2", { refund: 500 })))).toBe(true);
  });

  it("the receipt says refunded, and what stands after it", () => {
    const text = receiptText({ name: "Kashi yatra", agency: undefined } as unknown as Trip, "Asha Rao", refunded.records!.r2, standing(refunded, "m1", TODAY), fmt, TODAY);
    expect(text).toContain("we have refunded ₹4,000");
    expect(text).toContain("Paid so far: ₹6,000 of ₹10,000.");
    expect(text).not.toContain("received");
  });
});

describe("a traveller who cancelled", () => {
  it("their price is what the organiser keeps; the rest shows as to give back until the refund is written down", () => {
    const paid = withRecord(base, rec("r1", "m1", { amount: 600000 }));
    const cancelled = withOwnPrice(paid, "m1", { price: 100000, why: "Cancelled" });
    const s = standing(cancelled, "m1", TODAY);
    expect(s).toMatchObject({ price: 100000, paid: 600000, owes: 0, over: 500000 });
    expect(standingLine(s, fmt, date)).toBe("Cancelled, ₹5,000 to give back");
    expect(askLine(s, fmt, date)).toBe("₹5,000 to give back");
    const settled = standing(withRecord(cancelled, rec("r2", "m1", { refund: 500000 })), "m1", TODAY);
    expect(settled).toMatchObject({ paid: 100000, owes: 0, over: 0 });
    expect(standingLine(settled, fmt, date)).toBe("Cancelled, ₹1,000 kept");
    expect(askLine(settled, fmt, date)).toBe("Cancelled");
    // A full refund
    const none = standing(withRecord(withOwnPrice(paid, "m1", { price: 0, why: "Cancelled" }), rec("r3", "m1", { refund: 600000 })), "m1", TODAY);
    expect(standingLine(none, fmt, date)).toBe("Cancelled");
  });
});

describe("the payments as a file", () => {
  const m = (id: string, name: string, userId: string | null): Member => ({ id, name, color: "indigo", userId, role: "member" });
  let pay = withRecord({ ...base, currency: "INR" } as TripPay, rec("r1", "m1", { amount: 1000000, ref: "TX-88", note: "advance, by bank" }));
  pay = withRecord(pay, rec("r2", "m1", { refund: 400000, date: "2027-01-08" }));
  pay = withRecord(pay, rec("r3", "gone", { amount: 250000, method: "cash" }));
  const trip = { name: "Kashi yatra", ownerId: "agency", agency: { ownerId: "agency", name: "X" }, members: [m("m0", "Desk", "agency"), m("m1", "Asha Rao", "u1"), m("m2", "=SUM(A1)", null)], pay } as unknown as Trip;

  it("lists where every traveller stands, then every payment and refund, also from someone since removed", () => {
    const csv = payCsv(trip, TODAY);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).trim().split("\r\n");
    expect(lines[0]).toBe("Kashi yatra: payments,as of 2027-01-10,amounts in INR");
    expect(lines).toContain("Traveller,Price,Paid,Still to pay,To give back,Note");
    expect(lines).toContain("Asha Rao,10000.00,6000.00,4000.00,0.00,");
    expect(lines).toContain("No longer on the trip,,2500.00,,2500.00,");
    expect(lines).toContain('Asha Rao,2027-01-05,Payment,10000.00,Bank transfer,TX-88,"advance, by bank"');
    expect(lines).toContain("Asha Rao,2027-01-08,Refund,-4000.00,Bank transfer,,");
    expect(lines).toContain("No longer on the trip,2027-01-05,Payment,2500.00,Cash,,");
    // What the screen says about the removed traveller's money matches the file
    expect(payState(trip, TODAY).fromLeft).toEqual({ amount: 250000, people: 1 });
  });

  it("a name can't run as a formula in a spreadsheet, and quotes and commas stay inside their cell", () => {
    expect(payCsv(trip, TODAY)).toContain("'=SUM(A1),10000.00,0.00,10000.00,0.00,");
    expect(csvCell('He said "hi", twice')).toBe('"He said ""hi"", twice"');
    expect(csvCell("+91 98220 11111")).toBe("'+91 98220 11111");
    expect(csvCell(-4000)).toBe("-4000");
    expect(payCsv({ ...trip, pay: undefined } as unknown as Trip, TODAY)).toBe("");
  });
});
