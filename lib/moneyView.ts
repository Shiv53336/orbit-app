/**
 * What the Expenses screen says, worked out apart from how it is drawn: the bill that Settle up prints, short
 * names, and day headings. Every amount comes from lib/money.ts unchanged; nothing is worked out a second way.
 *
 * Pure: no storage and no browser APIs beyond the phone's language (lib/dates.ts dateStyle).
 */
import { dayWithoutDate, dateStyle } from "./dates";
import { settlePlan } from "./groups/bigSplit";
import { computeLedger, currencyMeta, currencyOf, expenseShares, formatMoney, idNow, memberNow, type Transfer } from "./money";
import type { CurrencyCode, Expense, Member, Payment } from "./types";

/* ---------- Names ---------- */

/**
 * The short name for each person: the first name, or "Asha R." when two people on the trip share it, or the
 * whole name when that is still the same for both.
 */
export function shortNames(members: Pick<Member, "id" | "name">[]): (id: string) => string | undefined {
  const words = (m: Pick<Member, "name">) => m.name.trim().split(/\s+/);
  const forms = [(m: Pick<Member, "name">) => words(m)[0], (m: Pick<Member, "name">) => (words(m).length > 1 ? `${words(m)[0]} ${Array.from(words(m).at(-1)!)[0]}.` : words(m)[0]), (m: Pick<Member, "name">) => m.name.trim()];
  const out = new Map<string, string>();
  for (const m of members) {
    // The shortest form nobody else on the trip has too
    const form = forms.find((f) => members.every((o) => o.id === m.id || f(o).toLowerCase() !== f(m).toLowerCase())) ?? forms[2];
    out.set(m.id, form(m) || "Someone");
  }
  return (id) => out.get(id);
}

/** "Asha", "Asha and Ravi", "Asha, Ravi and Meera", "Asha, Ravi and 4 others". */
export function listNames(names: string[], most = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= most) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const shown = names.slice(0, most - 1);
  return `${shown.join(", ")} and ${names.length - shown.length} others`;
}

/* ---------- Days ---------- */

let locale: string | null = null;
const here = () => (locale ??= dateStyle().locale);

/** A day in full, in the phone's order: "Monday 28 December", "Monday, December 28". */
export function dayLabel(d: Date, loc: string = here()): string {
  if (dayWithoutDate(d)) return `Day ${dayWithoutDate(d)}`;
  const weekday = d.toLocaleDateString(loc, { weekday: "long" });
  const date = d.toLocaleDateString(loc, { day: "numeric", month: "long" });
  return loc === "en-US" ? `${weekday}, ${date}` : `${weekday} ${date}`;
}

/** The short form, where the month is clear from the screen: "Monday 28". */
export function dayShort(d: Date, loc: string = here()): string {
  if (dayWithoutDate(d)) return `Day ${dayWithoutDate(d)}`;
  return `${d.toLocaleDateString(loc, { weekday: "long" })} ${d.getDate()}`;
}

/** The date in the PAID stamp: "28 Dec 2026". */
export function stampDate(ts: number, loc: string = here()): string {
  return new Date(ts).toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" });
}

/* ---------- The bill ---------- */

export interface BillLine {
  id: string;
  /** What was bought, or who the money went to or came from */
  label: string;
  /** Your own share of it, or what was paid */
  amount: number;
}

/** One currency's part of the bill. Read downwards it adds up: share − paid − sent + got + small = what is left to pay. */
export interface BillSection {
  currency: CurrencyCode;
  lines: BillLine[];
  share: number;
  paid: number;
  sent: BillLine[];
  got: BillLine[];
  /** What is left of your balance after the payments below: too little for anyone to pay (lib/money.ts leaves out anything under half a rupee) */
  small: number;
}

export interface BillDue {
  currency: CurrencyCode;
  /** You owe them, or they owe you */
  kind: "owe" | "owed";
  /** "Asha", or "85 people" when that many owe you */
  who: string;
  amount: number;
  /** The payment that settles it; null for a line that stands for many */
  transfer: Transfer | null;
}

export interface Bill {
  sections: BillSection[];
  /** Everything still open for you, in every currency: what you owe first */
  dues: BillDue[];
  /** Nothing left for you to pay or to get */
  square: boolean;
  /** When the last settle-up you were part of was recorded; null when there was none */
  lastPaid: number | null;
}

/**
 * Your bill for the trip: your share of each expense, what you paid for the group, what you have sent and
 * received since, and what that leaves. One section for each currency, nothing converted.
 */
export function tripBill(members: Member[], expenses: Expense[], payments: Payment[], currencies: CurrencyCode[], meId: string): Bill {
  const now = idNow(members);
  const short = shortNames(members);
  const name = (id: string) => short(id) ?? memberNow(members, id)?.name ?? "Former member";
  const sections: BillSection[] = [];
  const dues: BillDue[] = [];
  let lastPaid: number | null = null;
  for (const currency of currencies) {
    const ledger = computeLedger(members, expenses, payments, currency);
    const lines = byDay(expenses.filter((e) => currencyOf(e) === currency))
      .flatMap((g) => g.items)
      .map((e) => ({ id: e.id, label: e.title, amount: expenseShares(e, members)[meId] ?? 0 }))
      .filter((l) => l.amount !== 0);
    const mine = payments.filter((p) => currencyOf(p) === currency).sort((a, b) => a.createdAt - b.createdAt);
    const sent = mine.filter((p) => now(p.from) === meId).map((p) => ({ id: p.id, label: name(now(p.to)), amount: p.amountPaise }));
    const got = mine.filter((p) => now(p.to) === meId).map((p) => ({ id: p.id, label: name(now(p.from)), amount: p.amountPaise }));
    for (const p of mine) if (now(p.from) === meId || now(p.to) === meId) lastPaid = Math.max(lastPaid ?? 0, p.createdAt);
    const owe = ledger.transfers.filter((t) => t.from === meId);
    const owed = ledger.transfers.filter((t) => t.to === meId);
    const open = sum(owed) - sum(owe);
    sections.push({ currency, lines, share: ledger.shares[meId] ?? 0, paid: ledger.paid[meId] ?? 0, sent, got, small: (ledger.balances[meId] ?? 0) - open });
    for (const t of owe) dues.push({ currency, kind: "owe", who: name(t.to), amount: t.amountPaise, transfer: t });
    // Dozens of people paying one person are one line here too (lib/groups/bigSplit.ts)
    const plan = settlePlan(owed);
    for (const c of plan.collections) dues.push({ currency, kind: "owed", who: `${c.count} people`, amount: c.total, transfer: null });
    for (const t of plan.rest) dues.push({ currency, kind: "owed", who: name(t.from), amount: t.amountPaise, transfer: t });
  }
  dues.sort((a, b) => Number(a.kind === "owed") - Number(b.kind === "owed"));
  // A currency you had no part in (nothing shared, paid, sent or received) has nothing to say on your bill
  const said = sections.filter((s) => s.lines.length || s.paid || s.sent.length || s.got.length);
  return { sections: said.length ? said : sections.slice(0, 1), dues, square: !dues.length, lastPaid };
}

const sum = (l: Transfer[]) => l.reduce((n, t) => n + t.amountPaise, 0);

/** "Asha owes you", "You owe Asha", "85 people owe you" */
export function dueWords(d: Pick<BillDue, "kind" | "who" | "transfer">): string {
  if (d.kind === "owe") return `You owe ${d.who}`;
  return d.transfer ? `${d.who} owes you` : `${d.who} owe you`;
}

/** The bill as plain text, for a message. */
export function billText(bill: Bill, trip: string, whose: string): string {
  const out = [trip, `${whose}'s share`];
  for (const s of bill.sections) {
    const fm = (n: number) => formatMoney(n, s.currency);
    out.push("");
    if (bill.sections.length > 1) out.push(`${currencyMeta(s.currency).name} (${s.currency})`);
    for (const l of s.lines) out.push(`${l.label}: ${fm(l.amount)}`);
    out.push(`Share: ${fm(s.share)}`, `Paid for the group: ${fm(s.paid)}`);
    for (const l of s.sent) out.push(`Sent to ${l.label}: ${fm(l.amount)}`);
    for (const l of s.got) out.push(`Received from ${l.label}: ${fm(l.amount)}`);
  }
  out.push("");
  if (bill.square) out.push("Nothing left to pay");
  // "You" on the screen is one person; in a group chat it has to be a name
  for (const d of bill.dues) {
    const amount = formatMoney(d.amount, d.currency);
    out.push(d.kind === "owe" ? `${whose} owes ${d.who} ${amount}` : `${d.who} ${d.transfer ? "owes" : "owe"} ${whose} ${amount}`);
  }
  out.push("", "Made with Orbit");
  return out.join("\n");
}

/** A friendly word to someone who still owes you, for WhatsApp or any chat. `upiId` only where UPI can carry the money. */
export function remindText(d: Pick<BillDue, "who" | "amount" | "currency" | "transfer">, me: string, trip: string, upiId?: string | null): string {
  const amount = formatMoney(d.amount, d.currency);
  // Dozens of people are asked together: each one's own amount is in Orbit
  const ask = d.transfer ? `Hi ${d.who}, your part of the costs of ${trip} is still open: ${amount} to ${me}.` : `Hi everyone, ${d.who} still have a part of the costs of ${trip} open, ${amount} in all to ${me}. Your own amount is in Orbit, under Expenses.`;
  return upiId ? `${ask}\nUPI ID: ${upiId}` : ask;
}

/* ---------- Saving an edit ---------- */

type Editable = Pick<Expense, "title" | "amountPaise" | "currency" | "category" | "paidBy" | "splitMode" | "splitAmong" | "exactShares" | "shareUnits" | "day" | "stopId">;

/** What belongs together: an amount and how it is split only make sense as one, and so do a day and its stop */
const TOGETHER: (keyof Editable)[][] = [["title"], ["category"], ["paidBy"], ["day", "stopId"], ["amountPaise", "currency", "splitMode", "splitAmong", "exactShares", "shareUnits"]];

/**
 * An edit on top of the expense as it was last saved, not as it was when the form opened: what this person left
 * as it was keeps whatever someone else has made of it meanwhile.
 */
export function onLatest<T extends Editable>(opened: Expense, typed: T, latest: Expense): T {
  const out = { ...typed };
  const sameIn = (a: Editable, b: Editable, k: keyof Editable) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null);
  for (const keys of TOGETHER) if (keys.every((k) => sameIn(typed, opened, k)) && !keys.every((k) => sameIn(latest, opened, k))) for (const k of keys) Object.assign(out, { [k]: latest[k] ?? null });
  return out;
}

/* ---------- The list ---------- */

/** The expenses by day, the latest day first; those outside the trip's days last. In a day, the newest first. */
export function byDay(expenses: Expense[]): { day: number | null; items: Expense[]; total: number }[] {
  const days = new Map<number, Expense[]>();
  for (const e of expenses) days.set(e.day ?? 0, [...(days.get(e.day ?? 0) ?? []), e]);
  return [...days.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([d, items]) => ({ day: d || null, items: [...items].sort((a, b) => b.createdAt - a.createdAt), total: items.reduce((n, e) => n + e.amountPaise, 0) }));
}
