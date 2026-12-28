import { describe, expect, it } from "vitest";
import { payChange, withPrivate } from "../agencyPrivate";
import { mergeField } from "../merge";
import type { Member, PayRecord, Trip, TripPay } from "../types";
import { copiesToSend, ownCopies, ownPay } from "./copies";
import { paidOf, recordsOf, setRecordGone, standing, withOwnPrice, withRecord } from "./plan";

const TREK: TripPay = { price: 145_000, currency: "USD", due: "2027-03-01", paid: {}, parts: [{ amount: 30_000, due: "2027-01-10" }], how: { upi: "", link: "https://pay.samplehimal.example", bank: "Sample Himal Treks, account ending 4471" } };
const rec = (id: string, memberId: string, amount: number, over: Partial<PayRecord> = {}): PayRecord => ({ id, memberId, amount, date: "2027-01-05", method: "bank", at: 1, ...over });
const m = (id: string, name: string, userId: string | null = null): Member => ({ id, name, color: "indigo", userId, role: "member" });
const members = [m("m0", "Sample Himal Treks", "agent"), m("lead", "Pasang Sherpa", "u-lead"), m("ob", "Olivia Bennett", "u-olivia"), m("jw", "James Whitfield", "u-james"), m("lo", "Liam O'Connor")];
const trip = (pay: TripPay | null, over: Partial<Trip> = {}) => ({ id: "t", ownerId: "agent", agency: { ownerId: "agent", name: "Sample Himal Treks", leaders: ["u-lead"] }, members, ...(pay ? { pay } : {}), ...over }) as Trip;

let PAY = withOwnPrice(TREK, "jw", { price: 120_000, why: "Early bird" });
PAY = withRecord(PAY, rec("r1", "ob", 145_000, { note: "Paid in the office, asked for a window seat" }));
PAY = withRecord(PAY, rec("r2", "jw", 30_000, { ref: "TX-88", by: "agent" }));
PAY = setRecordGone(withRecord(PAY, rec("r3", "jw", 99_000)), "r3", true);

describe("a traveller's own copy of the payments", () => {
  it("holds their price, the plan, their payments and how to pay", () => {
    const mine = ownPay(PAY, "jw");
    expect(mine).toEqual({
      price: 120_000,
      currency: "USD",
      due: "2027-03-01",
      paid: { jw: 30_000 },
      parts: [{ amount: 30_000, due: "2027-01-10" }],
      own: { jw: { price: 120_000, why: "Early bird" } },
      records: { r2: { id: "r2", memberId: "jw", amount: 30_000, date: "2027-01-05", method: "bank", ref: "TX-88", at: 1 } },
      how: TREK.how,
    });
    // The same sums come out of the copy as out of the whole record
    expect(standing(mine, "jw", "2027-01-20")).toEqual(standing(PAY, "jw", "2027-01-20"));
  });

  it("holds money given back, so a refunded traveller does not look fully paid", () => {
    const back = withRecord(PAY, rec("r4", "jw", 0, { refund: 10_000 }));
    const mine = ownPay(back, "jw");
    expect(mine.records!.r4.refund).toBe(10_000);
    expect(standing(mine, "jw", "2027-01-20")).toEqual(standing(back, "jw", "2027-01-20"));
  });

  it("holds nobody else's amounts, and none of the organiser's notes", () => {
    const text = JSON.stringify(ownPay(PAY, "jw"));
    expect(text).not.toContain("ob");
    expect(text).not.toContain("145000,\"date\"");
    expect(text).not.toContain("window seat");
    expect(JSON.stringify(ownPay(PAY, "ob"))).not.toContain("window seat");
    // A deleted payment is not in it either
    expect(text).not.toContain("r3");
  });

  it("is made for the paying travellers who have joined, by their user id", () => {
    expect(Object.keys(ownCopies(trip(PAY))).sort()).toEqual(["u-james", "u-olivia"]);
    expect(ownCopies(trip(null))).toEqual({});
  });

  it("only what changed is written again, and a copy for someone who left is removed", () => {
    const now = ownCopies(trip(PAY));
    expect(copiesToSend(trip(PAY), now)).toEqual({ set: {}, drop: [] });
    const next = withRecord(PAY, rec("r4", "jw", 10_000));
    const todo = copiesToSend(trip(next), { ...now, "u-gone": ownPay(PAY, "lo") });
    expect(Object.keys(todo.set)).toEqual(["u-james"]);
    expect(paidOf(todo.set["u-james"], "jw")).toBe(40_000);
    expect(todo.drop).toEqual(["u-gone"]);
  });
});

describe("what each person sees of the payments", () => {
  it("a traveller's phone shows their own copy as the trip's payments", () => {
    const seen = withPrivate(trip(null), { pay: null, mine: ownPay(PAY, "jw"), feedback: {} }, "u-james");
    expect(seen.pay?.paid).toEqual({ jw: 30_000 });
    expect(recordsOf(seen.pay!, "ob")).toEqual([]);
  });

  it("a traveller with no copy yet sees no payments, even on an old record that still has them", () => {
    expect(withPrivate(trip(PAY), { pay: null, feedback: {} }, "u-james").pay).toBeUndefined();
  });

  it("the people who run the trip see the whole record", () => {
    for (const uid of ["agent", "u-lead"]) expect(withPrivate(trip(null), { pay: PAY, mine: null, feedback: {} }, uid).pay).toEqual(PAY);
  });
});

describe("saving a change to the payments", () => {
  it("sends only the record that was added, so two leaders recording at once both stay", () => {
    const after = withRecord(PAY, rec("r5", "lo", 30_000));
    expect(payChange(PAY, after)).toEqual({ paid: { lo: 30_000 }, tallied: { lo: 30_000 }, records: { r5: after.records!.r5 } });
  });

  it("sends the plan, an own price and how to pay only when they change", () => {
    expect(payChange(PAY, PAY)).toEqual({});
    expect(payChange(PAY, { ...PAY, parts: [] })).toEqual({ parts: [] });
    expect(payChange(PAY, withOwnPrice(PAY, "jw", null))).toEqual({ own: { jw: null } });
    expect(payChange(PAY, { ...PAY, how: { ...PAY.how, bank: "" } })).toEqual({ how: { upi: "", link: "https://pay.samplehimal.example", bank: "" } });
    // A trip from before plans: nothing new is written for it
    const old: TripPay = { price: 100, currency: "INR", due: null, paid: { a: 1 } };
    expect(payChange(old, { ...old, paid: { a: 2 } })).toEqual({ paid: { a: 2 } });
  });

  it("an edit that takes the reference out writes it as empty, so it goes away in the database too", () => {
    const edited = withRecord(PAY, { ...PAY.records!.r2, ref: "" });
    expect(payChange(PAY, edited).records?.r2.ref).toBe("");
  });

  it("on a trip record itself, two people's records and own prices are merged one by one", () => {
    const mine = withRecord(PAY, rec("a1", "lo", 10_000));
    const theirs = withOwnPrice(withRecord(PAY, rec("b1", "ob", 5_000)), "lo", { price: 50_000 });
    const merged = mergeField("pay", PAY, mine, theirs)!;
    expect(Object.keys(merged.records ?? {}).sort()).toEqual(["a1", "b1", "r1", "r2", "r3"]);
    expect(merged.own?.lo).toEqual({ price: 50_000, why: "" });
  });
});
