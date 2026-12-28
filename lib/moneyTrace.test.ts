import { describe, expect, it } from "vitest";
import { activityFor } from "./activity";
import { EDITS_KEPT, editLines, expenseEdit, removalEntry, removalLine, removals, withEdit } from "./moneyTrace";
import type { Expense, Member, Payment, Trip } from "./types";

const m = (id: string, name: string, userId: string | null): Member => ({ id, name, color: "indigo", userId, role: "member" });
const members = [m("m1", "Asha Rao", "u1"), m("m2", "Ravi", "u2"), m("m3", "Meera", "u3")];
const NOW = 1_800_000_000_000;
const dinner = (over: Partial<Expense> = {}): Expense => ({ id: "e1", tripId: "t", title: "Dinner", amountPaise: 50000, category: "Food", paidBy: "m2", splitAmong: ["m1", "m2", "m3"], day: 1, createdAt: NOW - 5000, createdBy: "u2", ...over }) as Expense;

describe("an edit to an expense leaves its trace", () => {
  it("500 becoming 5,000 is kept with who did it and what it was", () => {
    const before = dinner();
    const edit = expenseEdit(before, { ...before, amountPaise: 500000 }, "u1", NOW)!;
    expect(edit).toEqual({ at: NOW, by: "u1", amountPaise: 50000 });
    const after = dinner({ amountPaise: 500000, edits: withEdit(before.edits, edit) });
    expect(editLines(after, members)).toEqual([{ at: NOW, text: "Asha changed the amount from ₹500 to ₹5,000" }]);
  });

  it("who paid, the split and the name are traced too; saving with nothing changed is not an edit", () => {
    const before = dinner();
    expect(expenseEdit(before, { ...before }, "u1", NOW)).toBeNull();
    // The same people in another order is the same split
    expect(expenseEdit(before, { ...before, splitAmong: ["m3", "m2", "m1"] }, "u1", NOW)).toBeNull();
    expect(expenseEdit(before, { ...before, paidBy: "m1", splitAmong: ["m1", "m2"], title: "Dinner at Fisherman's" }, "u1", NOW)).toEqual({ at: NOW, by: "u1", title: "Dinner", paidBy: "m2", split: true });
    expect(expenseEdit(before, { ...before, currency: "USD" }, "u1", NOW)).toEqual({ at: NOW, by: "u1", currency: "INR", amountPaise: 50000 });
  });

  it("several edits read back in order, newest first, and only the last ten are kept", () => {
    let e = dinner();
    for (const [amount, by, at] of [[60000, "u1", NOW], [70000, "u3", NOW + 1000]] as const) {
      const edit = expenseEdit(e, { ...e, amountPaise: amount }, by, at)!;
      e = { ...e, amountPaise: amount, edits: withEdit(e.edits, edit) };
    }
    expect(editLines(e, members).map((l) => l.text)).toEqual(["Meera changed the amount from ₹600 to ₹700", "Asha changed the amount from ₹500 to ₹600"]);
    let edits = e.edits;
    for (let i = 0; i < 20; i++) edits = withEdit(edits, { at: NOW + i, by: "u1", amountPaise: i });
    expect(edits).toHaveLength(EDITS_KEPT);
  });
});

describe("what was taken out of the books", () => {
  const paid: Payment = { id: "p1", tripId: "t", from: "m2", to: "m3", amountPaise: 30000, createdAt: NOW, createdBy: "u2" };
  it("a deleted expense and a removed settle-up are written down with who did it", () => {
    const gone = removalEntry("l1", "u1", NOW, { expense: dinner() });
    expect(gone).toMatchObject({ kind: "expense_deleted", itemId: "e1", title: "Dinner", amountPaise: 50000, by: "u1", from: "m2", tripId: "t" });
    expect(removalLine(gone, members)).toBe("Asha deleted Dinner (₹500, paid by Ravi)");
    expect(removalLine(removalEntry("l2", "u1", NOW, { payment: paid }), members)).toBe("Asha removed a settle-up: Ravi to Meera, ₹300");
  });

  it("one put back with Undo is no longer a removal; removed again later, it is", () => {
    const del = removalEntry("l1", "u1", NOW, { expense: dinner() });
    const undo = removalEntry("l2", "u1", NOW + 2000, { expense: dinner() }, true);
    expect(removals([del, undo])).toEqual([]);
    const again = removalEntry("l3", "u3", NOW + 9000, { expense: dinner() });
    expect(removals([del, undo, again]).map((l) => l.id)).toEqual(["l3"]);
    expect(removals([del, removalEntry("l4", "u1", NOW, { payment: paid })]).map((l) => l.id).sort()).toEqual(["l1", "l4"]);
  });
});

describe("the bell", () => {
  const trip = { id: "t", name: "Goa", ownerId: "u2", members, memberUserIds: ["u1", "u2", "u3"] } as unknown as Trip;
  const none = { docs: [], photos: [], bookings: [] };
  it("names the person who added an expense, and the payer when that is someone else", () => {
    const byAsha = dinner({ createdBy: "u1" });
    expect(activityFor(trip, "u3", { ...none, expenses: [byAsha] }, NOW).map((i) => i.title)).toEqual(["Asha added Dinner (paid by Ravi)"]);
    expect(activityFor(trip, "u3", { ...none, expenses: [dinner()] }, NOW).map((i) => i.title)).toEqual(["Ravi added Dinner"]);
  });

  it("tells the others when an expense is changed or taken out, not the person who did it", () => {
    const before = dinner();
    const changed = dinner({ amountPaise: 500000, edits: [expenseEdit(before, { ...before, amountPaise: 500000 }, "u1", NOW - 1000)!] });
    const log = [removalEntry("l1", "u1", NOW - 500, { expense: dinner({ id: "e2", title: "Taxi" }) })];
    const forRavi = activityFor(trip, "u2", { ...none, expenses: [changed], moneyLog: log }, NOW).map((i) => i.title);
    expect(forRavi).toEqual(["Asha deleted Taxi (₹500, paid by Ravi)", "Asha changed the amount from ₹500 to ₹5,000: Dinner"]);
    const forAsha = activityFor(trip, "u1", { ...none, expenses: [changed], moneyLog: log }, NOW).map((i) => i.title);
    expect(forAsha).toEqual(["Ravi added Dinner"]);
  });
});
