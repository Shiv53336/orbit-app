/** The short lines the payments screens say about one traveller and one payment. Pure text. */
import type { PayHow, PayRecord } from "../types";
import type { Standing } from "./plan";
import { METHOD_LABEL, tidyHow } from "./remind";

type Fmt = (minor: number) => string;
type FmtDate = (iso: string) => string;

/** Where someone stands, for a row in a list: "$300 paid, $1,150 due Mar 1". */
export function standingLine(s: Standing, fmt: Fmt, date: FmtDate): string {
  // More than the price came in: said as that, never as plain "paid in full" (1,000 owed, 10,000 typed)
  if (s.over > 0) return /^cancel/i.test(s.why) ? `Cancelled, ${fmt(s.over)} to give back` : `${fmt(s.paid)} paid, ${fmt(s.over)} more than the price`;
  if (/^cancel/i.test(s.why) && s.owes === 0) return s.paid ? `Cancelled, ${fmt(s.paid)} kept` : "Cancelled";
  if (s.owes === 0) return s.price === 0 ? "Nothing to pay" : `Paid in full, ${fmt(s.paid)}`;
  const paid = s.paid ? `${fmt(s.paid)} paid` : "Nothing paid yet";
  if (s.late > 0) return `${paid}, ${fmt(s.late)} overdue${s.askBy ? ` since ${date(s.askBy)}` : ""}`;
  return `${paid}, ${fmt(s.ask)} due${s.askBy ? ` ${date(s.askBy)}` : ""}`;
}

/** The one thing that matters now: "$1,150 due by Mar 1", "$300 overdue since Jan 10", "Paid in full". */
export function askLine(s: Standing, fmt: Fmt, date: FmtDate): string {
  if (s.over > 0) return /^cancel/i.test(s.why) ? `${fmt(s.over)} to give back` : `Overpaid by ${fmt(s.over)}`;
  if (/^cancel/i.test(s.why) && s.owes === 0) return "Cancelled";
  if (s.owes === 0) return s.price === 0 ? "Nothing to pay" : "Paid in full";
  if (s.late > 0) return `${fmt(s.late)} overdue${s.askBy ? ` since ${date(s.askBy)}` : ""}`;
  return `${fmt(s.ask)} due${s.askBy ? ` by ${date(s.askBy)}` : ""}`;
}

/** What is not asked for yet, each amount with its own date: "$500 by Mar 1, then $650 by Apr 1", or "" when nothing is. */
export function restLine(s: Pick<Standing, "rest">, fmt: Fmt, date: FmtDate): string {
  return s.rest.map((r) => `${fmt(r.amount)}${r.due ? ` by ${date(r.due)}` : " later"}`).join(", then ");
}

/** One payment's details: "Jan 5, Bank transfer, TX-88". An amount from before records were kept says so. */
export function recordLine(r: Pick<PayRecord, "date" | "method" | "ref" | "refund">, date: FmtDate): string {
  if (!r.date && r.method === "other" && !r.ref && !r.refund) return "Recorded earlier";
  return [r.refund ? "Refund" : "", r.date ? date(r.date) : "", METHOD_LABEL[r.method], r.ref ?? ""].filter(Boolean).join(", ");
}

/** A record's amount as it reads in a list: a refund with a minus in front. */
export function recordAmount(r: Pick<PayRecord, "amount" | "refund">, fmt: Fmt): string {
  return r.refund ? `−${fmt(r.refund)}` : fmt(r.amount);
}

/** The plan in one line, for the top of the payments page: "$300 by Jan 10, the balance by Mar 1". "" with no plan and no date. */
export function planLine(steps: { label: string; amount: number; due: string | null }[], fmt: Fmt, date: FmtDate): string {
  if (steps.length < 2) return steps[0]?.due ? `Due ${date(steps[0].due)}` : "";
  return steps.map((s, i) => `${i === steps.length - 1 ? "the rest" : fmt(s.amount)}${s.due ? ` by ${date(s.due)}` : ""}`).join(", then ");
}

/** One line for a settings row: what a traveller is told about paying. `rupees`: the trip is in rupees, so a UPI ID counts. */
export function howSummary(how: PayHow | null | undefined, rupees: boolean): string {
  const h = tidyHow(how);
  const parts = [rupees && h.upi ? "your UPI ID" : "", h.link ? "your pay page" : "", h.bank ? "your bank details" : ""].filter(Boolean);
  if (!parts.length) return "Not set yet. Reminders say what is due, but not how to pay.";
  return `Reminders carry ${parts.length > 2 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts.join(" and ")}.`;
}
