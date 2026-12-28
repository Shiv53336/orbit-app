/**
 * Payment plans on a client trip: what each traveller is to pay, in which steps, and where they stand today.
 *
 * A trip has a price and, if the organiser wants one, a plan: a booking amount (or up to three instalments)
 * before the balance, each with its own date. A traveller can have a price of their own. Payments that came
 * in are kept as records, several per person.
 *
 * Every amount is a whole number of hundredths of the trip's currency, as in lib/money.ts. Nothing here reads
 * a clock or storage: `today` is passed in as YYYY-MM-DD. No money moves through Orbit: this is the organiser's
 * own record.
 */
import type { OwnPrice, PayPart, PayRecord, TripPay } from "../types";

/** Steps before the balance: with the balance that makes up to four instalments. */
export const MAX_PARTS = 3;
export const WHY_MAX = 40;
export const REF_MAX = 40;
export const NOTE_MAX = 120;

const whole = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);
/** The parts that say what came in */
type Money = Partial<Pick<TripPay, "paid" | "records" | "tallied">>;
const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);

/** The plan's steps before the balance, as they count: positive amounts only, the first three. */
export function planParts(pay: Pick<TripPay, "parts">): PayPart[] {
  return (pay.parts ?? [])
    .map((p) => ({ amount: whole(p?.amount), due: p?.due || null }))
    .filter((p) => p.amount > 0)
    .slice(0, MAX_PARTS);
}

/** This traveller's own price, when they have one. */
export function ownOf(pay: Pick<TripPay, "own">, memberId: string): OwnPrice | null {
  const own = pay.own?.[memberId];
  return own && typeof own.price === "number" && own.price >= 0 ? own : null;
}

/** What this traveller is to pay in all. */
export function priceOf(pay: Pick<TripPay, "price" | "own">, memberId: string): number {
  return whole(ownOf(pay, memberId)?.price ?? pay.price);
}

/**
 * Money an older version of the app wrote down for someone who already has records: it raised `paid` and made no
 * record. The record that stands for it has the same id on every phone, so it is never added twice.
 */
function fromOldApp(pay: Money, memberId: string): PayRecord | null {
  const was = pay.tallied?.[memberId];
  const now = whole(pay.paid?.[memberId]);
  if (typeof was !== "number" || now <= was || !hasRecords(pay, memberId)) return null;
  return { ...earlierRecord(memberId, now - was), id: `old-${memberId}-${now}` };
}

/** The record with that money on it as a payment of its own, before anything else changes. */
function caughtUp(pay: TripPay, memberId: string): TripPay {
  const extra = fromOldApp(pay, memberId);
  return extra ? { ...pay, records: { ...pay.records, [extra.id]: extra }, tallied: { ...pay.tallied, [memberId]: whole(pay.paid[memberId]) } } : pay;
}

/** What a record adds to what the traveller has paid: a payment adds, a refund takes away. */
export function netOf(r: Pick<PayRecord, "amount" | "refund">): number {
  return whole(r.amount) - whole(r.refund);
}

export function isRefund(r: Pick<PayRecord, "refund">): boolean {
  return whole(r.refund) > 0;
}

/** Their payments, oldest first. Deleted ones are left out. */
export function recordsOf(pay: Money, memberId: string): PayRecord[] {
  const extra = fromOldApp(pay, memberId);
  return [...Object.values(pay.records ?? {}), ...(extra ? [extra] : [])]
    .filter((r) => r && r.memberId === memberId && !r.gone)
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.at - b.at);
}

/** Member id → what has come in from them. Built once for a whole list of travellers. */
export function paidIndex(pay: Pick<TripPay, "paid" | "records" | "tallied">): (memberId: string) => number {
  // Someone with records is paid what the records add up to (even none, when all were deleted);
  // someone without is paid the plain amount older versions wrote down.
  const byRecords = new Map<string, number>();
  for (const r of Object.values(pay.records ?? {})) {
    if (!r) continue;
    // What came in, less what was given back
    byRecords.set(r.memberId, (byRecords.get(r.memberId) ?? 0) + (r.gone ? 0 : netOf(r)));
  }
  return (memberId) => (byRecords.has(memberId) ? Math.max(0, byRecords.get(memberId)! + (fromOldApp(pay, memberId)?.amount ?? 0)) : whole(pay.paid?.[memberId]));
}

export function paidOf(pay: Pick<TripPay, "paid" | "records" | "tallied">, memberId: string): number {
  return paidIndex(pay)(memberId);
}

export interface PlanStep {
  /** "Booking amount", "Balance", "Instalment 2", or "Trip price" when there is no plan */
  label: string;
  amount: number;
  due: string | null;
}

/** What the steps are called: one step before the balance is a booking amount, more are instalments. */
export function stepLabels(parts: number): string[] {
  if (parts <= 0) return ["Trip price"];
  if (parts === 1) return ["Booking amount", "Balance"];
  return Array.from({ length: parts + 1 }, (_, i) => `Instalment ${i + 1}`);
}

/**
 * The steps for someone whose price is `price`. The plan's amounts come first, never adding up to more than
 * the price; the balance is whatever is left, due on the trip's last date. Steps of nothing are left out.
 */
export function stepsFor(pay: Pick<TripPay, "parts" | "due">, price: number): PlanStep[] {
  const parts = planParts(pay);
  const labels = stepLabels(parts.length);
  const out: PlanStep[] = [];
  let asked = 0;
  parts.forEach((p, i) => {
    const amount = Math.min(p.amount, price - asked);
    asked += amount;
    if (amount > 0) out.push({ label: labels[i], amount, due: p.due ?? null });
  });
  if (price - asked > 0 || !out.length) out.push({ label: labels[parts.length], amount: price - asked, due: pay.due || null });
  return out;
}

export type StepState = "paid" | "late" | "due" | "later";

export interface StepNow extends PlanStep {
  paid: number;
  left: number;
  /** paid: nothing left. late: its date has passed. due: the next thing to pay. later: not asked for yet. */
  state: StepState;
}

/** Where one traveller stands. */
export interface Standing {
  price: number;
  /** Why their price is their own ("Child"), or "" */
  why: string;
  /** Whether the price is their own rather than the trip's */
  own: boolean;
  paid: number;
  /** Everything still to come from them */
  owes: number;
  /** What came in beyond their price: money to give back, or a slip of the finger. 0 for most people. */
  over: number;
  steps: StepNow[];
  /** Overdue: still unpaid although its date has passed */
  late: number;
  /** Due now, the amount a reminder asks for: what is overdue, or else the next step */
  ask: number;
  /** The date that goes with `ask`: when it was due, or when it is due by */
  askBy: string | null;
  /** Not due yet: everything that comes after `ask`, in all */
  later: number;
  /** The same, step by step: each amount belongs to its own date and is never said with another one's */
  rest: { amount: number; due: string | null }[];
}

/** Where a traveller stands on `today` (YYYY-MM-DD). `paid` can be passed from paidIndex() when doing many. */
export function standing(pay: Pick<TripPay, "price" | "due" | "parts" | "own" | "paid" | "records" | "tallied">, memberId: string, today: string, paid: number = paidOf(pay, memberId)): Standing {
  const price = priceOf(pay, memberId);
  const own = ownOf(pay, memberId);
  const plan = stepsFor(pay, price);
  // Whatever falls due by a date that has passed should have come in by now, with every step before it
  let before = 0;
  let lateUpTo = 0;
  for (const s of plan) {
    before += s.amount;
    if (s.due && today > s.due) lateUpTo = before;
  }
  let start = 0;
  let asked = false;
  const steps: StepNow[] = plan.map((s) => {
    const got = Math.min(s.amount, Math.max(0, paid - start));
    const left = s.amount - got;
    const state: StepState = left === 0 ? "paid" : start < lateUpTo ? "late" : asked || lateUpTo > paid ? "later" : "due";
    if (state === "due") asked = true;
    start += s.amount;
    return { ...s, paid: got, left, state };
  });
  const owes = Math.max(0, price - paid);
  const late = Math.max(0, Math.min(lateUpTo, price) - paid);
  const lateSteps = steps.filter((s) => s.state === "late");
  const next = steps.find((s) => s.state === "due");
  const ask = late > 0 ? late : (next?.left ?? 0);
  const askBy = late > 0 ? (lateSteps.find((s) => s.due)?.due ?? null) : (next?.due ?? null);
  const rest = steps.filter((s) => s.state === "later").map((s) => ({ amount: s.left, due: s.due }));
  return { price, why: own?.why?.trim() ?? "", own: !!own, paid, owes, over: Math.max(0, paid - price), steps, late, ask, askBy, later: owes - ask, rest };
}

/** Which of the three reminders fits: something is overdue, something is due by a date, or it has no date. */
export type Situation = "late" | "due" | "open";

export function situationOf(s: Pick<Standing, "late" | "askBy">): Situation {
  return s.late > 0 ? "late" : s.askBy ? "due" : "open";
}

/** Why a plan can't be saved as typed, or null when it can. */
export function planProblem(price: number, parts: PayPart[], due: string | null): string | null {
  const live = parts.filter((p) => p.amount > 0);
  if (sum(live.map((p) => p.amount)) > price) return live.length > 1 ? "The instalments add up to more than the price." : "The booking amount is more than the price.";
  const dates = [...live.map((p) => p.due || null), due || null];
  let last = "";
  for (const d of dates) {
    if (!d) continue;
    if (last && d <= last) return "Each date has to come after the one before it.";
    last = d;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Changing the record. Each returns a new TripPay; `paid` is kept as the sum of a person's records.
// ---------------------------------------------------------------------------

function hasRecords(pay: Pick<TripPay, "records">, memberId: string): boolean {
  return Object.values(pay.records ?? {}).some((r) => r && r.memberId === memberId);
}

/** The id of the record that stands for what was written down before records were kept. The same on every phone. */
export function earlierId(memberId: string): string {
  return `was-${memberId}`;
}

function earlierRecord(memberId: string, amount: number, holder = memberId): PayRecord {
  return { id: earlierId(memberId), memberId: holder, amount, date: null, method: "other", note: "Recorded earlier", at: 0 };
}

function settled(pay: TripPay, ...memberIds: string[]): TripPay {
  const paid = paidIndex({ ...pay, tallied: undefined });
  const now = Object.fromEntries(memberIds.map((id) => [id, paid(id)]));
  return { ...pay, paid: { ...pay.paid, ...now }, tallied: { ...pay.tallied, ...now } };
}

/** Adds a payment, or replaces the one with the same id (an edit). */
export function withRecord(before: TripPay, record: PayRecord): TripPay {
  const pay = caughtUp(before, record.memberId);
  const records = { ...(pay.records ?? {}) };
  // An amount an older version wrote down has no record: it gets one, so it is not lost under the new ones
  const earlier = whole(pay.paid?.[record.memberId]);
  if (earlier > 0 && !hasRecords(pay, record.memberId)) records[earlierId(record.memberId)] = earlierRecord(record.memberId, earlier);
  // Every field is written, even when empty: the database merges a record field by field, so a reference that
  // was taken out in an edit has to be written as empty to go away
  records[record.id] = { ...record, amount: whole(record.amount), ...(whole(record.refund) > 0 ? { refund: whole(record.refund), amount: 0 } : { refund: 0 }), ref: (record.ref ?? "").trim().slice(0, REF_MAX), note: (record.note ?? "").trim().slice(0, NOTE_MAX), gone: false };
  return settled({ ...pay, records }, record.memberId);
}

/** Deletes a payment (`gone` true) or brings it back. It stays in the list so every phone agrees. */
export function setRecordGone(before: TripPay, recordId: string, gone: boolean): TripPay {
  const old = Object.keys(before.tallied ?? {}).find((id) => fromOldApp(before, id)?.id === recordId);
  const memberId = before.records?.[recordId]?.memberId ?? old;
  if (!memberId) return before;
  const pay = caughtUp(before, memberId);
  const record = pay.records![recordId];
  return settled({ ...pay, records: { ...pay.records, [recordId]: { ...record, gone } } }, record.memberId);
}

/** Gives a traveller a price of their own, or with null puts them back on the trip's price. */
export function withOwnPrice(pay: TripPay, memberId: string, own: OwnPrice | null): TripPay {
  return { ...pay, own: { ...(pay.own ?? {}), [memberId]: own ? { price: whole(own.price), why: (own.why ?? "").trim().slice(0, WHY_MAX) } : null } };
}

/**
 * A name on the list and the person who joined turn out to be one traveller (lib/members.ts linkMember):
 * what was recorded and set for the name goes to the person. Returns null when there is nothing to move.
 */
export function movePay(before: TripPay, fromId: string, toId: string): TripPay | null {
  const pay = caughtUp(caughtUp(before, fromId), toId);
  const paid = paidIndex(pay);
  const moving = paid(fromId);
  const own = ownOf(pay, fromId);
  if (!moving && !own && !hasRecords(pay, fromId)) return null;
  const records = { ...(pay.records ?? {}) };
  const fromHas = hasRecords(pay, fromId);
  const toHas = hasRecords(pay, toId);
  // Once either has records, a plain amount on the other side needs one too, or it would stop counting
  if (fromHas && !toHas && paid(toId) > 0) records[earlierId(toId)] = earlierRecord(toId, paid(toId));
  if (!fromHas && toHas && moving > 0) records[earlierId(fromId)] = earlierRecord(fromId, moving, toId);
  for (const r of Object.values(records)) if (r.memberId === fromId) records[r.id] = { ...r, memberId: toId };
  const next: TripPay = { ...pay, paid: { ...pay.paid, [toId]: paid(toId) + moving, [fromId]: 0 } };
  if (Object.keys(records).length) next.records = records;
  if (hasRecords(next, toId)) next.tallied = { ...pay.tallied, [toId]: next.paid[toId], [fromId]: 0 };
  // The organiser set the price for the name on their list: it follows the name
  if (own) next.own = { ...(pay.own ?? {}), [toId]: own, [fromId]: null };
  return next;
}

/**
 * Has any money been written down on this trip? Once it has, the currency stays: switching it would turn
 * every amount already recorded into the same number of another currency.
 */
export function hasPayments(pay: Pick<TripPay, "paid" | "records"> | null | undefined): boolean {
  if (!pay) return false;
  return Object.values(pay.records ?? {}).some((r) => r && !r.gone && (whole(r.amount) > 0 || whole(r.refund) > 0)) || Object.values(pay.paid ?? {}).some((v) => whole(v) > 0);
}
