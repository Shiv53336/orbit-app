import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { payState } from "../agency";
import { forgetDateStyle } from "../dates";
import { formatMoney, parseRupees } from "../money";
import { CURRENCIES, type Member, type PayRecord, type Trip, type TripPay } from "../types";
import { ownPay } from "./copies";
import { payCsv } from "./export";
import { recordsOf, standing, withOwnPrice, withRecord } from "./plan";
import { receiptText } from "./remind";
import { amountText, bottomLine, byName, paidAndFree, leadingBottom, leadingLine, owingGroups, owingLine, ownView, paidLine, payDay, payTotals, receiptOf, stampDay, typedAmount, typedNote, typedZero } from "./view";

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

  it("the amount beside a group is what its title says: what is overdue is the same on the ticket and over the list", () => {
    const trip = tkas();
    const steps = { ...trip.pay!, parts: [{ amount: 500000, due: "2026-12-10" }] };
    const state = payState({ ...trip, pay: steps }, TODAY);
    const groups = owingGroups(state, day);
    // 3 people with nothing paid: 5,000 each is overdue, though each owes 18,500 in all
    expect(groups.map((g) => [g.title, g.late, g.rows.length, g.sum])).toEqual([
      ["Overdue since 10 December", true, 3, 15000_00],
      ["Due by 1 January", false, 4, 37000_00],
    ]);
    expect(groups[0].sum).toBe(payTotals(state).late);
    expect(state.due).toBe(3 * 18500_00 + 37000_00);
    // Before the first date: what is due by it, not all that is owed
    expect(owingGroups(payState({ ...trip, pay: steps }, "2026-12-01"), day)[0]).toMatchObject({ title: "Still to pay", sum: state.due });
    expect(owingGroups(payState(kashi(2, { ...steps, paid: {}, records: {} }), "2026-12-01"), day)[0]).toMatchObject({ title: "Due by 10 December", sum: 10000_00 });
    expect(owingGroups(payState(kashi(2, { price: 100, currency: "INR", paid: {} }), TODAY), day)[0].title).toBe("No due date");
  });
});

describe("someone who paid and leads the trip now", () => {
  /** m0 (paid 18,500) and m21 (paid 9,250) have joined; `leaders` run the trip */
  const led = (leaders: string[], toLead: string[] = []): Trip => {
    const t = tkas();
    return { ...t, agency: { ...t.agency!, leaders, toLead: toLead.map((member) => ({ id: "c", member })) }, members: t.members.map((m) => (m.id === "m0" || m.id === "m21" ? { ...m, name: m.id === "m0" ? "Mahesh Gokhale" : "Rohini Sathe", userId: `u-${m.id}` } : m)) };
  };

  it("owes nothing, and the money stays in the total", () => {
    const before = payState(led([]), TODAY);
    const full = payState(led(["u-m0"]), TODAY);
    // Paid in full: nothing on the ticket moves but the count of clients
    expect([full.received, full.due, payTotals(full).price]).toEqual([before.received, before.due, payTotals(before).price]);
    expect(full.full).toHaveLength(20);
    expect(full.leading).toEqual([{ member: expect.objectContaining({ id: "m0" }), paid: 1850000 }]);
    // Half paid: the other half is not owed any more
    const half = payState(led(["u-m21"]), TODAY);
    expect([half.received, half.due, payTotals(half).price]).toEqual([before.received, before.due - 925000, payTotals(before).price - 925000]);
    for (const s of [before, full, half]) expect(s.received + s.due - payTotals(s).over).toBe(payTotals(s).price);
  });

  it("is said with their name and who they are now, also before they have joined", () => {
    const t = led(["u-m0"], ["m3"]);
    const [a, b] = payState(t, TODAY).leading;
    expect(leadingLine(t, a.member, a.paid, fmt)).toBe("Mahesh leads this trip now, paid ₹18,500");
    expect(leadingLine(t, b.member, b.paid, fmt)).toBe("m3 is picked to lead this trip, paid ₹18,500");
    expect(leadingBottom(t, a.member, a.paid)).toMatchObject({ label: "Paid", amount: 1850000, tone: "plain" });
  });

  it("is in the file with every payment, and in no one's count twice", () => {
    const csv = payCsv(led(["u-m21"]), TODAY);
    expect(csv).toContain("Rohini Sathe,,9250.00,,,Leads this trip now");
    expect(csv).toContain("Rohini Sathe,2026-12-10,Payment,9250.00,UPI,,");
    expect(csv.match(/Rohini Sathe/g)).toHaveLength(2);
    const paid = csv.split("\r\n").slice(3, 31).map((l) => Number(l.split(",")[2]));
    expect(paid.reduce((n, x) => n + x, 0)).toBe(425500);
  });

  it("has a receipt with what came in and nothing to pay", () => {
    const t = led(["u-m21"]);
    const who = t.members.find((m) => m.id === "m21")!;
    const r = receiptOf(t, t.pay!, who, null, fmt, TODAY);
    expect(r).toMatchObject({ price: null, stamped: false, bottom: { label: "Paid", amount: 925000 } });
    const text = receiptText(t, who.name, recordsOf(t.pay!, "m21")[0], standing(t.pay!, "m21", TODAY), fmt, TODAY, false);
    expect(text).toContain("Paid so far: ₹9,250.");
    expect(text).not.toContain("Still to pay");
  });

  it("money with no record of its own, from someone who left, is in the file too", () => {
    const t = tkas();
    expect(payCsv({ ...t, pay: { ...t.pay!, paid: { ...t.pay!.paid, gone: 5000 } } }, TODAY)).toContain("No longer on the trip,,50.00,,50.00,");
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
  it("says each later step with its own date, the same as the step list", () => {
    const three = { ...pay, parts: [{ amount: 500000, due: "2026-12-10" }, { amount: 600000, due: "2027-01-02" }] };
    const s = standing(three, "a", TODAY);
    expect(s.steps.map((x) => [x.amount, x.due])).toEqual([[500000, "2026-12-10"], [600000, "2027-01-02"], [750000, "2027-01-06"]]);
    expect(of(three).note).toBe("₹5,000 overdue since 10 December, then ₹6,000 by 2 January, then ₹7,500 by 6 January");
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
    const r = receiptOf(trip, pay, person("m21"), last.id, fmt, TODAY);
    expect(r).toMatchObject({ trip: "Kashi yatra, 8 to 13 January", price: { label: "Trip price", amount: "₹18,500" }, stamped: false, paidOn: null });
    expect(r.payments).toEqual([
      { label: "10 December, UPI", amount: "₹9,250" },
      { label: "28 December, UPI", amount: "₹8,000", now: true, ref: "TX 9" },
    ]);
    expect(r.bottom).toMatchObject({ label: "Left to pay", amount: 125000 });
  });
  it("is stamped with the day the last payment came in, once all of it has", () => {
    const trip = tkas();
    expect(receiptOf(trip, trip.pay!, person("m0"), null, fmt, TODAY)).toMatchObject({ stamped: true, paidOn: "2026-12-10" });
    expect(stampDay("2026-12-10")).toBe("10 Dec 2026");
  });
  it("has a line for money from before payments were kept one by one, and for a refund", () => {
    const old: TripPay = { price: 1000000, currency: "INR", paid: { m0: 400000 } };
    expect(receiptOf(kashi(1, old), old, person("m0"), null, fmt, TODAY).payments).toEqual([{ label: "Recorded earlier", amount: "₹4,000" }]);
    const more = withOwnPrice(withRecord(old, rec("m0", { refund: 100000, method: "cash" })), "m0", { price: 1000000, why: "Single room" });
    const r = receiptOf(kashi(1, more), more, person("m0"), null, fmt, TODAY);
    expect(r.payments.map((p) => [p.label, p.amount])).toEqual([
      ["Recorded earlier", "₹4,000"],
      ["Refund, 10 December, Cash", "−₹1,000"],
    ]);
    expect(r.price?.label).toBe("Price, single room");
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
  it("half a yen is a whole one, and nothing is not an amount", () => {
    expect(typedAmount("1850.5", "JPY")).toBe(185100);
    expect(typedAmount("0.4", "JPY")).toBeNull();
    expect(typedAmount("1850.5", "INR")).toBe(185050);
    for (const zero of ["0", "0.00", "₹0", "०", ".0"]) expect([zero, typedZero(zero)]).toEqual([zero, true]);
    for (const some of ["", "10", "0.5", "abc"]) expect([some, typedZero(some)]).toEqual([some, false]);
    expect(typedNote("0", "INR")).toBe("Enter an amount above 0");
    expect(typedNote("0.4", "JPY")).toBe("Enter an amount above 0");
    expect(typedNote("0", "INR", "Free")).toBe("Free");
    expect(typedNote("abc", "INR")).toBe("Type the amount in figures only, like 1450.50");
    expect(typedNote("-5", "INR")).toBe("An amount can't be less than zero");
    expect(typedNote("1850", "INR")).toBeNull();
    expect(typedNote("", "INR")).toBeNull();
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

describe("who paid, who had nothing to pay, and the order of the list (AGP-7, AGP-12)", () => {
  const people = ["Ravi", "Asha", "Meera"].map((name, i) => ({ id: name, name, color: i, userId: null, role: "member" }) as unknown as Member);
  const trip = (pay: Partial<TripPay>) => ({ ownerId: "o", agency: null, members: people, pay: { price: 1000, currency: "INR", paid: {}, ...pay } }) as unknown as Trip;

  it("a price of 0 is not a payment", () => {
    const own = Object.fromEntries(people.map((p) => [p.id, { price: 0, why: "Cancelled" }]));
    expect(paidAndFree(payState(trip({ own }), "2026-12-29")).paid).toEqual([]);
    const some = paidAndFree(payState(trip({ own: { Ravi: { price: 0, why: "" } }, paid: { Asha: 1000 } }), "2026-12-29"));
    expect([some.paid, some.free].map((l) => l.map((r) => r.member.name))).toEqual([["Asha"], ["Ravi"]]);
  });

  it("those who owe stand from A to Z", () => {
    expect(byName(payState(trip({}), "2026-12-29").pending).map((r) => r.member.name)).toEqual(["Asha", "Meera", "Ravi"]);
  });
});
