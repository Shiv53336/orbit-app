import { linkMember } from "./members";
import { CURRENCIES } from "./types";
import { describe, expect, it } from "vitest";
import { sampleOwed, coinOf, stillOwed, MAX_AMOUNT_MINOR, amountChars, amountNote, computeLedger, directDebts, currencyForLocale, currencyMeta, currencyOf, expenseNow, memberNow, settlementId, expenseShares, formatINR, formatMoney, parseRupees, readAmount, simplifyDebts, splitByUnits, splitLabel, splitShares, tripCurrencies } from "./money";
import type { Expense, Member, Payment } from "./types";

const members: Member[] = ["shiv", "aarav", "rohan", "priya"].map((id, i) => ({
  id,
  name: id,
  color: "indigo",
  userId: i === 0 ? "u_shiv" : null,
  role: i === 0 ? "owner" : "member",
}));

function exp(id: string, rupees: number, paidBy: string, splitAmong: string[] = []): Expense {
  return { id, tripId: "t", title: id, amountPaise: rupees * 100, category: "Food", paidBy, splitAmong, day: 1, createdAt: 0, createdBy: "u_shiv" };
}

describe("parseRupees", () => {
  it("parses rupees into integer paise", () => {
    expect(parseRupees("1500")).toBe(150000);
    expect(parseRupees("₹1,250.5")).toBe(125050);
    expect(parseRupees("0.01")).toBe(1);
  });
  it("rejects junk and non-positive values", () => {
    expect(parseRupees("")).toBeNull();
    expect(parseRupees("abc")).toBeNull();
    expect(parseRupees("0")).toBeNull();
    expect(parseRupees("-500")).toBeNull();
    expect(parseRupees("1e5")).toBeNull();
    expect(parseRupees("1.2345")).toBeNull();
    expect(parseRupees("1,4500")).toBeNull();
  });
});

describe("typing money the way people write it", () => {
  const read = (s: string, c: Parameters<typeof readAmount>[1] = "USD") => readAmount(s, c);

  it("takes a currency sign or code in front or behind, and spaces", () => {
    expect(parseRupees("$1,450", "USD")).toBe(145000);
    expect(parseRupees("RM 8,900", "MYR")).toBe(890000);
    expect(parseRupees("RM8900", "MYR")).toBe(890000);
    expect(parseRupees("USD 1,450.50", "USD")).toBe(145050);
    expect(parseRupees("1450 USD", "USD")).toBe(145000);
    expect(parseRupees("24,99 €", "EUR")).toBe(2499);
    expect(parseRupees("Rs. 500", "NPR")).toBe(50000);
    expect(parseRupees("Rs.500/-", "INR")).toBe(50000);
    expect(parseRupees("S$ 12.5", "SGD")).toBe(1250);
    expect(parseRupees(" 1 450,50 ", "EUR")).toBe(145050);
    expect(parseRupees("1\u202f450,50", "EUR")).toBe(145050);
    expect(parseRupees("1'450.50", "EUR")).toBe(145050);
  });

  it("reads both decimal styles when both marks are there: the later one is the decimal mark", () => {
    expect(read("8.900,00")).toEqual({ minor: 890000, check: false });
    expect(read("8,900.00")).toEqual({ minor: 890000, check: false });
    expect(read("1.234.567,89")).toEqual({ minor: 123456789, check: false });
    expect(read("1,234,567.8")).toEqual({ minor: 123456780, check: false });
    expect(read("1,234.567")).toBeNull();
    expect(read("1.234,567")).toBeNull();
    expect(read("1,234.56.78")).toBeNull();
  });

  it("never turns a European 12,50 into 1,250", () => {
    expect(read("12,50", "EUR")).toEqual({ minor: 1250, check: true });
    expect(read("12,5", "EUR")).toEqual({ minor: 1250, check: true });
    expect(read("0,5", "EUR")).toEqual({ minor: 50, check: true });
    expect(read("12.50", "EUR")).toEqual({ minor: 1250, check: false });
    expect(amountNote("12,50", "EUR")).toBe("Read as €12.50");
  });

  it("takes a mark followed by exactly three digits as a thousands mark, and says so for a dot", () => {
    expect(read("1,450")).toEqual({ minor: 145000, check: false });
    expect(read("8.900", "MYR")).toEqual({ minor: 890000, check: true });
    expect(amountNote("8.900", "MYR")).toBe("Read as RM 8,900");
    expect(read("1.234", "INR")).toEqual({ minor: 123400, check: true });
    expect(read("999,999")).toEqual({ minor: 99999900, check: false });
    // Three digits that can't be a thousands group: a decimal mark, kept only when nothing is lost
    expect(read("0.500")).toEqual({ minor: 50, check: true });
    expect(read("1234.500")).toEqual({ minor: 123450, check: true });
    expect(read("0.125")).toBeNull();
    expect(read("1234,567")).toBeNull();
    expect(read("0,500")).toEqual({ minor: 50, check: true });
  });

  it("reads Indian lakh grouping", () => {
    expect(read("1,45,000", "INR")).toEqual({ minor: 14500000, check: false });
    expect(read("₹12,34,567.50", "INR")).toEqual({ minor: 123456750, check: false });
    expect(read("1,00,00,000", "INR")).toEqual({ minor: 1000000000, check: false });
    // Half-typed or uneven groups are still read, with the reading shown
    expect(read("1,45,00", "INR")).toEqual({ minor: 1450000, check: true });
    expect(amountNote("1,45,00", "INR")).toBe("Read as ₹14,500");
    expect(read("12,34.56", "INR")).toEqual({ minor: 123456, check: true });
  });

  it("reads digits typed in other scripts", () => {
    expect(parseRupees("١٢٥٠", "AED")).toBe(125000);
    expect(parseRupees("१,४५,०००", "INR")).toBe(14500000);
    expect(parseRupees("١٢٫٥٠", "AED")).toBe(1250);
  });

  it("flags decimals in a currency that has none", () => {
    expect(read("1500", "JPY")).toEqual({ minor: 150000, check: false });
    expect(read("12.50", "JPY")).toEqual({ minor: 1250, check: true });
  });

  it("says nothing for a plain amount, and how to type it when it can't be read", () => {
    expect(amountNote("", "USD")).toBeNull();
    expect(amountNote("1450", "USD")).toBeNull();
    expect(amountNote("$1,450.50", "USD")).toBeNull();
    expect(amountNote("12.", "USD")).toBeNull();
    expect(amountNote("1,4500", "USD")).toBe("Type the amount in figures only, like 1450.50");
    expect(amountNote("abc", "USD")).toBeNull();
  });

  it("keeps both marks while typing, so 8.900,00 isn't cut to 8.90", () => {
    expect(amountChars("8.900,00")).toBe("8.900,00");
    expect(amountChars("RM 8,900")).toBe("8,900");
    expect(amountChars("$1,450.50")).toBe("1,450.50");
    expect(amountChars("١٢٥٠")).toBe("1250");
    expect(parseRupees(amountChars("8.900,00"), "MYR")).toBe(890000);
  });
});

describe("formatINR", () => {
  it("uses Indian digit grouping and hides zero paise", () => {
    expect(formatINR(4240000)).toBe("₹42,400");
    expect(formatINR(33333)).toBe("₹333.33");
  });
});

describe("splitShares", () => {
  it("keeps totals exact by giving leftover paise to the first members", () => {
    const s = splitShares(100, ["a", "b", "c"]);
    expect(s).toEqual({ a: 34, b: 33, c: 33 });
    expect(Object.values(s).reduce((x, y) => x + y, 0)).toBe(100);
  });
});

describe("computeLedger", () => {
  // The prototype's Himachal numbers: 42,400 total split 4 ways = 10,600 each.
  const expenses = [exp("cab", 24000, "shiv"), exp("villa", 11200, "priya"), exp("ropeway", 4400, "aarav"), exp("dinner", 2800, "rohan")];

  it("balances to zero and matches the prototype", () => {
    const l = computeLedger(members, expenses, []);
    expect(l.totalPaise).toBe(4240000);
    expect(l.shares.shiv).toBe(1060000);
    expect(l.balances).toEqual({ shiv: 1340000, priya: 60000, aarav: -620000, rohan: -780000 });
    expect(Object.values(l.balances).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it("suggests the minimal set of transfers", () => {
    const { transfers } = computeLedger(members, expenses, []);
    const sum = (id: string) => transfers.filter((t) => t.to === id).reduce((s, t) => s + t.amountPaise, 0) - transfers.filter((t) => t.from === id).reduce((s, t) => s + t.amountPaise, 0);
    expect(transfers.length).toBeLessThanOrEqual(3);
    expect(sum("shiv")).toBe(1340000);
    expect(sum("priya")).toBe(60000);
  });

  it("recorded payments settle the ledger, and new expenses still count afterwards", () => {
    const first = computeLedger(members, expenses, []);
    const payments: Payment[] = first.transfers.map((t, i) => ({ id: `p${i}`, tripId: "t", ...t, createdAt: 0, createdBy: "u_shiv" }));
    expect(computeLedger(members, expenses, payments).transfers).toEqual([]);

    const later = computeLedger(members, [...expenses, exp("chai", 400, "rohan")], payments);
    expect(later.balances.rohan).toBe(30000);
    expect(later.transfers.length).toBeGreaterThan(0);
  });

  it("only charges the people an expense is split among", () => {
    const l = computeLedger(members, [exp("taxi", 900, "shiv", ["shiv", "aarav", "rohan"])], []);
    expect(l.balances).toEqual({ shiv: 60000, aarav: -30000, rohan: -30000, priya: 0 });
  });

  it("ignores dust below 50 paise", () => {
    expect(simplifyDebts({ a: 30, b: -30 })).toEqual([]);
  });
});

describe("shares split", () => {
  const base: Expense = { ...exp("dinner", 1250, "shiv"), splitMode: "shares" };

  it("weights by shares — a couple counted as 2", () => {
    const e = { ...base, shareUnits: { shiv: 1, aarav: 2, rohan: 1, priya: 1 } };
    expect(expenseShares(e, members)).toEqual({ shiv: 25000, aarav: 50000, rohan: 25000, priya: 25000 });
  });

  it("keeps the parts adding up to the paisa", () => {
    const parts = splitByUnits(100000, [
      ["a", 1],
      ["b", 1],
      ["c", 1],
    ]);
    expect(Object.values(parts).reduce((s, v) => s + v, 0)).toBe(100000);
    expect(parts).toEqual({ a: 33334, b: 33333, c: 33333 });
  });

  it("leaves out people with 0 shares and ignores ex-members", () => {
    const e = { ...base, shareUnits: { shiv: 3, aarav: 0, ghost: 4, priya: 1 } };
    expect(expenseShares(e, members)).toEqual({ shiv: 93750, priya: 31250 });
    expect(splitLabel(e, members).text).toBe("By shares");
  });

  it("falls back to an equal split when no one has a share", () => {
    const e = { ...base, shareUnits: {} };
    expect(Object.keys(expenseShares(e, members))).toHaveLength(4);
  });
});

describe("currencies", () => {
  it("formats each currency with its symbol and decimals", () => {
    expect(formatMoney(4500, "USD")).toBe("$45");
    expect(formatMoney(4550, "EUR")).toBe("€45.50");
    expect(formatMoney(150000, "JPY")).toBe("¥1,500");
    expect(formatMoney(-125000)).toBe("−₹1,250");
  });

  it("keeps balances per currency — no mixing ₹ and $", () => {
    const expenses: Expense[] = [exp("fuel", 4000, "shiv"), { ...exp("ferry", 40, "aarav"), currency: "USD" }];
    const inr = computeLedger(members, expenses, [], "INR");
    const usd = computeLedger(members, expenses, [], "USD");
    expect(inr.totalPaise).toBe(400000);
    expect(usd.totalPaise).toBe(4000);
    expect(usd.balances.aarav).toBe(3000);
    expect(inr.balances.aarav).toBe(-100000);
  });

  it("applies a settle-up only to its own currency", () => {
    const expenses: Expense[] = [{ ...exp("ferry", 40, "aarav"), currency: "USD" }];
    const paid: Payment[] = [{ id: "p", tripId: "t", from: "shiv", to: "aarav", amountPaise: 1000, currency: "USD", createdAt: 0, createdBy: "u_shiv" }];
    expect(computeLedger(members, expenses, paid, "USD").balances.shiv).toBe(0);
    expect(computeLedger(members, expenses, paid, "INR").balances.shiv).toBe(0);
  });

  it("lists the trip's currencies, most used first and INR by default", () => {
    expect(tripCurrencies([])).toEqual(["INR"]);
    expect(tripCurrencies([{ currency: "USD" }, {}, { currency: "USD" }])).toEqual(["USD", "INR"]);
    expect(tripCurrencies([{ currency: "THB" }, {}])).toEqual(["INR", "THB"]);
  });
});

describe("first expense currency", () => {
  it("follows the phone's region", () => {
    expect(currencyForLocale("en-IN")).toBe("INR");
    expect(currencyForLocale("en-US")).toBe("USD");
    expect(currencyForLocale("en-GB")).toBe("GBP");
    expect(currencyForLocale("fr-FR")).toBe("EUR");
    expect(currencyForLocale("ja")).toBe("JPY"); // language only: the likely region
  });
  it("keeps INR only when the phone gives no region at all", () => {
    expect(currencyForLocale(undefined)).toBe("INR");
    expect(currencyForLocale("not a locale")).toBe("INR");
  });
});

describe("currencies around the world", () => {
  it("a phone outside the first twelve countries starts in its own currency, not in rupees", () => {
    const want: Record<string, string> = { "en-CA": "CAD", "de-CH": "CHF", "zh-CN": "CNY", "id-ID": "IDR", "vi-VN": "VND", "ko-KR": "KRW", "pt-BR": "BRL", "ar-SA": "SAR", "en-NZ": "NZD", "es-MX": "MXN", "en-ZA": "ZAR", "tr-TR": "TRY" };
    for (const [locale, code] of Object.entries(want)) expect([locale, currencyForLocale(locale)]).toEqual([locale, code]);
    expect(currencyForLocale("ar-KW")).toBe("KWD");
    for (const l of ["bg-BG", "sr-ME", "sq-XK", "fr-MC", "ca-AD"]) expect([l, currencyForLocale(l)]).toEqual([l, "EUR"]);
    // A country Orbit has no currency for: dollars, never rupees
    expect(currencyForLocale("en-AQ")).toBe("USD");
    expect(currencyForLocale("en-IN")).toBe("INR");
  });

  it("every currency in the list has its sign, its decimals and a home region", () => {
    for (const c of CURRENCIES) {
      const m = currencyMeta(c);
      expect([c, m.name.length > 2, m.symbol.length > 0, m.decimals === 0 || m.decimals === 2]).toEqual([c, true, true, true]);
    }
    expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
    expect(CURRENCIES.slice(0, 12)).toEqual(["INR", "USD", "EUR", "GBP", "AED", "THB", "SGD", "MYR", "LKR", "NPR", "AUD", "JPY"]);
  });

  it("writes them the way they are written: won and dong without decimals", () => {
    expect(formatMoney(4500000, "KRW" as never)).toBe("₩45,000");
    expect(formatMoney(125050, "CAD" as never)).toBe("CA$1,250.50");
    expect(formatMoney(125000, "CHF" as never)).toBe("CHF 1,250");
    expect(readAmount("45,000", "KRW" as never)?.minor).toBe(4500000);
  });

  it("a code this build doesn't know keeps its own balance and its own name, and is never read as rupees", () => {
    const newer = { currency: "QQQ" as never };
    expect(currencyOf(newer)).toBe("QQQ");
    expect(currencyOf({})).toBe("INR");
    expect(currencyOf({ currency: "not a code" as never })).toBe("INR");
    expect(formatMoney(125050, "QQQ" as never)).toBe("QQQ 1,250.50");
    expect(currencyMeta("QQQ")).toMatchObject({ name: "QQQ", decimals: 2 });
    // Its expenses stay out of the rupee ledger
    expect(tripCurrencies([{ currency: "INR" }, { currency: "INR" }, { currency: "QQQ" as never }])).toEqual(["INR", "QQQ"]);
  });
});

describe("money logged for a name on the list, after the organiser links the name to the person who joined", () => {
  const row = (id: string, userId: string | null, name = id): Member => ({ id, name, color: "indigo", userId, role: "member" });
  const before = [row("shiv", "u1"), row("asha", "u2"), row("meera", "u3"), row("ravi", null, "Ravi"), row("ravi2", "u4", "Ravi K")];
  const linked = linkMember({ members: before }, "ravi", "ravi2").members!;
  const paidByRavi = { ...exp("e1", 12000, "ravi"), splitAmong: ["shiv", "asha", "meera", "ravi"] };

  it("the link keeps the person's own id and remembers the name's", () => {
    expect(linked.map((m) => m.id)).toEqual(["shiv", "asha", "meera", "ravi2"]);
    expect(linked[3]).toMatchObject({ name: "Ravi", userId: "u4", was: ["ravi"] });
  });

  it("what the name paid is owed to the person: three people owe Ravi, and the transfers say so", () => {
    const l = computeLedger(linked, [paidByRavi], []);
    expect(l.balances).toEqual({ shiv: -300000, asha: -300000, meera: -300000, ravi2: 900000 });
    expect(l.paid.ravi2).toBe(1200000);
    expect(l.transfers.map((t) => [t.from, t.to, t.amountPaise])).toEqual([
      ["shiv", "ravi2", 300000],
      ["asha", "ravi2", 300000],
      ["meera", "ravi2", 300000],
    ]);
    expect(Object.values(l.balances).reduce((s, v) => s + v, 0)).toBe(0);
  });

  it("the same answer as before the link, apart from whose row it is", () => {
    const was = computeLedger(before.filter((m) => m.id !== "ravi2"), [paidByRavi], []);
    const now = computeLedger(linked, [paidByRavi], []);
    expect(now.balances.ravi2).toBe(was.balances.ravi);
    expect(now.totalPaise).toBe(was.totalPaise);
  });

  it("exact amounts, share counts and settle-ups under the old id follow too, added to the person's own", () => {
    const exact = { ...exp("e2", 1000, "shiv"), splitMode: "exact" as const, splitAmong: ["ravi", "ravi2"], exactShares: { ravi: 60000, ravi2: 40000 } };
    expect(expenseShares(exact, linked)).toEqual({ ravi2: 100000 });
    const units = { ...exp("e3", 900, "shiv"), splitMode: "shares" as const, splitAmong: ["shiv", "ravi"], shareUnits: { shiv: 1, ravi: 2 } };
    expect(expenseShares(units, linked)).toEqual({ shiv: 30000, ravi2: 60000 });
    const settled = computeLedger(linked, [paidByRavi], [{ id: "p1", tripId: "t", from: "shiv", to: "ravi", amountPaise: 300000, createdAt: 1, createdBy: "u1" }]);
    expect(settled.balances).toMatchObject({ shiv: 0, ravi2: 600000 });
    expect(memberNow(linked, "ravi")?.name).toBe("Ravi");
  });

  it("changes nothing on a trip where nobody was linked", () => {
    const plain = before.filter((m) => m.id !== "ravi2");
    expect(expenseNow(paidByRavi, plain)).toBe(paidByRavi);
  });
});

describe("a settle-up tapped on two phones", () => {
  const pay = (id: string, from: string, to: string, currency?: string) => ({ id, from, to, ...(currency ? { currency: currency as never } : {}) });

  it("gets the same id from the payer and the receiver, whichever way round they see it", () => {
    const a = settlementId({ from: "shiv", to: "asha" }, "INR", []);
    expect(settlementId({ from: "shiv", to: "asha" }, "INR", [])).toBe(a);
    expect(settlementId({ from: "asha", to: "shiv" }, "INR", [])).toBe(a);
    expect(a).toMatch(/^s[a-z0-9]{14}$/);
  });

  it("recorded on both phones it is one payment, so the debt is settled once and doesn't flip", () => {
    const owes = [exp("e1", 1000, "aarav", ["shiv", "aarav"])];
    const t = computeLedger(members, owes, []).transfers[0];
    const store = new Map<string, Payment>();
    for (const by of ["u_shiv", "u_aarav"]) {
      const id = settlementId(t, "INR", []); // neither phone has heard of the other's tap yet
      store.set(id, { id, tripId: "t", from: t.from, to: t.to, amountPaise: t.amountPaise, createdAt: 1, createdBy: by });
    }
    expect(store.size).toBe(1);
    const after = computeLedger(members, owes, [...store.values()]);
    expect([after.balances.shiv, after.balances.aarav, after.transfers]).toEqual([0, 0, []]);
  });

  it("the next settle-up between the same two, after this one is saved, is a new record", () => {
    const first = settlementId({ from: "shiv", to: "asha" }, "INR", []);
    const second = settlementId({ from: "shiv", to: "asha" }, "INR", [pay(first, "shiv", "asha")]);
    expect(second).not.toBe(first);
  });

  it("other people's settle-ups and other currencies don't change it", () => {
    const base = settlementId({ from: "shiv", to: "asha" }, "INR", []);
    expect(settlementId({ from: "shiv", to: "asha" }, "INR", [pay("x", "rohan", "asha"), pay("y", "shiv", "asha", "USD")])).toBe(base);
    expect(settlementId({ from: "shiv", to: "asha" }, "USD" as never, [])).not.toBe(base);
    expect(settlementId({ from: "shiv", to: "rohan" }, "INR", [])).not.toBe(base);
  });
});

describe("an amount too large to be meant", () => {
  it("is refused with a reason, instead of saved", () => {
    expect(readAmount("99,99,99,99,999")).toBeNull();
    expect(amountNote("99,99,99,99,999")).toMatch(/more than Orbit can keep/);
    expect(parseRupees("9999999999999")).toBeNull();
  });
  it("up to 100 crore still goes through, and ordinary amounts are untouched", () => {
    expect(readAmount("1,00,00,00,000")?.minor).toBe(MAX_AMOUNT_MINOR);
    expect(readAmount("1450.50")?.minor).toBe(145050);
    expect(amountNote("1450.50")).toBeNull();
  });
});

describe("a minus typed in an amount box", () => {
  it("stays in the box and is refused with the reason, instead of -50 being saved as 50", () => {
    expect(amountChars("-")).toBe("-");
    expect(amountChars("-50")).toBe("-50");
    expect(amountChars("\u221250.25")).toBe("-50.25");
    expect(amountChars("₹-1,450")).toBe("-1,450");
    expect(readAmount("-50")).toBeNull();
    expect(parseRupees(amountChars("-50"))).toBeNull();
    expect(amountNote("-50", "INR")).toBe("An amount can't be less than zero");
    expect(amountNote("-", "INR")).toBeNull();
  });
  it("a hyphen that isn't in front changes nothing", () => {
    expect(amountChars("50-")).toBe("50");
    expect(amountChars("1-450")).toBe("1450");
    expect(amountChars("1,450.50")).toBe("1,450.50");
    expect(amountNote("500/-", "INR")).toBeNull();
    expect(readAmount("500/-")?.minor).toBe(50000);
  });
});

describe("small amounts", () => {
  const M = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, name: `M${i}`, color: "indigo" as const, userId: null, role: "member" as const }));

  it("a currency with no smaller coin is split in whole units: 1,000 yen between three is 334, 333, 333", () => {
    expect(coinOf("JPY")).toBe(100);
    expect(coinOf("INR")).toBe(1);
    expect(coinOf(undefined)).toBe(1);
    expect(splitShares(100000, ["a", "b", "c"], coinOf("JPY"))).toEqual({ a: 33400, b: 33300, c: 33300 });
    expect(splitByUnits(100000, [["a", 2], ["b", 1]], coinOf("JPY"))).toEqual({ a: 66700, b: 33300 });
    const shares = expenseShares({ id: "e", tripId: "t", title: "Ramen", amountPaise: 100000, currency: "JPY", category: "Food", paidBy: "m0", splitAmong: ["m0", "m1", "m2"], day: 1, createdAt: 1, createdBy: "u" } as never, M(3));
    expect(Object.values(shares)).toEqual([33400, 33300, 33300]);
    expect(Object.values(shares).map((v) => formatMoney(v, "JPY"))).toEqual(["¥334", "¥333", "¥333"]);
    // Rupees are split to the paisa, as before
    expect(splitShares(1000, ["a", "b", "c"])).toEqual({ a: 334, b: 333, c: 333 });
  });

  it("86 people on a ₹40 bill: nobody owes enough to pay, but the payer is not 'settled up'", () => {
    const members = M(86);
    const bill = { id: "e", tripId: "t", title: "Chai", amountPaise: 4000, category: "Food", paidBy: "m0", splitAmong: members.map((m) => m.id), day: 1, createdAt: 1, createdBy: "u" } as never;
    const ledger = computeLedger(members, [bill], []);
    expect(ledger.transfers).toEqual([]);
    const owed = stillOwed(ledger.balances, ledger.transfers);
    expect(owed).toHaveLength(1);
    expect(owed[0].id).toBe("m0");
    expect(owed[0].amountPaise).toBeGreaterThan(3900);
    // With real payments to come, or nothing owed, there is nothing extra to say
    expect(stillOwed({ a: 5000, b: -5000 }, [{ from: "b", to: "a", amountPaise: 5000 }])).toEqual([]);
    expect(stillOwed({ a: 20, b: -20 }, [])).toEqual([]);
  });
});

describe("the sample on the first screen", () => {
  it("is in the visitor's own money, a small round sum", () => {
    expect(sampleOwed("en-IN")).toBe("₹800");
    expect(sampleOwed("en-US")).toBe("$20");
    expect(sampleOwed("ja-JP")).toBe("¥2,000");
    expect(sampleOwed("en-GB")).toBe("£20");
    expect(sampleOwed(undefined)).toBe("₹800");
  });
  it("is worth paying back in every currency Orbit knows, not 20 riel", () => {
    expect(sampleOwed("km-KH")).toBe("KHR 40,000");
    expect(sampleOwed("es-AR")).toBe("AR$15,000");
    // Roughly what one US dollar buys, late 2026: only close enough to tell a fair sum from small change
    const perDollar: Record<string, number> = {
      ...{ INR: 88, USD: 1, EUR: 0.86, GBP: 0.75, AED: 3.67, THB: 32, SGD: 1.3, MYR: 4.2, LKR: 300, NPR: 140, AUD: 1.5, JPY: 150, CAD: 1.4, NZD: 1.7, CHF: 0.8, CNY: 7.1, HKD: 7.8, TWD: 31, KRW: 1400, IDR: 16500, VND: 26000, PHP: 58 },
      ...{ KHR: 4000, LAK: 21700, MMK: 4000, BDT: 122, PKR: 282, BTN: 88, MVR: 15.4, MUR: 45, SAR: 3.75, QAR: 3.64, ILS: 3.3, TRY: 42, EGP: 48, MAD: 9.1, ZAR: 17.3, KES: 129, TZS: 2450, NGN: 1450, GEL: 2.7, SEK: 9.4, NOK: 10, DKK: 6.4, ISK: 125 },
      ...{ PLN: 3.65, CZK: 21, HUF: 335, RON: 4.4, BRL: 5.4, MXN: 18.4, ARS: 1450, CLP: 950, COP: 3900, PEN: 3.4 },
      ...{ AFN: 68, ALL: 83, AMD: 385, AOA: 915, AWG: 1.8, AZN: 1.7, BAM: 1.68, BBD: 2, BHD: 0.376, BIF: 2950, BMD: 1, BND: 1.3, BOB: 6.9, BSD: 1, BWP: 13.4 },
      ...{ BYN: 3, BZD: 2, CDF: 2300, CRC: 505, CUP: 24, CVE: 95, DJF: 178, DOP: 63, DZD: 130, ERN: 15, ETB: 150, FJD: 2.27, GHS: 11, GMD: 72, GNF: 8700 },
      ...{ GTQ: 7.66, GYD: 209, HNL: 26.2, HTG: 131, IQD: 1310, IRR: 600000, JMD: 160, JOD: 0.709, KGS: 87.4, KMF: 423, KWD: 0.307, KYD: 0.83, KZT: 520, LBP: 89500, LRD: 180 },
      ...{ LSL: 17.3, LYD: 5.45, MDL: 17, MGA: 4480, MKD: 53, MNT: 3570, MOP: 8, MRU: 39.8, MWK: 1734, MZN: 63.9, NAD: 17.3, NIO: 36.8, OMR: 0.385, PAB: 1, PGK: 4.2 },
      ...{ PYG: 7000, RSD: 101, RUB: 80, RWF: 1453, SBD: 8.2, SCR: 14, SDG: 600, SLE: 23, SOS: 571, SRD: 38, STN: 21, SYP: 11000, SZL: 17.3, TJS: 9.3, TMT: 3.5 },
      ...{ TND: 2.95, TOP: 2.4, TTD: 6.8, UAH: 42, UGX: 3580, UYU: 39.8, UZS: 11950, VES: 230, VUV: 121, WST: 2.75, XAF: 564, XCD: 2.7, XCG: 1.8, XOF: 564, XPF: 102.6 },
      ...{ YER: 238, ZMW: 22.5 },
    };
    const regions = "IN US FR GB AE TH SG MY LK NP AU JP CA NZ CH CN HK TW KR ID VN PH KH LA MM BD PK BT MV MU SA QA IL TR EG MA ZA KE TZ NG GE SE NO DK IS PL CZ HU RO BR MX AR CL CO PE AF AL AM AO AW AZ BA BB BH BI BM BN BO BS BW BY BZ CD CR CU CV DJ DO DZ ER ET FJ GH GM GN GT GY HN HT IQ IR JM JO KG KM KW KY KZ LB LR LS LY MD MG MK MN MO MR MW MZ NA NI OM PA PG PY RS RU RW SB SC SD SL SO SR ST SY SZ TJ TM TN TO TT UA UG UY UZ VE VU WS CM AG CW SN PF YE ZM".split(" ");
    expect(new Set(regions.map((r) => currencyForLocale(`en-${r}`)))).toEqual(new Set(CURRENCIES));
    for (const r of regions) {
      const dollars = Number(sampleOwed(`en-${r}`).replace(/[^0-9]/g, "")) / perDollar[currencyForLocale(`en-${r}`)];
      expect(dollars, `${r}: ${sampleOwed(`en-${r}`)}`).toBeGreaterThan(5);
      expect(dollars, `${r}: ${sampleOwed(`en-${r}`)}`).toBeLessThan(30);
    }
  });
});

describe("an agency's trip: who shared a cost owes it, to whoever paid", () => {
  const group = (n: number): Member[] => ["office", ...Array.from({ length: n - 1 }, (_, i) => `t${i + 1}`)].map((id, i) => ({ id, name: id, color: "indigo", userId: `u_${id}`, role: i ? "member" : "owner" }));
  const cost = (id: string, amountPaise: number, paidBy: string, splitAmong: string[], x: Partial<Expense> = {}): Expense => ({ ...exp(id, 0, paidBy, splitAmong), amountPaise, ...x });
  const paid = (from: string, to: string, amountPaise: number): Payment => ({ id: `${from}-${to}`, tripId: "t", from, to, amountPaise, createdAt: 1, createdBy: "u" });
  const pairs = (l: { transfers: { from: string; to: string; amountPaise: number }[] }) => l.transfers.map((t) => `${t.from}>${t.to} ${t.amountPaise}`).sort();
  /** What the payments bring each person is their balance, to the last unit; only what is too small to pay is left out, and said */
  const adds = (l: ReturnType<typeof computeLedger>, least = 50) => {
    expect(Object.values(l.balances).reduce((a, b) => a + b, 0)).toBe(0);
    for (const [id, b] of Object.entries(l.balances)) {
      const comes = l.transfers.reduce((n, t) => n + (t.to === id ? t.amountPaise : 0) - (t.from === id ? t.amountPaise : 0), 0);
      expect(Math.abs(b - comes)).toBeLessThan(least * Object.keys(l.balances).length);
      if (least === 1) expect(comes).toBe(b);
    }
  };

  it("tea for two is owed by those two, among 41 with a bus to pay for", () => {
    const all = group(41);
    const ids = all.map((m) => m.id);
    const costs = [cost("bus", 8_200_000, "office", ids), cost("tea", 90_000, "t1", ["t1", "t2", "t3"])];
    const l = computeLedger(all, costs, [], "INR", true);
    expect(l.transfers.filter((t) => t.to === "t1")).toEqual([{ from: "t2", to: "t1", amountPaise: 30_000 }, { from: "t3", to: "t1", amountPaise: 30_000 }]);
    // The agency's bill stays whole beside it
    expect(l.transfers.filter((t) => t.to === "office").map((t) => t.amountPaise)).toEqual(Array(40).fill(200_000));
    expect(l.balances).toEqual(computeLedger(all, costs, [], "INR").balances);
    adds(l, 1);
    // Rahul paid for his tea: only Anjali is left, and the bus is as it was
    const after = computeLedger(all, costs, [paid("t2", "t1", 30_000)], "INR", true);
    expect(after.transfers.filter((t) => t.to === "t1").map((t) => t.from)).toEqual(["t3"]);
    expect(after.transfers.filter((t) => t.to === "office")).toHaveLength(40);
    adds(after, 1);
  });

  it("three people: what two owe each other is one payment, and paying every line settles all", () => {
    const three = group(3);
    const costs = [cost("cab", 100_00, "t1", ["office", "t1", "t2"]), cost("lunch", 50_01, "t2", ["t1", "t2"]), cost("tickets", 70_00, "office", ["t2"], { splitMode: "exact", exactShares: { t2: 70_00 } })];
    const l = computeLedger(three, costs, [], "INR", true);
    // t2's third of the cab (33.33) less t1's half of the lunch (25.01)
    expect(pairs(l)).toEqual(["office>t1 3334", "t2>office 7000", "t2>t1 832"]);
    adds(l, 1);
    const part = [paid("t2", "office", 20_00)];
    expect(pairs(computeLedger(three, costs, part, "INR", true))).toEqual(["office>t1 3334", "t2>office 5000", "t2>t1 832"]);
    const done = computeLedger(three, costs, l.transfers.map((t) => paid(t.from, t.to, t.amountPaise)), "INR", true);
    expect(done.transfers).toEqual([]);
    expect(Object.values(done.balances)).toEqual([0, 0, 0]);
  });

  it("a payment that was more than the debt, or for another one, comes back between the same two", () => {
    const l = computeLedger(group(3), [cost("tea", 90_000, "t1", ["t1", "t2"])], [paid("office", "t1", 10_000), paid("t2", "t1", 50_000)], "INR", true);
    expect(pairs(l)).toEqual(["t1>office 10000", "t1>t2 5000"]);
    adds(l, 1);
  });

  it("ten and 41 people with many uneven bills lose no unit, in rupees, yen and rupiah", () => {
    for (const n of [3, 10, 41])
      for (const currency of ["INR", "JPY", "IDR"] as const) {
        const all = group(n);
        const ids = all.map((m) => m.id);
        const costs = Array.from({ length: 12 }, (_, i) => cost(`c${i}`, (100_003 + i * 7_919) * coinOf(currency), ids[(i * 5) % n], i % 3 ? ids.filter((_, j) => (i + j) % 3) : ids, { currency, ...(i % 4 === 3 ? { splitMode: "shares" as const, shareUnits: Object.fromEntries(ids.map((id, j) => [id, 1 + (j % 3)])) } : {}) }));
        const some = computeLedger(all, costs, [], currency, true).transfers.slice(0, 3).map((t) => ({ ...paid(t.from, t.to, t.amountPaise), currency }));
        const l = computeLedger(all, costs, some, currency, true);
        expect(l.balances).toEqual(computeLedger(all, costs, some, currency).balances);
        adds(l);
        // Every debt, however small: exactly the balances
        const rest = [...l.transfers.map((t) => ({ ...paid(t.from, t.to, t.amountPaise), currency }))];
        const end = computeLedger(all, costs, [...some, ...rest], currency, true);
        expect(end.transfers).toEqual([]);
        for (const b of Object.values(end.balances)) expect(Math.abs(b)).toBeLessThan(50 * n);
      }
    expect(directDebts([{ from: "a", to: "b", amountPaise: 30 }, { from: "b", to: "c", amountPaise: 7 }], 1)).toHaveLength(2);
  });

  it("says who is still short only by what no payment brings", () => {
    const all = group(3);
    // t1 is owed by t2 and owes the office: nothing is missing
    const l = computeLedger(all, [cost("tea", 200_00, "t1", ["t1", "t2"]), cost("bus", 60_00, "office", ["t1"])], [], "INR", true);
    expect(l.balances.t1).toBe(40_00);
    expect(stillOwed(l.balances, l.transfers)).toEqual([]);
  });

  it("among friends it stays the fewest payments", () => {
    const all = group(3);
    const costs = [cost("bus", 300_00, "office", ["office", "t1", "t2"]), cost("tea", 100_00, "t1", ["t2"])];
    expect(pairs(computeLedger(all, costs, []))).toEqual(["t2>office 20000"]);
    expect(pairs(computeLedger(all, costs, [], "INR", true))).toEqual(["t1>office 10000", "t2>office 10000", "t2>t1 10000"]);
  });
});
