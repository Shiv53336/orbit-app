import { describe, expect, it } from "vitest";
import { amountMarks, readableAmount, shownAmount } from "./amountInput";
import { asciiDigits } from "./digits";
import { guessCategory } from "./expenseGuess";
import { computeLedger, currencyChoices, currencyForLocale, currencyName, expenseShares, formatMoney, formerNames, largeAmount, numberStyle, phoneDecimal, readAmount } from "./money";
import { editLines, removalLine } from "./moneyTrace";
import { billText, dayShort, shortNames, summaryText, tripBill } from "./moneyView";
import { upiParts } from "./upi";
import { priceCurrency, readPrice } from "../components/screens/priceText";
import type { CurrencyCode, Expense, Member, Payment } from "./types";

const m = (id: string, name: string, userId: string | null = `u-${id}`): Member => ({ id, name, color: "indigo", userId, role: "member" });
const four = [m("asha", "Asha Rao"), m("vik", "Vikram"), m("mee", "Meena"), m("sun", "Sunil")];
const exp = (id: string, amountPaise: number, paidBy: string, over: Partial<Expense> = {}): Expense => ({ id, tripId: "t", title: id, amountPaise, currency: "INR", category: "Food", paidBy, splitAmong: four.map((x) => x.id), day: 1, createdAt: 1, createdBy: "u-asha", ...over });

describe("money is never lost with a name (EXP-1)", () => {
  // Added without signal, paid by a name the organiser took off the list meanwhile
  const dinner = exp("Dinner", 90000, "ravi", { splitAmong: ["asha", "vik", "mee"], paidByName: "Ravi" });
  const three = four.slice(0, 3);
  it("the 900 is still owed to Ravi, by name", () => {
    const l = computeLedger(three, [dinner], []);
    expect(l.transfers).toEqual(["asha", "vik", "mee"].map((from) => ({ from, to: "ravi", amountPaise: 30000 })));
    expect(Object.values(l.balances).reduce((a, b) => a + b, 0)).toBe(0);
    expect(formerNames(three, [dinner]).get("ravi")).toBe("Ravi");
    expect(tripBill(three, [dinner], [], ["INR"], "asha").dues[0]).toMatchObject({ kind: "owe", who: "Ravi", amount: 30000 });
    expect(summaryText("Goa", three, [dinner], [], ["INR"])).toContain("Asha Rao pays Ravi ₹300");
  });
  it("and is paid like any other debt", () => {
    const paid: Payment = { id: "p", tripId: "t", from: "asha", to: "ravi", amountPaise: 30000, createdAt: 2, createdBy: "u-asha" };
    expect(computeLedger(three, [dinner], [paid]).transfers.map((t) => t.from)).toEqual(["vik", "mee"]);
  });
});

describe("the message for the group", () => {
  it("says who pays in words, safe beside Arabic names (EXP-2), without stars (EXP-30)", () => {
    const two = [m("a", "\u0623\u062d\u0645\u062f"), m("b", "\u0645\u062d\u0645\u062f")];
    const text = summaryText("Umrah", two, [exp("Hotel", 100000, "b", { splitAmong: ["a", "b"] })], [], ["INR"]);
    expect(text).toContain("\u200e\u2068\u0623\u062d\u0645\u062f\u2069 pays \u2068\u0645\u062d\u0645\u062f\u2069 ₹500");
    expect(text).not.toMatch(/[*_→]/);
  });
  it("names each currency once (EXP-45)", () => {
    const text = summaryText("Trip", four, [exp("a", 40000, "asha"), exp("b", 40000, "asha", { currency: "AED" })], [], ["AED", "INR"]);
    expect(text).toContain("\nUAE dirham\n");
    expect(text).not.toContain("AED AED");
  });
  it("alone there is nobody to settle with (EXP-67)", () => {
    expect(summaryText("Leh", [four[0]], [exp("a", 60000, "asha", { splitAmong: ["asha"] })], [], ["INR"])).toBe("Leh: what I spent\n\nTotal: ₹600\n\nMade with Orbit");
  });
  it("says what is left when each share is too small (EXP-68), on the bill too", () => {
    const crowd = Array.from({ length: 86 }, (_, i) => m(`p${i}`, `Person ${i}`));
    const tea = [exp("Tea", 4000, "p0", { splitAmong: crowd.map((x) => x.id) })];
    expect(summaryText("Bus", crowd, tea, [], ["INR"])).toContain("Person 0 is still owed ₹39.53, in shares too small to pay one by one.");
    expect(billText(tripBill(crowd, tea, [], ["INR"], "p0"), "Bus", "Person 0")).toContain("Small change, left out: ₹39.53");
  });
  it("a big group is one line (EXP-69)", () => {
    const crowd = Array.from({ length: 41 }, (_, i) => m(`p${i}`, i ? `Person ${i}` : "Asha"));
    const text = summaryText("Bus", crowd, [exp("Bus", 900000, "p0", { splitAmong: crowd.map((x) => x.id) })], [], ["INR"]);
    expect(text).toContain("40 people pay Asha ₹219.51 to ₹219.52 each");
    expect(text.split("\n").length).toBeLessThan(10);
  });
  it("a person's cost leaves out the agency's own (EXP-21)", () => {
    expect(summaryText("Bus", four, [exp("a", 90000, "asha")], [], ["INR"], 3)).toContain("Per person: ₹300");
  });
});

describe("amounts", () => {
  it("reads figures in any script (EXP-7)", () => {
    for (const s of ["\u09eb\u09e6\u09e6", "\u0e55\u0e50\u0e50", "\u17e5\u17e0\u17e0", "\u1045\u1040\u1040", "\u0665\u0660\u0660", "\u096b\u0966\u0966"]) expect(asciiDigits(s)).toBe("500");
    expect(asciiDigits("Caf\u00e9 \u20b9 \u2013")).toBe("Caf\u00e9 \u20b9 \u2013");
  });
  it("shares are whole where nobody pays cents (EXP-8)", () => {
    const e = exp("a", 10000000, "asha", { currency: "IDR", splitAmong: ["asha", "vik", "mee"] });
    expect(Object.values(expenseShares(e, four))).toEqual([3333400, 3333300, 3333300]);
  });
  it("are written with the phone's marks (EXP-9); rupees keep lakhs on an English phone", () => {
    expect(phoneDecimal("de-DE")).toBe(",");
    expect(numberStyle("EUR", "de-DE")).toBe("de-DE");
    expect(numberStyle("INR", "en-US")).toBe("en-IN");
    expect(numberStyle("INR", "de-DE")).toBe("de-DE");
    expect(shownAmount("150000", amountMarks("en-US", "INR"))).toBe("1,50,000");
    expect(shownAmount("150000", amountMarks("en-US", "USD"))).toBe("150,000");
  });
  it("a phone left on UK or US English starts in the money of the place (EXP-11)", () => {
    expect(currencyForLocale("en-GB", "Asia/Kolkata")).toBe("INR");
    expect(currencyForLocale("en-US", "Asia/Dubai")).toBe("AED");
    expect(currencyForLocale("en-GB", "Europe/London")).toBe("GBP");
    expect(currencyForLocale("de-DE", "Asia/Kolkata")).toBe("EUR");
  });
  it("dinars are written with three decimals (EXP-13)", () => {
    expect(readAmount("1.250", "JOD")).toEqual({ minor: 125, check: true });
    expect(readAmount("1.125", "KWD")).toEqual({ minor: 113, check: true });
    expect(readAmount("1,250", "KWD")?.minor).toBe(125000);
    expect(readAmount("1.250", "USD")?.minor).toBe(125000);
    expect(readableAmount("1,250", amountMarks("de-DE", "KWD"))).toBe("1,250");
  });
  it("a dinner in Vietnam is ordinary, $45,000 is not (EXP-3)", () => {
    expect(largeAmount("VND")).toBeGreaterThan(250000_00 * 10);
    expect(largeAmount("USD")).toBeLessThan(45000_00);
    expect(largeAmount("INR")).toBe(1_00_000_00);
  });
  it("a column keeps its figures in line (EXP-79)", () => {
    expect(formatMoney(15000, "INR", true)).toBe("₹150.00");
    expect(formatMoney(15000, "JPY", true)).toBe("¥150");
  });
  it("UPI carries one lakh at a time (EXP-85)", () => {
    expect(upiParts(1_50_000_00)).toEqual([1_00_000_00, 50_000_00]);
    expect(upiParts(1_00_000_00)).toEqual([1_00_000_00]);
  });
  it("store prices around the world are known by their sign (EXP-42)", () => {
    const of = (s: string) => priceCurrency(readPrice(s)!, "en-US");
    expect(["R$ 9,90", "₩3,000", "Rp 15.000", "₫59.000", "59.000 ₫", "NT$90"].map(of)).toEqual(["BRL", "KRW", "IDR", "VND", "VND", "TWD"]);
    expect(readPrice("Rp 15.000")!.value).toBe(15000);
  });
});

describe("the list of currencies (EXP-13, 43, 44)", () => {
  it("has the trip's own first, then all by name", () => {
    const { first, rest } = currencyChoices(["PEN", "INR"]);
    expect(first).toEqual(["PEN", "INR"]);
    expect(rest).not.toContain("PEN");
    const names = rest.map((c) => currencyName(c));
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
    for (const c of ["JOD", "OMR", "KWD", "BHD", "TND", "GHS", "UGX", "UAH", "RSD", "CRC"] as CurrencyCode[]) expect(rest).toContain(c);
  });
  it("keeps a country's capitals", () => {
    expect(["NZD", "HKD", "LKR", "ZAR", "KRW", "TWD", "INR", "EUR"].map(currencyName)).toEqual(["New Zealand dollar", "Hong Kong dollar", "Sri Lankan rupee", "South African rand", "South Korean won", "New Taiwan dollar", "Indian rupee", "Euro"]);
  });
});

describe("what an expense was for (EXP-12, 28, 40)", () => {
  it("reads ordinary names", () => {
    const want: Record<string, string | null> = {
      "Parking ticket": "Car/Parking", "Water taxi": "Travel", "Uber Eats": "Food", "Taxi to hotel": "Travel", "Gas station": "Fuel & FASTag", Subway: "Travel", Tram: "Travel", Beer: "Food",
      "Diesel at Nandyal": "Fuel & FASTag", "Hotel breakfast": "Food", "Airport taxi": "Travel", "Bus ticket": "Travel", "Entry tickets": "Tickets", "Flight to Delhi": "Travel", "Metro card": "Travel",
      "Lunch at hotel": "Food", "Museum cafe": "Food", Souvenirs: "Shopping", Bangles: "Shopping", "Car rental": "Car/Parking", "Cable car": "Tickets", "Sunrise boat": "Tickets", "Hotel Sunrise": "Stay", Xyz: null, Carpet: null,
    };
    expect(Object.fromEntries(Object.keys(want).map((k) => [k, guessCategory(k)]))).toEqual(want);
  });
});

describe("names and days", () => {
  it("two people called Ravi (EXP-83)", () => {
    const of = shortNames([m("a", "Ravi Sharma"), m("b", "Ravi (cousin)"), m("c", "Ravi \ud83c\uddee\ud83c\uddf3")]);
    expect(["a", "b", "c"].map(of)).toEqual(["Ravi S.", "Ravi (cousin)", "Ravi \ud83c\uddee\ud83c\uddf3"]);
  });
  it("the history tells them apart, says you, and the new name (EXP-41, 81, 82)", () => {
    const people = [m("k", "Ravi Kumar", "u1"), m("s", "Ravi Shah", "u2"), m("a", "Asha", "u3")];
    const e = exp("Dinner", 100, "s", { title: "Dinner", edits: [{ at: 5, by: "u1", paidBy: "k" }, { at: 6, by: "u3", title: "Lunch", amountPaise: 50 }] });
    expect(editLines(e, people, "u3").map((l) => l.text)).toEqual(["You changed the amount from ₹0.50 to ₹1 and the name from “Lunch” to “Dinner”", "Ravi K. changed who paid from Ravi K. to Ravi S."]);
    expect(removalLine({ id: "l", tripId: "t", at: 1, by: "u3", kind: "payment_deleted", itemId: "p", title: "85 payments", amountPaise: 500, from: "s", to: "k" }, people, "u3")).toBe("You took back 85 payments to Ravi K., ₹5");
  });
  it("two different days never share a name (EXP-84)", () => {
    expect(dayShort(new Date(2027, 1, 1), 60, "en-GB")).toBe("Monday 1 Feb");
    expect(dayShort(new Date(2027, 2, 1), 60, "en-GB")).toBe("Monday 1 Mar");
    expect(dayShort(new Date(2027, 2, 1), 60, "en-US")).toBe("Monday, Mar 1");
  });
});
