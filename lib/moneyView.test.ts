import { describe, expect, it } from "vitest";
import { computeLedger, expenseShares, tripCurrencies } from "./money";
import { billText, byDay, dayLabel, dayShort, dueWords, listNames, onLatest, remindText, shortNames, stampDate, tripBill, type Bill, summaryText } from "./moneyView";
import type { CurrencyCode, Expense, Member, Payment } from "./types";

const person = (id: string, name: string, was?: string[]): Member => ({ id, name, color: "indigo", userId: `u_${id}`, role: "member", ...(was ? { was } : {}) });
const four = [person("shiv", "Shiv Rao"), person("asha", "Asha Rao"), person("rohan", "Rohan Patil"), person("meera", "Meera Patil")];
let at = 0;
const exp = (title: string, paise: number, paidBy: string, day: number | null = 1, x: Partial<Expense> = {}): Expense => ({ id: title, tripId: "t", title, amountPaise: paise, category: "Food", paidBy, splitAmong: [], day, createdAt: ++at, createdBy: "u_shiv", ...x });
const pay = (from: string, to: string, paise: number, currency?: CurrencyCode): Payment => ({ id: `p${++at}`, tripId: "t", from, to, amountPaise: paise, createdAt: at, createdBy: "u_shiv", ...(currency ? { currency } : {}) });

/** The rule of a bill: read downwards it comes to what is still to pay. */
function addsUp(bill: Bill) {
  for (const s of bill.sections) {
    const n = (l: { amount: number }[]) => l.reduce((a, x) => a + x.amount, 0);
    const left = s.share - s.paid - n(s.sent) + n(s.got) + s.small;
    const dues = bill.dues.filter((d) => d.currency === s.currency);
    expect(n(s.lines)).toBe(s.share);
    expect(left).toBe(n(dues.filter((d) => d.kind === "owe")) - n(dues.filter((d) => d.kind === "owed")));
  }
}

const varanasi = [
  exp("Airport cab", 1800_00, "shiv", 1),
  exp("BrijRama Palace", 42000_00, "asha", 1),
  exp("Aarti boat seats", 2400_00, "rohan", 1),
  exp("Dinner", 5200_00, "shiv", 1),
  exp("Sunrise boat", 3000_00, "shiv", 2),
  exp("Breakfast", 640_00, "meera", 2),
];

describe("tripBill", () => {
  it("is the same figures as the ledger, and adds up", () => {
    const bill = tripBill(four, varanasi, [], ["INR"], "shiv");
    const [s] = bill.sections;
    expect(s.lines.map((l) => [l.label, l.amount])).toEqual([
      ["Breakfast", 160_00],
      ["Sunrise boat", 750_00],
      ["Dinner", 1300_00],
      ["Aarti boat seats", 600_00],
      ["BrijRama Palace", 10500_00],
      ["Airport cab", 450_00],
    ]);
    expect([s.share, s.paid, s.small]).toEqual([13760_00, 10000_00, 0]);
    expect(bill.dues).toEqual([{ currency: "INR", kind: "owe", who: "Asha", amount: 3760_00, transfer: { from: "shiv", to: "asha", amountPaise: 3760_00 } }]);
    expect(bill.square).toBe(false);
    for (const m of four) addsUp(tripBill(four, varanasi, [], ["INR"], m.id));
  });

  it("shows what was sent and received, and is square once it is paid", () => {
    const paid = pay("shiv", "asha", 3760_00);
    const mine = tripBill(four, varanasi, [paid], ["INR"], "shiv");
    expect(mine.sections[0].sent).toEqual([{ id: paid.id, label: "Asha", amount: 3760_00 }]);
    expect(mine.square).toBe(true);
    expect(mine.lastPaid).toBe(paid.createdAt);
    addsUp(mine);
    const hers = tripBill(four, varanasi, [paid], ["INR"], "asha");
    expect(hers.sections[0].got).toEqual([{ id: paid.id, label: "Shiv", amount: 3760_00 }]);
    expect(hers.dues.map((d) => [dueWords(d), d.amount])).toEqual([
      ["Meera owes you", 13120_00],
      ["Rohan owes you", 11360_00],
    ]);
    addsUp(hers);
  });

  it("keeps currencies apart, one section each, with everything still open at the end", () => {
    const all = [...varanasi, exp("Ramen", 4000_00, "rohan", 3, { currency: "JPY" }), exp("Metro", 1000_00, "rohan", 3, { currency: "JPY", splitAmong: ["asha", "rohan"] })];
    const bill = tripBill(four, all, [], tripCurrencies(all), "shiv");
    expect(bill.sections.map((s) => [s.currency, s.lines.length, s.share])).toEqual([
      ["INR", 6, 13760_00],
      ["JPY", 1, 1000_00],
    ]);
    expect(bill.dues.map((d) => [d.currency, dueWords(d), d.amount])).toEqual([
      ["INR", "You owe Asha", 3760_00],
      ["JPY", "You owe Rohan", 1000_00],
    ]);
    addsUp(bill);
  });

  it("leaves out a currency you had no part in", () => {
    const all = [...varanasi, exp("Metro", 1000_00, "rohan", 3, { currency: "JPY", splitAmong: ["asha", "rohan"] })];
    expect(tripBill(four, all, [], ["INR", "JPY"], "shiv").sections.map((s) => s.currency)).toEqual(["INR"]);
    // and still has one section when you had no part in anything
    const none = tripBill(four, [exp("Gift", 500_00, "asha", 1, { splitAmong: ["asha", "rohan"] })], [], ["INR"], "shiv");
    expect(none.sections).toHaveLength(1);
    expect([none.square, none.lastPaid]).toEqual([true, null]);
  });

  it("says what is too small for anyone to pay, so that it still adds up", () => {
    const bill = tripBill(four, [exp("Mint", 1, "asha", 1, { splitAmong: ["shiv"] })], [], ["INR"], "shiv");
    expect([bill.sections[0].small, bill.square]).toEqual([-1, true]);
    addsUp(bill);
  });

  it("holds exact, shares and odd splits to the last paisa", () => {
    const odd = [
      exp("Rooms", 1000_01, "asha", 1, { splitMode: "shares", shareUnits: { shiv: 2, asha: 1, rohan: 1 } }),
      exp("Shop", 999_99, "shiv", 1, { splitMode: "exact", splitAmong: ["shiv", "meera"], exactShares: { shiv: 333_33, meera: 666_66 } }),
      exp("Tea", 100, "rohan", null),
    ];
    for (const m of four) {
      const bill = tripBill(four, odd, [pay("meera", "asha", 200_00)], ["INR"], m.id);
      expect(bill.sections[0].share).toBe(computeLedger(four, odd, [], "INR").shares[m.id]);
      addsUp(bill);
    }
  });

  it("counts dozens of people who owe one person as one line", () => {
    const crowd = Array.from({ length: 30 }, (_, i) => person(`m${i}`, `Person ${i}`));
    const bill = tripBill(crowd, [exp("Bus", 30_00 * 30, "m0")], [], ["INR"], "m0");
    expect(bill.dues).toHaveLength(1);
    expect([dueWords(bill.dues[0]), bill.dues[0].amount]).toEqual(["29 people owe you", 30_00 * 29]);
    addsUp(bill);
  });

  it("reads money logged for a name before it was linked to an account", () => {
    const linked = [person("shiv", "Shiv Rao", ["old"]), four[1]];
    const all = [exp("Taxi", 400_00, "old"), exp("Food", 1000_00, "asha", 1, { splitAmong: ["old", "asha"] })];
    const bill = tripBill(linked, all, [pay("old", "asha", 100_00)], ["INR"], "shiv");
    expect([bill.sections[0].paid, bill.sections[0].sent.length]).toEqual([400_00, 1]);
    expect(bill.sections[0].lines.find((l) => l.label === "Food")?.amount).toBe(expenseShares(all[1], linked).shiv);
    addsUp(bill);
  });
});

describe("billText", () => {
  it("names people instead of saying you", () => {
    const text = billText(tripBill(four, varanasi, [], ["INR"], "shiv"), "Varanasi with family", "Shiv");
    expect(text).toContain("Varanasi with family\nShiv's share");
    expect(text).toContain("Sunrise boat: ₹750\n");
    expect(text).toContain("Shiv owes Asha ₹3,760");
    expect(text).not.toMatch(/\byou\b/i);
  });
});

describe("shortNames", () => {
  it("uses first names, and more of the name only where two people share it", () => {
    const n = shortNames([person("a", "Asha Rao"), person("b", "asha Patil"), person("c", "Meera Shah"), person("d", "Ravi Kumar"), person("e", "Ravi Khan"), person("f", "Madonna")]);
    expect(["a", "b", "c", "d", "e", "f"].map(n)).toEqual(["Asha R.", "asha P.", "Meera", "Ravi Kumar", "Ravi Khan", "Madonna"]);
    expect(n("gone")).toBeUndefined();
  });
});

describe("listNames", () => {
  it("joins names and counts the rest", () => {
    expect(listNames([])).toBe("");
    expect(listNames(["Asha"])).toBe("Asha");
    expect(listNames(["Asha", "Ravi"])).toBe("Asha and Ravi");
    expect(listNames(["Asha", "Ravi", "Meera"])).toBe("Asha, Ravi and Meera");
    expect(listNames(["Asha", "Ravi", "Meera", "Tom", "Ana"])).toBe("Asha, Ravi and 3 others");
  });
});

describe("byDay", () => {
  it("puts the latest day first and undated expenses last, with each day's total", () => {
    const groups = byDay([...varanasi, exp("Visa", 100_00, "shiv", null)]);
    expect(groups.map((g) => [g.day, g.items.length, g.total])).toEqual([
      [2, 2, 3640_00],
      [1, 4, 51400_00],
      [null, 1, 100_00],
    ]);
    expect(groups[0].items[0].title).toBe("Breakfast");
  });
});

describe("day words", () => {
  const d = new Date(2026, 11, 28, 12);
  it("follow the phone's order of day and month", () => {
    expect(dayLabel(d, "en-GB")).toBe("Monday 28 December");
    expect(dayLabel(d, "en-US")).toBe("Monday, December 28");
    expect(dayShort(d, 9, "en-GB")).toBe("Monday 28");
    expect(stampDate(d.getTime(), "en-GB")).toBe("28 Dec 2026");
  });
});

describe("remindText", () => {
  it("says who, how much, for what and how to pay", () => {
    const [due] = tripBill(four, varanasi, [], ["INR"], "asha").dues;
    expect(remindText(due, "Asha", "Varanasi with family", "asha@upi")).toBe("Hi Meera, your part of the costs of Varanasi with family is still open: ₹13,120 to Asha.\nUPI ID: asha@upi");
    expect(remindText(due, "Asha", "Varanasi with family")).not.toContain("UPI");
  });
  it("asks a crowd together", () => {
    expect(remindText({ who: "29 people", amount: 87000, currency: "INR", transfer: null }, "Asha", "Ooty")).toBe("Hi everyone, 29 people still have a part of the costs of Ooty open, ₹870 in all to Asha. Your own amount is in Orbit, under Expenses.");
  });
});

describe("onLatest", () => {
  const opened = exp("Dinner", 500_00, "asha", 1, { splitAmong: ["shiv", "asha"], splitMode: "equal", stopId: null });
  const typed = (x: Partial<Expense> = {}) => ({ ...opened, ...x });
  it("keeps what someone else changed meanwhile, where this person changed nothing", () => {
    const latest = { ...opened, title: "Dinner by the river", paidBy: "rohan", day: 2, stopId: "s1" };
    expect(onLatest(opened, typed({ amountPaise: 700_00 }), latest)).toMatchObject({ title: "Dinner by the river", paidBy: "rohan", day: 2, stopId: "s1", amountPaise: 700_00 });
  });
  it("this person's own change wins over the same thing changed by someone else", () => {
    expect(onLatest(opened, typed({ title: "Supper" }), { ...opened, title: "Lunch" }).title).toBe("Supper");
  });
  it("never mixes one person's amount with another's split", () => {
    const latest = { ...opened, amountPaise: 900_00, splitMode: "exact" as const, exactShares: { shiv: 400_00, asha: 500_00 } };
    const out = onLatest(opened, typed({ amountPaise: 700_00 }), latest);
    expect([out.amountPaise, out.splitMode, out.exactShares ?? null]).toEqual([700_00, "equal", null]);
    // and takes all of the other's when only the name was changed here
    expect(onLatest(opened, typed({ title: "Supper" }), latest)).toMatchObject({ title: "Supper", amountPaise: 900_00, splitMode: "exact", exactShares: { shiv: 400_00, asha: 500_00 } });
  });
});

it("the bill and the message of an agency's trip name the people who shared the cost", () => {
  const costs = [exp("Bus", 400_000, "asha", 1, { splitAmong: four.map((m) => m.id) }), exp("Tea", 90_000, "shiv", 1, { splitAmong: ["shiv", "rohan", "meera"] })];
  const bill = tripBill(four, costs, [], ["INR"], "shiv", true);
  expect(bill.dues.map((d) => [d.kind, d.transfer?.from, d.transfer?.to, d.amount])).toEqual([["owe", "shiv", "asha", 100_000], ["owed", "rohan", "shiv", 30_000], ["owed", "meera", "shiv", 30_000]]);
  const [s] = bill.sections;
  expect(s.share - s.paid).toBe(100_000 - 60_000);
  expect(s.small).toBe(0);
  const text = summaryText("Bali", four, costs, [], ["INR"], 3, true);
  expect(text).toContain("Rohan Patil pays Shiv Rao ₹300");
  expect(text).toContain("Shiv Rao pays Asha Rao ₹1,000");
  expect(summaryText("Bali", four, costs, [], ["INR"])).not.toContain("pays Shiv Rao");
});
