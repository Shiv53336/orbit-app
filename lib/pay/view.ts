/**
 * What the payments page, one traveller's sheet and the printed receipt show: the groups in the list, the totals
 * on the ticket and the lines on the paper. Every amount comes from lib/pay/plan.ts and is only added up or put
 * into words here. Pure: `today` is passed in as YYYY-MM-DD and `fmt` formats an amount in the trip's currency.
 */
import type { PayRow, PayState } from "../agency";
import { diffDays, fmtMonthDay, fmtSpan, parseISODate, tripEndISO } from "../dates";
import { currencyMeta, formatMoney } from "../money";
import type { CurrencyCode, Member, PayMethod, PayRecord, Trip, TripPay } from "../types";
import { recordAmount } from "./lines";
import { isRefund, netOf, paidOf, recordsOf, standing, type Standing } from "./plan";
import { METHOD_LABEL } from "./remind";

type Fmt = (minor: number) => string;
type FmtDate = (iso: string) => string;

const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);
const cancelled = (s: Pick<Standing, "why">): boolean => /^cancel/i.test(s.why);

/** "1 January", as the screens say a day. The year is added only when the day is so far off that it could be another year's. */
export function payDay(iso: string, today: string): string {
  const day = fmtSpan(iso, iso);
  if (Math.abs(diffDays(parseISODate(iso), parseISODate(today))) <= 270) return day;
  return /^\d/.test(day) ? `${day} ${iso.slice(0, 4)}` : `${day}, ${iso.slice(0, 4)}`;
}

/** "24 Dec 2026", as a rubber stamp says it: always with the year. */
export function stampDay(iso: string): string {
  const day = fmtMonthDay(parseISODate(iso));
  return `${day}${/^\d/.test(day) ? " " : ", "}${iso.slice(0, 4)}`;
}

/** An amount as it stands in the box where it can be changed: "18,500", as everywhere else but without the sign. */
export function amountText(minor: number, currency: CurrencyCode): string {
  return formatMoney(minor, currency).slice(currencyMeta(currency).symbol.length);
}

/** The method in one word, under its picture and in the list. */
export const METHOD_SHORT: Record<PayMethod, string> = { ...METHOD_LABEL, bank: "Bank" };

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

export interface PayTotals {
  /** Everyone's price added up */
  price: number;
  /** What came in beyond someone's price: to give back */
  over: number;
  overPeople: number;
  /** What should have come in by now and has not */
  late: number;
}

/** The sums the payments page shows beside what came in and what is still due. received + due - over = price, always. */
export function payTotals(state: Pick<PayState, "overdue" | "pending" | "full">): PayTotals {
  const all = [...state.overdue, ...state.pending, ...state.full];
  return { price: sum(all.map((r) => r.price)), over: sum(all.map((r) => r.over)), overPeople: all.filter((r) => r.over > 0).length, late: sum(all.map((r) => r.late)) };
}

export interface PayGroup {
  title: string;
  late: boolean;
  rows: PayRow[];
  /** Everything these people still owe: the sum of the amounts in their rows */
  left: number;
}

/** Who still owes, in groups under one line each: overdue first. The date is in the line when it is the same for all of them. */
export function owingGroups(state: Pick<PayState, "overdue" | "pending">, day: FmtDate): PayGroup[] {
  const make = (rows: PayRow[], late: boolean): PayGroup[] => {
    if (!rows.length) return [];
    const by = new Set(rows.map((r) => r.askBy));
    const one = by.size === 1 ? rows[0].askBy : null;
    const title = late ? (one ? `Overdue since ${day(one)}` : "Overdue") : one ? `Due by ${day(one)}` : by.size === 1 ? "No due date" : "Still to pay";
    return [{ title, late, rows, left: sum(rows.map((r) => r.owes)) }];
  };
  return [...make(state.overdue, true), ...make(state.pending, false)];
}

/** Under a name in the "To pay" list: what came in, and the part that is due now when that is not all of it. */
export function owingLine(s: Standing, fmt: Fmt, day: FmtDate): string {
  const paid = s.paid ? `${fmt(s.paid)} paid` : "Nothing paid yet";
  if (s.late > 0) return s.late < s.owes ? `${paid}, ${fmt(s.late)} overdue` : paid;
  return s.ask < s.owes ? `${paid}, ${fmt(s.ask)} due${s.askBy ? ` ${day(s.askBy)}` : ""}` : paid;
}

/** Under a name in the "Paid" list: how and when it came in. */
export function paidLine(pay: TripPay, s: Standing, memberId: string, fmt: Fmt, day: FmtDate): string {
  if (s.over > 0) return cancelled(s) ? "Cancelled" : `The price is ${fmt(s.price)}`;
  if (cancelled(s)) return s.paid ? "Cancelled, this much is kept" : "Cancelled, nothing to settle";
  if (s.price === 0) return "Free place";
  const list = recordsOf(pay, memberId).filter((r) => !isRefund(r));
  const last = list[list.length - 1];
  if (!last) return "Recorded earlier";
  if (list.length > 1) return `${list.length} payments${last.date ? `, last ${day(last.date)}` : ""}`;
  return last.date ? `${METHOD_SHORT[last.method]}, ${day(last.date)}` : "Recorded earlier";
}

// ---------------------------------------------------------------------------
// One traveller
// ---------------------------------------------------------------------------

export interface Bottom {
  label: string;
  amount: number;
  /** left: money to come. paid: all in. back: money to give back. plain: nothing to do. */
  tone: "left" | "paid" | "back" | "plain";
  /** The small line under the label, or "" */
  note: string;
}

/** The one big amount about a traveller: left to pay, paid in full, or to give back, with what it needs said. */
export function bottomLine(s: Standing, fmt: Fmt, day: FmtDate): Bottom {
  if (s.over > 0) return { label: cancelled(s) ? "To give back" : "Overpaid", amount: s.over, tone: "back", note: cancelled(s) ? `Cancelled. ${fmt(s.paid)} came in, ${fmt(s.price)} is kept.` : `${fmt(s.paid)} came in for a price of ${fmt(s.price)}.` };
  if (s.owes === 0) {
    if (cancelled(s)) return { label: "Cancelled", amount: s.paid, tone: "plain", note: s.paid ? "Kept, as agreed" : "Nothing to settle" };
    return s.price === 0 ? { label: "Nothing to pay", amount: 0, tone: "plain", note: "" } : { label: "Paid in full", amount: s.paid, tone: "paid", note: "" };
  }
  const then = s.later > 0 ? `, then ${fmt(s.later)}${s.laterBy ? ` by ${day(s.laterBy)}` : ""}` : "";
  let note = "";
  if (s.late > 0) note = `${s.late < s.owes ? `${fmt(s.late)} overdue` : "Overdue"}${s.askBy ? ` since ${day(s.askBy)}` : ""}${then}`;
  else if (s.ask < s.owes) note = `${fmt(s.ask)} due${s.askBy ? ` by ${day(s.askBy)}` : " now"}${then}`;
  else if (s.askBy) note = `By ${day(s.askBy)}`;
  return { label: "Left to pay", amount: s.owes, tone: "left", note };
}

/**
 * A traveller's own payments on their own phone. Their copy (copies.ts) has the right total but leaves out how much
 * a refund was: such a record reads as a payment of nothing. The total stands, and the difference is what was given back.
 */
export function ownView(pay: TripPay, memberId: string, today: string): { standing: Standing; records: PayRecord[] } {
  const all = recordsOf(pay, memberId);
  const lost = all.filter((r) => !r.amount && !isRefund(r));
  if (!lost.length) return { standing: standing(pay, memberId, today), records: all };
  const paid = Math.max(0, pay.paid?.[memberId] ?? 0);
  const back = sum(all.map(netOf)) - paid;
  const records = all.filter((r) => !lost.includes(r));
  if (back > 0) records.push({ ...lost[lost.length - 1], ...(lost.length > 1 ? { date: null } : {}), refund: back });
  return { standing: standing(pay, memberId, today, paid), records };
}

// ---------------------------------------------------------------------------
// The printed receipt
// ---------------------------------------------------------------------------

export interface ReceiptLine {
  label: string;
  amount: string;
  /** The payment this receipt was printed for */
  now?: boolean;
  /** Its reference number, on a line of its own */
  ref?: string;
}

export interface Receipt {
  /** "Kashi yatra, 8 to 13 January" */
  trip: string;
  price: ReceiptLine;
  payments: ReceiptLine[];
  bottom: Bottom;
  /** The day the last payment came in, for the PAID stamp. null: no stamp (something is left, or nothing was to pay). */
  paidOn: string | null;
  stamped: boolean;
}

/** Everything printed on one traveller's receipt. `recordId`: the payment it is for, when there are several. */
export function receiptOf(trip: Pick<Trip, "name" | "startDate" | "days">, pay: TripPay, member: Pick<Member, "id">, recordId: string | null, fmt: Fmt, today: string): Receipt {
  const day = (iso: string) => payDay(iso, today);
  const s = standing(pay, member.id, today);
  const records = recordsOf(pay, member.id);
  const bottom = bottomLine(s, fmt, day);
  const stamped = bottom.tone === "paid";
  // An amount from before payments were kept one by one has no record: the paper still has to add up
  const loose = paidOf(pay, member.id) - sum(records.map(netOf));
  const line = (r: PayRecord): ReceiptLine => ({
    label: r.date || r.ref || isRefund(r) || r.method !== "other" ? [isRefund(r) ? "Refund" : "", r.date ? day(r.date) : "", METHOD_SHORT[r.method]].filter(Boolean).join(", ") : "Recorded earlier",
    amount: recordAmount(r, fmt),
    ...(r.id === recordId ? { now: true } : {}),
    ...(r.ref?.trim() ? { ref: r.ref.trim() } : {}),
  });
  return {
    trip: [trip.name, trip.startDate && trip.days.length ? fmtSpan(trip.startDate, tripEndISO(trip)) : ""].filter(Boolean).join(", "),
    price: { label: s.own ? (s.why ? `Price, ${s.why.toLowerCase()}` : "Your price") : "Trip price", amount: fmt(s.price) },
    payments: [...(loose > 0 ? [{ label: "Recorded earlier", amount: fmt(loose) }] : []), ...records.map(line)],
    bottom,
    stamped,
    paidOn: stamped ? ([...records].reverse().find((r) => !isRefund(r) && r.date)?.date ?? null) : null,
  };
}
