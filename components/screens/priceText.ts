/**
 * Reads a store price string ("₹799", "$24.99", "24,99 €", "₹1,499.00") so the paywall can
 * roll between prices, work out the yearly saving and show 12 × the monthly price in the
 * same currency and style. Anything it can't read comes back null and the caller shows the
 * store's own string as it is.
 */
export interface PriceText {
  value: number;
  prefix: string;
  suffix: string;
  decimals: number;
  decimalSep: string;
  groupSep: string;
  indian: boolean;
}

export function readPrice(s: string | null | undefined): PriceText | null {
  if (!s) return null;
  const m = /^([^\d]*?)(\d[\d.,   ]*\d|\d)([^\d]*)$/.exec(s.trim());
  if (!m) return null;
  const [, prefix, num, suffix] = m;
  const dec = /[.,](\d{1,2})$/.exec(num);
  // "1,499" or "1.499" with three digits after the mark is a thousands mark, not decimals
  const decimals = dec ? dec[1].length : 0;
  const decimalSep = dec ? num[num.length - decimals - 1] : ".";
  const whole = dec ? num.slice(0, num.length - decimals - 1) : num;
  const groupSep = /[^\d]/.exec(whole)?.[0] ?? (decimalSep === "," ? "." : ",");
  const value = Number(whole.replace(/[^\d]/g, "") + (decimals ? "." + dec![1] : ""));
  if (!Number.isFinite(value)) return null;
  return { value, prefix, suffix, decimals, decimalSep, groupSep, indian: /₹|Rs/i.test(prefix + suffix) };
}

function group(int: string, sep: string, indian: boolean): string {
  if (int.length <= 3) return int;
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const size = indian ? 2 : 3;
  const parts: string[] = [];
  for (let i = rest.length; i > 0; i -= size) parts.unshift(rest.slice(Math.max(0, i - size), i));
  return [...parts, last3].join(sep);
}

/** `n` written the way `like` writes its price. */
export function formatLike(like: PriceText, n: number, decimals = like.decimals): string {
  const fixed = Math.max(0, n).toFixed(decimals);
  const [int, frac] = fixed.split(".");
  return `${like.prefix}${group(int, like.groupSep, like.indian)}${frac ? like.decimalSep + frac : ""}${like.suffix}`;
}

/** Whole-percent saving of yearly over 12 months; null when it can't be read or isn't a saving. */
export function yearlySaving(monthly: PriceText | null, yearly: PriceText | null): number | null {
  if (!monthly || !yearly || monthly.value <= 0) return null;
  const pct = Math.round((1 - yearly.value / (monthly.value * 12)) * 100);
  return pct > 0 && pct < 100 ? pct : null;
}
