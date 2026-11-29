import type { Expense, Member, Payment } from "./types";

/** "1,250.5" / "1250" -> paise. Returns null for invalid or non-positive input. */
export function parseRupees(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const paise = Math.round(Number(cleaned) * 100);
  return paise > 0 ? paise : null;
}

export function paiseToInput(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

export function formatINR(paise: number): string {
  const abs = Math.abs(paise);
  const hasFraction = abs % 100 !== 0;
  const str = (abs / 100).toLocaleString("en-IN", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${paise < 0 ? "−" : ""}₹${str}`;
}

/** Equal split in integer paise; the leftover paise go to the first members so totals stay exact. */
export function splitShares(amountPaise: number, memberIds: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const n = memberIds.length;
  if (n === 0) return out;
  const base = Math.floor(amountPaise / n);
  let remainder = amountPaise - base * n;
  for (const id of memberIds) {
    out[id] = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
  }
  return out;
}

export function effectiveSplit(expense: Expense, members: Member[]): string[] {
  const valid = new Set(members.map((m) => m.id));
  const ids = expense.splitAmong.filter((id) => valid.has(id));
  return ids.length ? ids : members.map((m) => m.id);
}

export interface Transfer {
  from: string;
  to: string;
  amountPaise: number;
}

export interface Ledger {
  totalPaise: number;
  /** positive = is owed money, negative = owes */
  balances: Record<string, number>;
  /** each member's consumption (their share of expenses) */
  shares: Record<string, number>;
  transfers: Transfer[];
}

export function computeLedger(members: Member[], expenses: Expense[], payments: Payment[]): Ledger {
  const balances: Record<string, number> = {};
  const shares: Record<string, number> = {};
  for (const m of members) {
    balances[m.id] = 0;
    shares[m.id] = 0;
  }
  let totalPaise = 0;

  for (const e of expenses) {
    totalPaise += e.amountPaise;
    if (e.paidBy in balances) balances[e.paidBy] += e.amountPaise;
    const split = splitShares(e.amountPaise, effectiveSplit(e, members));
    for (const [id, share] of Object.entries(split)) {
      balances[id] -= share;
      shares[id] += share;
    }
  }

  for (const p of payments) {
    if (p.from in balances) balances[p.from] += p.amountPaise;
    if (p.to in balances) balances[p.to] -= p.amountPaise;
  }

  return { totalPaise, balances, shares, transfers: simplifyDebts(balances) };
}

/** Greedy min-cash-flow: biggest debtor pays biggest creditor until everyone is square. */
export function simplifyDebts(balances: Record<string, number>, minPaise = 50): Transfer[] {
  const debtors = Object.entries(balances)
    .filter(([, b]) => b <= -minPaise)
    .map(([id, b]) => ({ id, amt: -b }))
    .sort((a, b) => b.amt - a.amt);
  const creditors = Object.entries(balances)
    .filter(([, b]) => b >= minPaise)
    .map(([id, b]) => ({ id, amt: b }))
    .sort((a, b) => b.amt - a.amt);

  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amt, creditors[j].amt);
    if (pay >= minPaise) out.push({ from: debtors[i].id, to: creditors[j].id, amountPaise: pay });
    debtors[i].amt -= pay;
    creditors[j].amt -= pay;
    if (debtors[i].amt < minPaise) i++;
    if (creditors[j].amt < minPaise) j++;
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
