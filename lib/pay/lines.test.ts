import { describe, expect, it } from "vitest";
import { formatMoney } from "../money";
import type { TripPay } from "../types";
import { askLine, howSummary, planLine, recordLine, restLine, standingLine } from "./lines";
import { standing, stepsFor, withOwnPrice } from "./plan";
import { payDate } from "./remind";

const TREK: TripPay = { price: 145_000, currency: "USD", due: "2027-03-01", paid: {}, parts: [{ amount: 30_000, due: "2027-01-10" }] };
const usd = (n: number) => formatMoney(n, "USD");
const date = (iso: string) => payDate(iso, "2027-01-20");
const at = (pay: TripPay, today: string) => standing(pay, "a", today);

describe("a traveller's row on the payments list", () => {
  it("reads like the list in the mock-up", () => {
    expect(standingLine(at({ ...TREK, paid: { a: 145_000 } }, "2027-01-20"), usd, date)).toBe("Paid in full, $1,450");
    expect(standingLine(at({ ...TREK, paid: { a: 30_000 } }, "2027-01-20"), usd, date)).toBe("$300 paid, $1,150 due Mar 1");
    expect(standingLine(at({ ...TREK, due: null, parts: [] }, "2027-01-20"), usd, date)).toBe("Nothing paid yet, $1,450 due");
  });

  it("says what is overdue and since when", () => {
    expect(standingLine(at(TREK, "2027-01-20"), usd, date)).toBe("Nothing paid yet, $300 overdue since Jan 10");
    expect(askLine(at(TREK, "2027-01-20"), usd, date)).toBe("$300 overdue since Jan 10");
  });

  it("the headline is what is due now, and the rest comes after", () => {
    const s = at(TREK, "2027-01-05");
    expect(askLine(s, usd, date)).toBe("$300 due by Jan 10");
    expect(restLine(s, usd, date)).toBe("$1,150 by Mar 1");
    expect(restLine(at({ ...TREK, paid: { a: 30_000 } }, "2027-01-20"), usd, date)).toBe("");
    expect(askLine(at({ ...TREK, paid: { a: 145_000 } }, "2027-01-20"), usd, date)).toBe("Paid in full");
  });

  it("with several steps to come, each amount goes with its own date", () => {
    const steps: TripPay = { ...TREK, parts: [{ amount: 30_000, due: "2027-01-10" }, { amount: 50_000, due: "2027-02-01" }] };
    expect(restLine(at(steps, "2027-01-05"), usd, date)).toBe("$500 by Feb 1, then $650 by Mar 1");
    expect(restLine(at({ ...steps, due: null }, "2027-01-05"), usd, date)).toBe("$500 by Feb 1, then $650 later");
  });

  it("a free place has nothing to pay", () => {
    const free = at(withOwnPrice(TREK, "a", { price: 0 }), "2027-01-20");
    expect(standingLine(free, usd, date)).toBe("Nothing to pay");
    expect(askLine(free, usd, date)).toBe("Nothing to pay");
  });
});

describe("one payment's details", () => {
  it("gives the date, how it was paid and the reference", () => {
    expect(recordLine({ date: "2027-01-05", method: "bank", ref: "TX-88" }, date)).toBe("Jan 5, Bank transfer, TX-88");
    expect(recordLine({ date: "2027-01-05", method: "cash", ref: "" }, date)).toBe("Jan 5, Cash");
    expect(recordLine({ date: null, method: "other" }, date)).toBe("Recorded earlier");
  });
});

describe("the plan in one line", () => {
  it("lists the steps, or just the date when there is one step", () => {
    expect(planLine(stepsFor(TREK, 145_000), usd, date)).toBe("$300 by Jan 10, then the rest by Mar 1");
    expect(planLine(stepsFor({ due: "2027-03-01" }, 145_000), usd, date)).toBe("Due Mar 1");
    expect(planLine(stepsFor({ due: null }, 145_000), usd, date)).toBe("");
  });
});

describe("the settings row for how travellers pay", () => {
  it("says what the reminders carry, or that nothing is set", () => {
    expect(howSummary(null, true)).toBe("Not set yet. Reminders say what is due, but not how to pay.");
    expect(howSummary({ upi: "shree@upi", link: "bank.example/pay", bank: "IBAN" }, true)).toBe("Reminders carry your UPI ID, your pay page and your bank details.");
    expect(howSummary({ link: "bank.example/pay", bank: "IBAN" }, false)).toBe("Reminders carry your pay page and your bank details.");
  });

  it("does not count a UPI ID on a trip that is not in rupees", () => {
    expect(howSummary({ upi: "shree@upi" }, false)).toBe("Not set yet. Reminders say what is due, but not how to pay.");
  });
});
