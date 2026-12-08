import type { CurrencyCode, Expense, Member, Payment } from "./types";

/** Symbol, decimals and number style per currency (amounts are stored ×100 everywhere). */
export const CURRENCY_META: Record<CurrencyCode, { symbol: string; decimals: 0 | 2; locale: string; name: string }> = {
  INR: { symbol: "₹", decimals: 2, locale: "en-IN", name: "Indian Rupee" },
  USD: { symbol: "$", decimals: 2, locale: "en-US", name: "US Dollar" },
  EUR: { symbol: "€", decimals: 2, locale: "en-IE", name: "Euro" },
  GBP: { symbol: "£", decimals: 2, locale: "en-GB", name: "British Pound" },
  AED: { symbol: "AED ", decimals: 2, locale: "en-US", name: "UAE Dirham" },
  THB: { symbol: "฿", decimals: 2, locale: "en-US", name: "Thai Baht" },
  SGD: { symbol: "S$", decimals: 2, locale: "en-US", name: "Singapore Dollar" },
  MYR: { symbol: "RM ", decimals: 2, locale: "en-US", name: "Malaysian Ringgit" },
  LKR: { symbol: "Rs ", decimals: 2, locale: "en-US", name: "Sri Lankan Rupee" },
  NPR: { symbol: "Rs ", decimals: 2, locale: "en-US", name: "Nepalese Rupee" },
  AUD: { symbol: "A$", decimals: 2, locale: "en-US", name: "Australian Dollar" },
  JPY: { symbol: "¥", decimals: 0, locale: "en-US", name: "Japanese Yen" },
};

const EURO_REGIONS = new Set(["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"]);
const REGION_CURRENCY: Record<string, CurrencyCode> = { IN: "INR", US: "USD", GB: "GBP", AE: "AED", TH: "THB", SG: "SGD", MY: "MYR", LK: "LKR", NP: "NPR", AU: "AUD", JP: "JPY" };

/**
 * The currency of the region in a locale ("en-GB" -> GBP, "fr-FR" -> EUR), for the first expense of a trip.
 * Regions Orbit has no currency for, and locales without a region, keep INR as before.
 */
export function currencyForLocale(locale: string | undefined): CurrencyCode {
  let region: string | undefined;
  try {
    region = locale ? new Intl.Locale(locale).maximize().region : undefined;
  } catch {
    region = undefined;
  }
  if (!region) return "INR";
  if (EURO_REGIONS.has(region)) return "EUR";
  return REGION_CURRENCY[region] ?? "INR";
}

export function currencyOf(x: { currency?: CurrencyCode }): CurrencyCode {
  return x.currency && x.currency in CURRENCY_META ? x.currency : "INR";
}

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

/** 125050 INR -> "₹1,250.50"; whole amounts drop the decimals ("₹1,250"). */
export function formatMoney(minor: number, currency: CurrencyCode = "INR"): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.INR;
  const abs = Math.abs(minor);
  const hasFraction = meta.decimals > 0 && abs % 100 !== 0;
  const str = (meta.decimals === 0 ? Math.round(abs / 100) : abs / 100).toLocaleString(meta.locale, {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: meta.decimals,
  });
  return `${minor < 0 ? "−" : ""}${meta.symbol}${str}`;
}

export function formatINR(paise: number): string {
  return formatMoney(paise, "INR");
}

/** Currencies used on a trip, most-used first (INR wins ties); ["INR"] when nothing is logged. */
export function tripCurrencies(expenses: Pick<Expense, "currency">[], payments: Pick<Payment, "currency">[] = []): CurrencyCode[] {
  const count = new Map<CurrencyCode, number>();
  for (const x of [...expenses, ...payments]) count.set(currencyOf(x), (count.get(currencyOf(x)) ?? 0) + 1);
  if (!count.size) return ["INR"];
  return [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] === "INR" ? -1 : b[0] === "INR" ? 1 : 0)).map(([c]) => c);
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

/** Valid member ids with at least one share, and their share counts. */
function shareUnitsOf(expense: Expense, valid: Set<string>): [string, number][] {
  return Object.entries(expense.shareUnits ?? {})
    .map(([id, n]) => [id, Math.floor(Number(n))] as [string, number])
    .filter(([id, n]) => valid.has(id) && n > 0);
}

/**
 * Weighted split in integer paise: everyone gets floor(amount × theirShares / totalShares),
 * then the leftover paise go to the biggest remainders so the parts add up exactly.
 */
export function splitByUnits(amountPaise: number, units: [string, number][]): Record<string, number> {
  const total = units.reduce((s, [, n]) => s + n, 0);
  const out: Record<string, number> = {};
  if (!total) return out;
  const rows = units.map(([id, n], i) => {
    const exact = (amountPaise * n) / total;
    out[id] = Math.floor(exact);
    return { id, frac: exact - Math.floor(exact), i };
  });
  let left = amountPaise - Object.values(out).reduce((s, v) => s + v, 0);
  rows.sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % rows.length, left--) out[rows[k].id] += 1;
  return out;
}

export function effectiveSplit(expense: Expense, members: Member[]): string[] {
  const valid = new Set(members.map((m) => m.id));
  if (expense.splitMode === "shares") {
    const ids = shareUnitsOf(expense, valid).map(([id]) => id);
    if (ids.length) return ids;
  }
  if (expense.splitMode === "exact" && expense.exactShares) {
    const ids = Object.keys(expense.exactShares).filter((id) => valid.has(id) && expense.exactShares![id] > 0);
    if (ids.length) return ids;
  }
  const ids = expense.splitAmong.filter((id) => valid.has(id));
  return ids.length ? ids : members.map((m) => m.id);
}

/**
 * Who owes what for one expense, in paise. Exact splits use the typed amounts
 * (any rounding gap goes to the payer's side so totals always match);
 * equal splits divide among splitAmong.
 */
export function expenseShares(expense: Expense, members: Member[]): Record<string, number> {
  const valid = new Set(members.map((m) => m.id));
  if (expense.splitMode === "shares") {
    const units = shareUnitsOf(expense, valid);
    if (units.length) return splitByUnits(expense.amountPaise, units);
  }
  if (expense.splitMode === "exact" && expense.exactShares) {
    const out: Record<string, number> = {};
    let sum = 0;
    for (const [id, paise] of Object.entries(expense.exactShares)) {
      if (!valid.has(id) || !(paise > 0)) continue;
      out[id] = Math.round(paise);
      sum += out[id];
    }
    if (sum > 0) {
      const gap = expense.amountPaise - sum;
      if (gap !== 0) {
        const absorb = expense.paidBy in out ? expense.paidBy : Object.keys(out)[0];
        out[absorb] += gap;
      }
      return out;
    }
  }
  return splitShares(expense.amountPaise, effectiveSplit(expense, members));
}

export type SplitLabel = { kind: "all" | "subset" | "exact" | "shares"; text: string };

export function splitLabel(expense: Expense, members: Member[]): SplitLabel {
  if (expense.splitMode === "exact") return { kind: "exact", text: "Exact split" };
  if (expense.splitMode === "shares") {
    const units = shareUnitsOf(expense, new Set(members.map((m) => m.id)));
    if (units.length) return { kind: "shares", text: `By shares (${units.map(([, n]) => n).join(":")})` };
  }
  const n = effectiveSplit(expense, members).length;
  return n === members.length ? { kind: "all", text: `Split ${n} way${n === 1 ? "" : "s"}` } : { kind: "subset", text: `${n} of ${members.length}` };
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
  /** what each member paid out for expenses (settle-ups not included) */
  paid: Record<string, number>;
  transfers: Transfer[];
}

/** Balances in one currency: only that currency's expenses and settle-ups count. */
export function computeLedger(members: Member[], allExpenses: Expense[], allPayments: Payment[], currency: CurrencyCode = "INR"): Ledger {
  const expenses = allExpenses.filter((e) => currencyOf(e) === currency);
  const payments = allPayments.filter((p) => currencyOf(p) === currency);
  const balances: Record<string, number> = {};
  const shares: Record<string, number> = {};
  const paid: Record<string, number> = {};
  for (const m of members) {
    balances[m.id] = 0;
    shares[m.id] = 0;
    paid[m.id] = 0;
  }
  let totalPaise = 0;

  for (const e of expenses) {
    totalPaise += e.amountPaise;
    if (e.paidBy in balances) {
      balances[e.paidBy] += e.amountPaise;
      paid[e.paidBy] += e.amountPaise;
    }
    const split = expenseShares(e, members);
    for (const [id, share] of Object.entries(split)) {
      balances[id] -= share;
      shares[id] += share;
    }
  }

  for (const p of payments) {
    if (p.from in balances) balances[p.from] += p.amountPaise;
    if (p.to in balances) balances[p.to] -= p.amountPaise;
  }

  return { totalPaise, balances, shares, paid, transfers: simplifyDebts(balances) };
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
