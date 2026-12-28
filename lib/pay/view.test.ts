import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { payState } from "../agency";
import { forgetDateStyle } from "../dates";
import { formatMoney, parseRupees } from "../money";
import { CURRENCIES, type Member, type PayRecord, type Trip, type TripPay } from "../types";
import { ownPay } from "./copies";
import { recordsOf, standing, withOwnPrice, withRecord } from "./plan";
import { amountText, bottomLine, owingGroups, owingLine, ownView, paidLine, payDay, payTotals, receiptOf, stampDay } from "./view";

const TODAY = "2026-12-28";
const fmt = (n: number) => formatMoney(n, "INR");
const day = (iso: string) => payDay(iso, TODAY);
const person = (id: string, name = id): Member => ({ id, name, color: "indigo", userId: null, role: "member" });
let n = 0;
const rec = (memberId: string, x: Partial<PayRecord>): PayRecord => ({ id: `r${++n}`, memberId, amount: 0, date: "2026-12-10", method: "upi", at: n, ...x });
const kashi = (count: number, pay: TripPay): Trip =>
  ({ id: "t", name: "Kashi yatra", startDate: "2027-01-08", days: Array.from({ length: 6 }, () => ({ title: "", stops: [] })), ownerId: "boss", agency: { ownerId: "boss", name: "Shree Yatra", leaders: [] }, members: [{ ...person("own"), userId: "boss" }, ...Array.from({ length: count }, (_, i) => person(`m${i}`))], pay }) as unknown as Trip;

beforeEach(() => {
  vi.stubGlobal("navigator", { language: "en-IN" });
  forgetDateStyle();
});
afterEach(() => {
  vi.unstubAllGlobals();
  forgetDateStyle();
});

/** The approved trip: 28 people at 18,500; 21 have paid it all, 4 of the others half of it */
function tkas(): Trip {
  let pay: TripPay = { price: 1850000, currency: "INR", due: "2027-01-01", paid: {} };
  for (let i = 0; i < 21; i++) pay = withRecord(pay, rec(`m${i}`, { amount: 1850000 }));
  for (const i of [21, 23, 25, 27]) pay = withRecord(pay, rec(`m${i}`, { amount: 925000 }));
  return kashi(28, pay);
}

describe("the totals on the page", () => {
  it("28 people at 18,500, 21 paid in full, 4 half", () => {
    const state = payState(tkas(), TODAY);
    // 21 x 18,500 + 4 x 9,250
    expect(state.received).toBe(388500_00 + 37000_00);
    // 4 x 9,250 + 3 x 18,500
    expect(state.due).toBe(37000_00 + 55500_00);
    expect(payTotals(state)).toEqual({ price: 518000_00, over: 0, overPeople: 0, late: 0 });
    expect(payTotals(payState(tkas(), "2027-01-02")).late).toBe(state.due);
  });

  it("always add up: received + due - over = everyone's price, with own prices, too much paid and a cancellation", () => {
    const trip = tkas();
    let pay = trip.pay!;
    pay = withOwnPrice(pay, "m0", { price: 900000, why: "Child" });
    pay = withOwnPrice(pay, "m1", { price: 200000, why: "Cancelled" });
    pay = withOwnPrice(pay, "m22", { price: 0 });
    pay = withRecord(pay, rec("m2", { amount: 50 }));
    const state = payState({ ...trip, pay }, TODAY);
    const t = payTotals(state);
    expect(t.over).toBe(950000 + 1650000 + 50);
    expect(t.overPeople).toBe(3);
    expect(state.received + state.due - t.over).toBe(t.price);
    expect(t.price).toBe(518000_00 - 950000 - 1650000 - 1850000);
  });

  it("each group's sum is the sum of its rows, and the groups make up what is still due", () => {
    const trip = tkas();
    const steps = { ...trip.pay!, parts: [{ amount: 500000, due: "2026-12-10" }] };
    const state = payState({ ...trip, pay: steps }, TODAY);
    const groups = owingGroups(state, day);
    expect(groups.map((g) => [g.title, g.late, g.rows.length, g.left])).toEqual([
      ["Overdue since 10 December", true, 3, 55500_00],
      ["Due by 1 January", false, 4, 37000_00],
    ]);
    expect(groups.reduce((a, g) => a + g.left, 0)).toBe(state.due);
    expect(owingGroups(payState(kashi(2, { price: 100, currency: "INR", paid: {} }), TODAY), day)[0].title).toBe("No due date");
  });
});

describe("the line under a name", () => {
  const pay: TripPay = { price: 1850000, currency: "INR", due: "2027-01-06", parts: [{ amount: 500000, due: "2026-12-10" }, { amount: 600000, due: "2027-01-02" }], paid: {} };
  it("says what came in, and the part that is asked for now when that is not all of it", () => {
    expect(owingLine(standing(pay, "a", TODAY), fmt, day)).toBe("Nothing paid yet, ₹5,000 overdue");
    expect(owingLine(standing({ ...pay, paid: { a: 925000 } }, "a", TODAY), fmt, day)).toBe("₹9,250 paid, ₹1,750 due 2 January");
    expect(owingLine(standing({ ...pay, paid: { a: 1100000 } }, "a", TODAY), fmt, day)).toBe("₹11,000 paid");
    expect(owingLine(standing({ ...pay, parts: [] }, "a", "2027-02-01"), fmt, day)).toBe("Nothing paid yet");
  });
  it("says how and when it came in", () => {
    const line = (p: TripPay) => paidLine(p, standing(p, "a", TODAY), "a", fmt, day);
    const base: TripPay = { price: 1000000, currency: "INR", paid: {} };
    const one = withRecord(base, rec("a", { amount: 1000000, method: "bank" }));
    expect(line(one)).toBe("Bank, 10 December");
    expect(line(withRecord(withRecord(base, rec("a", { amount: 400000 })), rec("a", { amount: 600000, date: "2026-12-20" })))).toBe("2 payments, last 20 December");
    expect(line({ ...base, paid: { a: 1000000 } })).toBe("Recorded earlier");
    expect(line(withOwnPrice(one, "a", { price: 700000 }))).toBe("The price is ₹7,000");
    expect(line(withOwnPrice(one, "a", { price: 700000, why: "Cancelled" }))).toBe("Cancelled");
    expect(line(withOwnPrice(base, "a", { price: 0 }))).toBe("Free place");
  });
});

describe("the one big amount", () => {
  const pay: TripPay = { price: 1850000, currency: "INR", due: "2027-01-06", parts: [{ amount: 500000, due: "2026-12-10" }], paid: {} };
  const of = (p: TripPay, today = TODAY) => bottomLine(standing(p, "a", today), fmt, day);
  it("is what is left, with what is due now and what comes after", () => {
    expect(of(pay)).toEqual({ label: "Left to pay", amount: 1850000, tone: "left", note: "₹5,000 overdue since 10 December, then ₹13,500 by 6 January" });
    expect(of({ ...pay, paid: { a: 500000 } })).toMatchObject({ amount: 1350000, note: "By 6 January" });
    expect(of({ ...pay, parts: [{ amount: 500000, due: null }] })).toMatchObject({ note: "₹5,000 due now, then ₹13,500 by 6 January" });
    expect(of({ ...pay, parts: [], due: null })).toMatchObject({ note: "" });
    expect(of({ ...pay, parts: [] }, "2027-01-07")).toMatchObject({ note: "Overdue since 6 January" });
  });
  it("is what was paid, or what is to give back", () => {
    const paid = { ...pay, paid: { a: 1850000 } };
    expect(of(paid)).toEqual({ label: "Paid in full", amount: 1850000, tone: "paid", note: "" });
    expect(of({ ...pay, paid: { a: 2000000 } })).toMatchObject({ label: "Overpaid", amount: 150000, tone: "back" });
    expect(of(withOwnPrice(paid, "a", { price: 350000, why: "Cancelled" }))).toMatchObject({ label: "To give back", amount: 1500000 });
    expect(of(withOwnPrice(paid, "a", { price: 1850000, why: "Cancelled" }))).toMatchObject({ label: "Cancelled", amount: 1850000, tone: "plain" });
    expect(of(withOwnPrice(pay, "a", { price: 0 }))).toMatchObject({ label: "Nothing to pay", amount: 0 });
  });
});

describe("a traveller's own copy", () => {
  it("keeps a refund out of what they have paid, though the copy leaves out its amount", () => {
    let pay: TripPay = { price: 1000000, currency: "INR", due: "2027-01-01", paid: {} };
    pay = withRecord(pay, rec("a", { amount: 1000000 }));
    pay = withRecord(pay, rec("a", { refund: 400000, date: "2026-12-20", method: "cash" }));
    for (const mine of [ownPay(pay, "a"), pay]) {
      const v = ownView(mine, "a", TODAY);
      expect(v.standing).toMatchObject({ paid: 600000, owes: 400000 });
      expect(v.records.map((r) => [r.amount, r.refund || 0, r.date])).toEqual([
        [1000000, 0, "2026-12-10"],
        [0, 400000, "2026-12-20"],
      ]);
    }
  });
  it("is unchanged when nothing was given back, and shows nothing paid when all of it was", () => {
    let pay: TripPay = { price: 1000000, currency: "INR", paid: {} };
    pay = withRecord(pay, rec("a", { amount: 300000 }));
    expect(ownView(ownPay(pay, "a"), "a", TODAY)).toMatchObject({ standing: { paid: 300000 }, records: [{ amount: 300000 }] });
    pay = withRecord(pay, rec("a", { refund: 300000 }));
    expect(ownView(ownPay(pay, "a"), "a", TODAY).standing).toMatchObject({ paid: 0, owes: 1000000 });
  });
});

describe("the printed receipt", () => {
  it("lists every payment and adds up to what is left", () => {
    const trip = tkas();
    let pay = trip.pay!;
    const last = rec("m21", { amount: 800000, date: TODAY, ref: " TX 9 " });
    pay = withRecord(pay, last);
    const r = receiptOf(trip, pay, { id: "m21" }, last.id, fmt, TODAY);
    expect(r).toMatchObject({ trip: "Kashi yatra, 8 to 13 January", price: { label: "Trip price", amount: "₹18,500" }, stamped: false, paidOn: null });
    expect(r.payments).toEqual([
      { label: "10 December, UPI", amount: "₹9,250" },
      { label: "28 December, UPI", amount: "₹8,000", now: true, ref: "TX 9" },
    ]);
    expect(r.bottom).toMatchObject({ label: "Left to pay", amount: 125000 });
  });
  it("is stamped with the day the last payment came in, once all of it has", () => {
    const trip = tkas();
    expect(receiptOf(trip, trip.pay!, { id: "m0" }, null, fmt, TODAY)).toMatchObject({ stamped: true, paidOn: "2026-12-10" });
    expect(stampDay("2026-12-10")).toBe("10 Dec 2026");
  });
  it("has a line for money from before payments were kept one by one, and for a refund", () => {
    const old: TripPay = { price: 1000000, currency: "INR", paid: { m0: 400000 } };
    expect(receiptOf(kashi(1, old), old, { id: "m0" }, null, fmt, TODAY).payments).toEqual([{ label: "Recorded earlier", amount: "₹4,000" }]);
    const more = withOwnPrice(withRecord(old, rec("m0", { refund: 100000, method: "cash" })), "m0", { price: 1000000, why: "Single room" });
    const r = receiptOf(kashi(1, more), more, { id: "m0" }, null, fmt, TODAY);
    expect(r.payments.map((p) => [p.label, p.amount])).toEqual([
      ["Recorded earlier", "₹4,000"],
      ["Refund, 10 December, Cash", "−₹1,000"],
    ]);
    expect(r.price.label).toBe("Price, single room");
    expect(r.bottom.amount).toBe(700000);
    expect(recordsOf(more, "m0")).toHaveLength(2);
  });
});

describe("days and amounts as they are written", () => {
  it("adds the year only to a day that is far off", () => {
    expect(day("2027-01-01")).toBe("1 January");
    expect(day("2028-01-01")).toBe("1 January 2028");
    vi.stubGlobal("navigator", { language: "en-US" });
    forgetDateStyle();
    expect(day("2027-01-01")).toBe("January 1");
    expect(day("2028-01-01")).toBe("January 1, 2028");
    expect(stampDay("2026-12-10")).toBe("Dec 10, 2026");
  });
  it("an amount put in its box is read back as the same amount, in every currency", () => {
    for (const c of CURRENCIES)
      for (const v of [100, 50000, 145000, 1850000, 11850000, 5180000000, 1234567800]) {
        expect([c, v, parseRupees(amountText(v, c), c)]).toEqual([c, v, v]);
      }
    expect(amountText(1850050, "INR")).toBe("18,500.50");
    expect(parseRupees("18,500.50")).toBe(1850050);
  });
});
