/**
 * Settling up in a big group. Splitting one bill between 86 people gives 85 small payments to the person who paid;
 * a screen of 85 lines helps nobody. From about twenty payers on, they are shown as one line ("85 people owe
 * RM 1.40 each") that can be collected in cash in one go, on the bus.
 *
 * The amounts come from lib/money.ts unchanged: this only groups the transfers it worked out.
 *
 * Pure: no storage and no browser APIs.
 */
import type { Transfer } from "../money";

/** From this many people paying the same person, they are shown as one line. */
export const BIG_SPLIT = 20;

export interface Collection {
  /** Who is owed */
  to: string;
  transfers: Transfer[];
  count: number;
  total: number;
  /** The smallest and the largest amount owed; equal when everyone owes the same */
  min: number;
  max: number;
}

export interface SettlePlan {
  /** One line each: many people paying one person */
  collections: Collection[];
  /** The payments still shown one by one */
  rest: Transfer[];
}

/** The transfers, with every person who is owed by `big` people or more turned into one collection. */
export function settlePlan(transfers: Transfer[], big = BIG_SPLIT): SettlePlan {
  const byTo = new Map<string, Transfer[]>();
  for (const t of transfers) byTo.set(t.to, [...(byTo.get(t.to) ?? []), t]);
  const collections: Collection[] = [];
  const grouped = new Set<string>();
  for (const [to, list] of byTo) {
    if (list.length < big) continue;
    grouped.add(to);
    const amounts = list.map((t) => t.amountPaise);
    collections.push({ to, transfers: list, count: list.length, total: amounts.reduce((a, b) => a + b, 0), min: Math.min(...amounts), max: Math.max(...amounts) });
  }
  return { collections, rest: transfers.filter((t) => !grouped.has(t.to)) };
}

/**
 * "85 people owe RM 1.40 each", or "RM 1.39 to RM 1.40 each" when the cents did not divide evenly: the true
 * amounts, never a rounded one.
 */
export function collectionLine(c: Pick<Collection, "count" | "min" | "max">, fmt: (minor: number) => string): string {
  const each = c.min === c.max ? fmt(c.min) : `${fmt(c.min)} to ${fmt(c.max)}`;
  return `${c.count} people owe ${each} each`;
}

/** Whether a list of people is long enough to fold away behind a "Show all" */
export function isBigGroup(count: number, big = BIG_SPLIT): boolean {
  return count > big;
}

/** How the members' balances add up: how many owe, how many are owed, how many are square. `min` is lib/money.ts's "settled" threshold. */
export function balanceCounts(balances: Record<string, number>, min = 50): { owe: number; owed: number; settled: number } {
  const out = { owe: 0, owed: 0, settled: 0 };
  for (const b of Object.values(balances)) {
    if (b <= -min) out.owe++;
    else if (b >= min) out.owed++;
    else out.settled++;
  }
  return out;
}
