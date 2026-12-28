import { describe, expect, it } from "vitest";
import { payState } from "../agency";
import { linkMember } from "../members";
import type { Member, PayRecord, Trip, TripPay } from "../types";
import { hasPayments, earlierId, movePay, paidOf, planParts, planProblem, priceOf, recordsOf, setRecordGone, situationOf, standing, stepLabels, stepsFor, withOwnPrice, withRecord } from "./plan";

/** Everest Base Camp trek: $1,450 each, $300 to book by 10 Jan, the balance by 1 Mar */
const TREK: TripPay = { price: 145_000, currency: "USD", due: "2027-03-01", paid: {}, parts: [{ amount: 30_000, due: "2027-01-10" }] };
const ONE_PRICE: TripPay = { price: 145_000, currency: "USD", due: "2027-03-05", paid: {} };
const rec = (id: string, memberId: string, amount: number, date: string | null = "2027-01-05", over: Partial<PayRecord> = {}): PayRecord => ({ id, memberId, amount, date, method: "bank", at: 1, ...over });
const m = (id: string, name: string, userId: string | null = null): Member => ({ id, name, color: "indigo", userId, role: "member" });

describe("a trip with one price and one date", () => {
  it("is one step: the whole price, due on the trip's date", () => {
    expect(stepsFor(ONE_PRICE, 145_000)).toEqual([{ label: "Trip price", amount: 145_000, due: "2027-03-05" }]);
    expect(stepsFor({ ...ONE_PRICE, due: null, parts: [] }, 145_000)).toEqual([{ label: "Trip price", amount: 145_000, due: null }]);
  });

  it("asks for everything that is left, exactly as before plans existed", () => {
    const s = standing({ ...ONE_PRICE, paid: { a: 30_000 } }, "a", "2027-02-01");
    expect(s).toMatchObject({ price: 145_000, paid: 30_000, owes: 115_000, late: 0, ask: 115_000, askBy: "2027-03-05", later: 0, own: false, why: "" });
    expect(situationOf(s)).toBe("due");
  });

  it("is overdue the day after the date, not on it", () => {
    expect(standing(ONE_PRICE, "a", "2027-03-05").late).toBe(0);
    const late = standing({ ...ONE_PRICE, paid: { a: 30_000 } }, "a", "2027-03-06");
    expect(late).toMatchObject({ late: 115_000, ask: 115_000, askBy: "2027-03-05", later: 0 });
    expect(situationOf(late)).toBe("late");
  });

  it("with no date, nothing is ever overdue", () => {
    const s = standing({ ...ONE_PRICE, due: null }, "a", "2030-01-01");
    expect(s).toMatchObject({ late: 0, ask: 145_000, askBy: null });
    expect(situationOf(s)).toBe("open");
  });

  it("someone who paid too much owes nothing", () => {
    expect(standing({ ...ONE_PRICE, paid: { a: 150_000 } }, "a", "2027-04-01")).toMatchObject({ paid: 150_000, owes: 0, late: 0, ask: 0, later: 0 });
  });
});

describe("a booking amount and a balance", () => {
  it("names the two steps and gives the balance the trip's last date", () => {
    expect(stepsFor(TREK, 145_000)).toEqual([
      { label: "Booking amount", amount: 30_000, due: "2027-01-10" },
      { label: "Balance", amount: 115_000, due: "2027-03-01" },
    ]);
  });

  it("before anything is paid, only the booking amount is due now", () => {
    const s = standing(TREK, "a", "2027-01-02");
    expect(s).toMatchObject({ owes: 145_000, late: 0, ask: 30_000, askBy: "2027-01-10", later: 115_000, rest: [{ amount: 115_000, due: "2027-03-01" }] });
    expect(s.steps.map((x) => x.state)).toEqual(["due", "later"]);
  });

  it("with the booking amount recorded, the reminder asks for the balance by its own date, not for everything at once", () => {
    const s = standing({ ...TREK, paid: { a: 30_000 } }, "a", "2027-01-20");
    expect(s).toMatchObject({ paid: 30_000, owes: 115_000, late: 0, ask: 115_000, askBy: "2027-03-01", later: 0, rest: [] });
    expect(s.steps.map((x) => [x.label, x.paid, x.left, x.state])).toEqual([
      ["Booking amount", 30_000, 0, "paid"],
      ["Balance", 0, 115_000, "due"],
    ]);
  });

  it("a booking amount that did not come by its date is overdue; the balance is still not due", () => {
    const s = standing({ ...TREK, paid: { a: 10_000 } }, "a", "2027-01-11");
    expect(s).toMatchObject({ late: 20_000, ask: 20_000, askBy: "2027-01-10", later: 115_000, rest: [{ amount: 115_000, due: "2027-03-01" }] });
    expect(s.steps.map((x) => x.state)).toEqual(["late", "later"]);
  });

  it("after the last date everything unpaid is overdue", () => {
    const s = standing({ ...TREK, paid: { a: 30_000 } }, "a", "2027-03-02");
    expect(s).toMatchObject({ late: 115_000, ask: 115_000, askBy: "2027-03-01", later: 0 });
    expect(s.steps.map((x) => x.state)).toEqual(["paid", "late"]);
  });

  it("a payment bigger than the booking amount runs on into the balance", () => {
    const s = standing({ ...TREK, paid: { a: 50_000 } }, "a", "2027-01-20");
    expect(s.steps.map((x) => [x.paid, x.left])).toEqual([[30_000, 0], [20_000, 95_000]]);
    expect(s.ask).toBe(95_000);
  });

  it("a booking amount with no date is asked for now and is never overdue by itself", () => {
    const pay = { ...TREK, parts: [{ amount: 30_000, due: null }] };
    expect(standing(pay, "a", "2027-02-01")).toMatchObject({ late: 0, ask: 30_000, askBy: null, later: 115_000 });
    // Once the balance date has passed, all of it should have come in
    expect(standing(pay, "a", "2027-03-02")).toMatchObject({ late: 145_000, ask: 145_000, askBy: "2027-03-01", later: 0 });
  });
});

describe("up to four instalments", () => {
  const pay: TripPay = { price: 400_000, currency: "MYR", due: "2027-04-01", paid: {}, parts: [{ amount: 100_000, due: "2027-01-01" }, { amount: 100_000, due: "2027-02-01" }, { amount: 100_000, due: "2027-03-01" }] };

  it("numbers them, the last one being what is left", () => {
    expect(stepLabels(3)).toEqual(["Instalment 1", "Instalment 2", "Instalment 3", "Instalment 4"]);
    expect(stepsFor(pay, 400_000).map((s) => [s.label, s.amount, s.due])).toEqual([
      ["Instalment 1", 100_000, "2027-01-01"],
      ["Instalment 2", 100_000, "2027-02-01"],
      ["Instalment 3", 100_000, "2027-03-01"],
      ["Instalment 4", 100_000, "2027-04-01"],
    ]);
  });

  it("works out overdue, due now and not due yet from the dates", () => {
    const s = standing({ ...pay, paid: { a: 150_000 } }, "a", "2027-02-10");
    expect(s.steps.map((x) => x.state)).toEqual(["paid", "late", "later", "later"]);
    // The two steps still to come: 1,000 by March and 1,000 by April, never 2,000 by March
    expect(s).toMatchObject({ late: 50_000, ask: 50_000, askBy: "2027-02-01", later: 200_000, rest: [{ amount: 100_000, due: "2027-03-01" }, { amount: 100_000, due: "2027-04-01" }] });
  });

  it("what comes later is always the step list's own amounts and dates, and makes up the rest", () => {
    const dates = ["2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01"];
    for (const paid of [0, 1, 99_999, 100_000, 150_000, 250_000, 399_999, 400_000, 500_000])
      for (const today of ["2026-12-01", "2027-01-15", "2027-02-10", "2027-03-15", "2027-05-01"])
        for (const gap of [0, 1, 2, 3, 9]) {
          const parts = [100_000, 60_000, 90_000].map((amount, i) => ({ amount, due: i === gap ? null : dates[i] }));
          const s = standing({ price: 400_000, due: gap === 3 ? null : dates[3], paid: { a: paid }, parts }, "a", today);
          expect(s.rest).toEqual(s.steps.filter((x) => x.state === "later").map((x) => ({ amount: x.left, due: x.due })));
          expect(s.rest.reduce((n, r) => n + r.amount, 0)).toBe(s.later);
          expect(s.ask + s.later).toBe(s.owes);
        }
  });

  it("keeps to three steps before the balance and ignores empty ones", () => {
    expect(planParts({ parts: [{ amount: 0 }, { amount: 1 }, { amount: 2 }, { amount: 3 }, { amount: 4 }] }).map((p) => p.amount)).toEqual([1, 2, 3]);
  });
});

describe("a price of their own", () => {
  const pay = withOwnPrice(withOwnPrice(TREK, "kid", { price: 20_000, why: " Child " }), "solo", { price: 175_000, why: "Single room" });

  it("is used for that person only, with its reason", () => {
    expect(priceOf(pay, "kid")).toBe(20_000);
    expect(priceOf(pay, "solo")).toBe(175_000);
    expect(priceOf(pay, "a")).toBe(145_000);
    expect(standing(pay, "kid", "2027-01-02")).toMatchObject({ price: 20_000, own: true, why: "Child" });
  });

  it("puts the difference in the balance, and never asks for more than their price", () => {
    expect(stepsFor(pay, priceOf(pay, "solo")).map((s) => s.amount)).toEqual([30_000, 145_000]);
    // A child at $200 with a $300 booking amount: one step of $200, on the booking date
    expect(stepsFor(pay, priceOf(pay, "kid"))).toEqual([{ label: "Booking amount", amount: 20_000, due: "2027-01-10" }]);
  });

  it("a free place owes nothing", () => {
    const free = withOwnPrice(TREK, "baby", { price: 0, why: "Infant" });
    expect(standing(free, "baby", "2027-05-01")).toMatchObject({ price: 0, owes: 0, late: 0, ask: 0 });
  });

  it("goes back to the trip's price", () => {
    expect(priceOf(withOwnPrice(pay, "kid", null), "kid")).toBe(145_000);
  });
});

describe("payment records", () => {
  it("several per person add up, oldest first", () => {
    let pay = withRecord(TREK, rec("r2", "a", 50_000, "2027-02-01", { method: "card", ref: " TX-88 ", note: " second " }));
    pay = withRecord(pay, rec("r1", "a", 30_000, "2027-01-05", { method: "cash" }));
    expect(recordsOf(pay, "a").map((r) => [r.id, r.amount, r.method])).toEqual([["r1", 30_000, "cash"], ["r2", 50_000, "card"]]);
    expect(pay.records?.r2).toMatchObject({ ref: "TX-88", note: "second" });
    expect(paidOf(pay, "a")).toBe(80_000);
    // The plain amount other screens and older versions read stays in step
    expect(pay.paid.a).toBe(80_000);
  });

  it("an edit replaces the record with the same id", () => {
    const pay = withRecord(withRecord(TREK, rec("r1", "a", 30_000)), rec("r1", "a", 35_000, "2027-01-06", { method: "upi" }));
    expect(recordsOf(pay, "a")).toHaveLength(1);
    expect(paidOf(pay, "a")).toBe(35_000);
    expect(pay.records?.r1).toMatchObject({ date: "2027-01-06", method: "upi" });
  });

  it("deleting takes it out of the total, and undo brings it back", () => {
    const pay = withRecord(withRecord(TREK, rec("r1", "a", 30_000)), rec("r2", "a", 20_000));
    const gone = setRecordGone(pay, "r1", true);
    expect(paidOf(gone, "a")).toBe(20_000);
    expect(gone.paid.a).toBe(20_000);
    expect(recordsOf(gone, "a").map((r) => r.id)).toEqual(["r2"]);
    const back = setRecordGone(gone, "r1", false);
    expect(paidOf(back, "a")).toBe(50_000);
    expect(recordsOf(back, "a").map((r) => r.id)).toEqual(["r1", "r2"]);
    // The only record deleted: nothing has been paid, not the old plain amount
    expect(paidOf(setRecordGone(withRecord(TREK, rec("r1", "a", 30_000)), "r1", true), "a")).toBe(0);
  });

  it("an amount written down before records were kept becomes a record of its own, not lost", () => {
    const old: TripPay = { ...ONE_PRICE, paid: { a: 30_000 } };
    expect(paidOf(old, "a")).toBe(30_000);
    const pay = withRecord(old, rec("r1", "a", 20_000));
    expect(paidOf(pay, "a")).toBe(50_000);
    expect(pay.records?.[earlierId("a")]).toMatchObject({ amount: 30_000, date: null, note: "Recorded earlier" });
    // Two phones doing this at once write the same record, so it is counted once
    expect(Object.keys(withRecord(old, rec("r9", "a", 1)).records ?? {})).toContain(earlierId("a"));
  });

  it("two leaders recording for the same person at once: both payments count", () => {
    const a = withRecord(TREK, rec("r1", "x", 30_000));
    const b = withRecord(TREK, rec("r2", "x", 20_000));
    // The database keeps both records; the plain total is whichever phone wrote last
    const merged: TripPay = { ...a, records: { ...a.records, ...b.records }, paid: b.paid };
    expect(paidOf(merged, "x")).toBe(50_000);
  });
});

describe("the payments list", () => {
  const members = [m("m0", "Sample Himal Treks", "agent"), m("ob", "Olivia Bennett", "u1"), m("jw", "James Whitfield", "u2"), m("lo", "Liam O'Connor"), m("kid", "Noah Bennett")];
  const trip = (pay: TripPay) => ({ ownerId: "agent", agency: { ownerId: "agent", name: "Sample Himal Treks" }, members, pay }) as unknown as Trip;
  let pay = withOwnPrice(TREK, "kid", { price: 72_500, why: "Child" });
  pay = withRecord(pay, rec("r1", "ob", 145_000));
  pay = withRecord(pay, rec("r2", "jw", 30_000));

  it("totals follow each person's own price and plan", () => {
    const s = payState(trip(pay), "2027-01-20");
    expect(s.received).toBe(175_000);
    // James owes the balance, Liam everything, the child their own lower price
    expect(s.due).toBe(115_000 + 145_000 + 72_500);
    expect(s.full.map((r) => r.member.name)).toEqual(["Olivia Bennett"]);
    expect(s.pending.map((r) => [r.member.name, r.ask, r.askBy])).toEqual([["James Whitfield", 115_000, "2027-03-01"]]);
    // The booking amount was due on 10 Jan: only that part is overdue
    expect(s.overdue.map((r) => [r.member.name, r.late, r.owes])).toEqual([["Liam O'Connor", 30_000, 145_000], ["Noah Bennett", 30_000, 72_500]]);
  });

  it("nobody is overdue before the first date", () => {
    expect(payState(trip(pay), "2027-01-10").overdue).toEqual([]);
  });
});

describe("checking a plan before it is saved", () => {
  it("accepts a plan whose dates run forward and whose amounts fit the price", () => {
    expect(planProblem(145_000, [{ amount: 30_000, due: "2027-01-10" }], "2027-03-01")).toBeNull();
    expect(planProblem(145_000, [{ amount: 30_000, due: null }], null)).toBeNull();
    expect(planProblem(145_000, [], "2027-03-01")).toBeNull();
  });

  it("says what is wrong otherwise", () => {
    expect(planProblem(145_000, [{ amount: 150_000, due: null }], null)).toBe("The booking amount is more than the price.");
    expect(planProblem(145_000, [{ amount: 100_000 }, { amount: 100_000 }], null)).toBe("The instalments add up to more than the price.");
    expect(planProblem(145_000, [{ amount: 30_000, due: "2027-03-01" }], "2027-03-01")).toBe("Each date has to come after the one before it.");
    expect(planProblem(145_000, [{ amount: 30_000, due: "2027-02-01" }, { amount: 30_000, due: "2027-01-01" }], null)).toBe("Each date has to come after the one before it.");
  });
});

describe("a name on the list turns out to be someone who joined", () => {
  it("their payments and their own price follow them", () => {
    let pay = withOwnPrice(TREK, "listed", { price: 100_000, why: "Early bird" });
    pay = withRecord(pay, rec("r1", "listed", 30_000));
    const moved = movePay(pay, "listed", "joined")!;
    expect(recordsOf(moved, "joined").map((r) => r.id)).toEqual(["r1"]);
    expect(recordsOf(moved, "listed")).toEqual([]);
    expect(paidOf(moved, "joined")).toBe(30_000);
    expect(paidOf(moved, "listed")).toBe(0);
    expect(priceOf(moved, "joined")).toBe(100_000);
    expect(priceOf(moved, "listed")).toBe(145_000);
  });

  it("plain amounts from older versions are added up as before", () => {
    const moved = movePay({ ...ONE_PRICE, paid: { listed: 40_000, joined: 5_000 } }, "listed", "joined")!;
    expect(moved.paid).toEqual({ listed: 0, joined: 45_000 });
    expect(moved.records).toBeUndefined();
  });

  it("a plain amount on one side and records on the other still add up", () => {
    const withRecs = withRecord(ONE_PRICE, rec("r1", "listed", 30_000));
    expect(paidOf(movePay({ ...withRecs, paid: { ...withRecs.paid, joined: 5_000 } }, "listed", "joined")!, "joined")).toBe(35_000);
    const other = withRecord({ ...ONE_PRICE, paid: { listed: 40_000 } }, rec("r2", "joined", 10_000));
    expect(paidOf(movePay(other, "listed", "joined")!, "joined")).toBe(50_000);
  });

  it("is nothing to do when the name had no payments and no price of its own", () => {
    expect(movePay(TREK, "listed", "joined")).toBeNull();
  });

  it("linking two members carries it over", () => {
    const pay = withRecord(TREK, rec("r1", "m2", 30_000));
    const patch = linkMember({ members: [m("m2", "Liam O'Connor"), m("x1", "Liam", "u9")], pay }, "m2", "x1");
    expect(paidOf(patch.pay!, "x1")).toBe(30_000);
    expect(patch.pay!.paid).toEqual({ m2: 0, x1: 30_000 });
  });
});

describe("a tour leader's phone with the version from before payment records", () => {
  /** What that version writes: a new total, and nothing else */
  const oldApp = (pay: TripPay, id: string, got: number): TripPay => ({ ...pay, paid: { ...pay.paid, [id]: (pay.paid[id] ?? 0) + got } });
  const base = withRecord(ONE_PRICE, rec("r1", "a", 40_000));

  it("money taken there counts, and shows as a payment", () => {
    const after = oldApp(base, "a", 10_000);
    expect(paidOf(after, "a")).toBe(50_000);
    expect(recordsOf(after, "a").map((r) => r.amount).sort()).toEqual([10_000, 40_000]);
    expect(standing(after, "a", "2027-01-01").owes).toBe(95_000);
  });

  it("stays when the next payment is recorded, and is counted once however many phones catch up", () => {
    const after = oldApp(base, "a", 10_000);
    const one = withRecord(after, rec("r2", "a", 5_000));
    const two = withRecord(after, rec("r3", "a", 7_000));
    expect(paidOf(one, "a")).toBe(55_000);
    expect(one.paid.a).toBe(55_000);
    // Both phones' changes on the server: the caught-up record has one id
    const both = { ...one, records: { ...one.records, ...two.records } };
    expect(paidOf({ ...both, paid: two.paid, tallied: two.tallied }, "a")).toBe(62_000);
    expect(paidOf(oldApp(one, "a", 1_000), "a")).toBe(56_000);
  });

  it("can be deleted like any other payment, and moves with the person when they are linked", () => {
    const after = oldApp(base, "a", 10_000);
    const extra = recordsOf(after, "a").find((r) => r.amount === 10_000)!;
    const gone = setRecordGone(after, extra.id, true);
    expect(paidOf(gone, "a")).toBe(40_000);
    expect(paidOf(setRecordGone(gone, extra.id, false), "a")).toBe(50_000);
    const moved = movePay(after, "a", "b")!;
    expect([paidOf(moved, "a"), paidOf(moved, "b")]).toEqual([0, 50_000]);
    expect(paidOf(oldApp(moved, "b", 2_000), "b")).toBe(52_000);
  });
});

describe("more than the price, and a currency that stays", () => {
  const pay = { price: 100000, paid: {}, records: { r1: { id: "r1", memberId: "m1", amount: 1000000, date: "2027-01-05", method: "cash", by: "u", at: 1 } } } as unknown as TripPay;
  it("1,000 owed with 10,000 typed is overpaid by 9,000, not plainly paid in full", () => {
    const s = standing(pay, "m1", "2027-01-10");
    expect(s).toMatchObject({ owes: 0, over: 900000, paid: 1000000 });
    expect(standing(pay, "m2", "2027-01-10").over).toBe(0);
    expect(standing({ ...pay, records: { r1: { ...pay.records!.r1, amount: 100000 } } }, "m1", "2027-01-10").over).toBe(0);
  });
  it("the currency is fixed once money is written down, and free again when that payment is deleted", () => {
    expect(hasPayments(null)).toBe(false);
    expect(hasPayments({ paid: {} })).toBe(false);
    expect(hasPayments(pay)).toBe(true);
    expect(hasPayments({ paid: {}, records: { r1: { ...pay.records!.r1, gone: true } } })).toBe(false);
    expect(hasPayments({ paid: { m1: 500 } })).toBe(true);
  });
});


describe("money from someone removed from the trip", () => {
  const m = (id: string, userId: string | null): Member => ({ id, name: id, color: "indigo", userId, role: "member" });
  it("is not dropped from the books: it is shown apart from the travellers' total", () => {
    const pay = { price: 100000, paid: {}, records: { r1: { id: "r1", memberId: "m1", amount: 100000, at: 1 }, r2: { id: "r2", memberId: "gone", amount: 40000, at: 2 } } } as unknown as TripPay;
    const trip = { ownerId: "agency", agency: { ownerId: "agency", name: "X" }, members: [m("m0", "agency"), m("m1", "u1"), m("m2", null)], pay } as unknown as Trip;
    const state = payState(trip, "2027-01-10");
    expect(state.received).toBe(100000);
    expect(state.fromLeft).toEqual({ amount: 40000, people: 1 });
    // Nobody removed: nothing to say
    expect(payState({ ...trip, pay: { ...pay, records: { r1: pay.records!.r1 } } } as Trip, "2027-01-10").fromLeft).toEqual({ amount: 0, people: 0 });
  });
});
