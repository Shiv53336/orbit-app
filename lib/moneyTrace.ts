import { formatMoney, memberNow } from "./money";
import { shortNames } from "./moneyView";
import type { Expense, ExpenseEdit, Member, MoneyLogEntry, Payment, UserId } from "./types";

/**
 * A trace for changes to shared money. An expense could be edited or deleted, and a settle-up removed, by any
 * member with nothing left to show it: 500 became 5,000 and nobody could tell when, or who did it.
 *  - An edit is kept on the expense itself (Expense.edits): who, when, and what it said before.
 *  - A removal is written to the trip's money log (MoneyLogEntry), which nobody can change or delete.
 * Both show in the expense's own sheet and in the bell.
 */
export const EDITS_KEPT = 10;

type Money = Pick<Expense, "title" | "amountPaise" | "currency" | "paidBy" | "splitMode" | "splitAmong" | "exactShares" | "shareUnits">;

const splitKey = (e: Money) => JSON.stringify([e.splitMode ?? "equal", [...(e.splitAmong ?? [])].sort(), sorted(e.exactShares), sorted(e.shareUnits)]);
const sorted = (o: Record<string, number> | null | undefined) => (o ? Object.entries(o).filter(([, v]) => v > 0).sort(([a], [b]) => (a < b ? -1 : 1)) : null);

/** What an edit changed, as it was before; null when nothing that matters to the money did. */
export function expenseEdit(before: Money, after: Money, by: UserId, at: number): ExpenseEdit | null {
  const edit: ExpenseEdit = { at, by };
  if (before.amountPaise !== after.amountPaise) edit.amountPaise = before.amountPaise;
  if ((before.currency ?? "INR") !== (after.currency ?? "INR")) {
    edit.currency = before.currency ?? "INR";
    edit.amountPaise = before.amountPaise;
  }
  if (before.title !== after.title) edit.title = before.title;
  if (before.paidBy !== after.paidBy) edit.paidBy = before.paidBy;
  if (splitKey(before) !== splitKey(after)) edit.split = true;
  return Object.keys(edit).length > 2 ? edit : null;
}

/** The expense's history with one more edit, the last EDITS_KEPT of them. */
export function withEdit(edits: ExpenseEdit[] | undefined, edit: ExpenseEdit): ExpenseEdit[] {
  return [...(edits ?? []), edit].slice(-EDITS_KEPT);
}

/** Two people called Ravi are told apart, as everywhere else in Expenses. `you`: the person reading it. */
const nameOfUser = (members: Member[], uid: UserId, you?: UserId) => {
  if (you && uid === you) return "You";
  const m = members.find((x) => x.userId === uid);
  return (m && shortNames(members)(m.id)) || "Someone";
};
const nameOfMember = (members: Member[], id: string | undefined, you?: UserId) => {
  const m = id ? memberNow(members, id) : undefined;
  if (you && m?.userId === you) return "you";
  return (m && shortNames(members)(m.id)) || "Someone";
};

/**
 * One edit in words: "Asha changed the amount from ₹500 to ₹5,000". `next` is what the expense said after
 * this edit: the edit that follows it, or the expense as it stands for the newest one.
 */
export function editLine(edit: ExpenseEdit, next: Pick<Expense, "amountPaise" | "currency" | "title" | "paidBy">, members: Member[], you?: UserId): string {
  const who = nameOfUser(members, edit.by, you);
  const parts: string[] = [];
  if (edit.amountPaise !== undefined) parts.push(`the amount from ${formatMoney(edit.amountPaise, edit.currency ?? next.currency ?? "INR")} to ${formatMoney(next.amountPaise, next.currency ?? "INR")}`);
  if (edit.paidBy !== undefined) parts.push(`who paid from ${nameOfMember(members, edit.paidBy, you)} to ${nameOfMember(members, next.paidBy, you)}`);
  if (edit.split) parts.push("how it is split");
  if (edit.title !== undefined) parts.push(`the name from “${edit.title}” to “${next.title}”`);
  return `${who} changed ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "it"}`;
}

/** The expense's history, newest first, each edit in words with its time. */
export function editLines(e: Expense, members: Member[], you?: UserId): { at: number; text: string }[] {
  const edits = e.edits ?? [];
  return edits
    .map((edit, i) => {
      // What it said after this edit: undo the later edits from the expense as it stands
      const next = { amountPaise: e.amountPaise, currency: e.currency, title: e.title, paidBy: e.paidBy };
      for (let j = edits.length - 1; j > i; j--) {
        const later = edits[j];
        if (later.amountPaise !== undefined) next.amountPaise = later.amountPaise;
        if (later.currency !== undefined) next.currency = later.currency;
        if (later.title !== undefined) next.title = later.title;
        if (later.paidBy !== undefined) next.paidBy = later.paidBy;
      }
      return { at: edit.at, text: editLine(edit, next, members, you) };
    })
    .reverse();
}

/** The log entry for an expense or a settle-up that is being removed, or put back. */
export function removalEntry(id: string, by: UserId, at: number, item: { expense: Expense } | { payment: Payment }, restored = false): MoneyLogEntry {
  if ("expense" in item) {
    const e = item.expense;
    return { id, tripId: e.tripId, at, by, kind: restored ? "expense_restored" : "expense_deleted", itemId: e.id, title: e.title, amountPaise: e.amountPaise, ...(e.currency ? { currency: e.currency } : {}), from: e.paidBy };
  }
  const p = item.payment;
  return { id, tripId: p.tripId, at, by, kind: restored ? "payment_restored" : "payment_deleted", itemId: p.id, title: "", amountPaise: p.amountPaise, ...(p.currency ? { currency: p.currency } : {}), from: p.from, to: p.to };
}

/** Removals that stand: a removal undone afterwards (a later "restored" for the same record) is not one. */
export function removals(log: MoneyLogEntry[]): MoneyLogEntry[] {
  const lastRestore = new Map<string, number>();
  for (const l of log) if (l.kind.endsWith("_restored")) lastRestore.set(l.itemId, Math.max(lastRestore.get(l.itemId) ?? 0, l.at));
  return log.filter((l) => l.kind.endsWith("_deleted") && (lastRestore.get(l.itemId) ?? 0) < l.at).sort((a, b) => b.at - a.at);
}

/** A removal in words: "Asha deleted Dinner (₹1,200, paid by Ravi)", "Asha removed a settle-up: Ravi to Meera, ₹300". */
export function removalLine(l: MoneyLogEntry, members: Member[], you?: UserId): string {
  const who = nameOfUser(members, l.by, you);
  const money = formatMoney(l.amountPaise, l.currency ?? "INR");
  // Many payments marked in one tap are taken back in one, and written down as one (expenses/useSettle.ts)
  if (l.kind.startsWith("payment") && l.title) return `${who} took back ${l.title} to ${nameOfMember(members, l.to, you)}, ${money}`;
  if (l.kind.startsWith("payment")) return `${who} removed a settle-up: ${nameOfMember(members, l.from, you)} to ${nameOfMember(members, l.to, you)}, ${money}`;
  return `${who} deleted ${l.title || "an expense"} (${money}, paid by ${nameOfMember(members, l.from, you)})`;
}
