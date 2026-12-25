import { describe, expect, it } from "vitest";
import { canEditPlan } from "./agency";
import { moveOut, payChange, withPrivate } from "./agencyPrivate";
import type { Trip, TripFeedback, TripPay } from "./types";

const fb = (overall: number): TripFeedback => ({ overall, stay: 0, food: 0, leader: 0, text: "", at: 1 });
const pay = (paid: Record<string, number>): TripPay => ({ price: 100, currency: "INR", paid });
const trip = (over: Partial<Trip> = {}) =>
  ({
    id: "t",
    ownerId: "agent",
    agency: { ownerId: "agent", name: "Sahyadri", leaders: ["lead"] },
    members: [
      { id: "m1", userId: "asha" },
      { id: "m2", userId: "ravi" },
      { id: "m3", userId: null },
    ],
    ...over,
  }) as Trip;

describe("what each person sees of an agency trip", () => {
  const old = trip({ pay: pay({ m1: 50 }), feedback: { m1: fb(5), m2: fb(2) } });
  it("a traveller sees no payments and only their own answers, even on an old record", () => {
    const seen = withPrivate(old, null, "asha");
    expect(seen.pay).toBeUndefined();
    expect(seen.feedback).toEqual({ m1: fb(5) });
  });
  it("the agency and its leaders see everything", () => {
    for (const uid of ["agent", "lead"]) {
      const seen = withPrivate(trip(), { pay: pay({ m1: 70 }), feedback: { ravi: fb(3), "m-m3": fb(4) } }, uid);
      expect(seen.pay?.paid).toEqual({ m1: 70 });
      expect(seen.feedback).toEqual({ m2: fb(3), m3: fb(4) });
    }
  });
  it("leaves an ordinary trip alone", () => {
    const t = trip({ agency: null });
    expect(withPrivate(t, null, "asha")).toBe(t);
  });
});

describe("moving old records out of the trip", () => {
  it("keeps newer private amounts and adds the ones only the trip had", () => {
    const m = moveOut(trip({ pay: pay({ m1: 50, m2: 10 }), feedback: { m1: fb(5), m2: fb(2), m3: fb(1) } }), { pay: pay({ m1: 80 }), feedback: { asha: fb(4) } });
    expect(m?.pay?.paid).toEqual({ m1: 80, m2: 10 });
    expect(m?.feedback).toEqual({ ravi: fb(2), "m-m3": fb(1) });
  });
  it("has nothing to do once they are gone", () => expect(moveOut(trip(), { pay: null, feedback: {} })).toBeNull());
});

it("a payment writes only the traveller it is for", () => {
  expect(payChange(pay({ m1: 50, m2: 10 }), pay({ m1: 80, m2: 10 }))).toEqual({ paid: { m1: 80 } });
  expect(payChange(null, pay({ m1: 1 }))).toEqual(pay({ m1: 1 }));
});

it("only the agency and its leaders edit an agency plan; everyone edits a friends' plan", () => {
  expect(["agent", "lead", "asha"].map((u) => canEditPlan(trip(), u))).toEqual([true, true, false]);
  expect(canEditPlan(trip({ agency: null }), "asha")).toBe(true);
});
