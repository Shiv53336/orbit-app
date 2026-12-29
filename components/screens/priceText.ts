import { CURRENCY_META, regionCurrency } from "../../lib/money";
import type { CurrencyCode } from "../../lib/types";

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
  /** Digits are grouped the lakh way ("1,49,900"): the price shows it itself, or it is in Indian rupees */
  lakh: boolean;
  /** The currency the sign or code names for certain ("₹", "INR", "€", "RM", "LKR"); null for "$", "Rs" and unknown ones */
  currency: CurrencyCode | null;
}

/** Signs that name one currency. "$", "¥" and "Rs" are shared by several, so they aren't here. */
const SURE_SIGNS: Record<string, CurrencyCode> = { "₹": "INR", "€": "EUR", "£": "GBP", "฿": "THB", RM: "MYR", "S$": "SGD", "A$": "AUD", "AU$": "AUD", "US$": "USD", "रू": "NPR", "රු": "LKR",
  "R$": "BRL", "₩": "KRW", Rp: "IDR", "₫": "VND", "đ": "VND", "NT$": "TWD", "HK$": "HKD", "NZ$": "NZD", "CA$": "CAD", "MX$": "MXN", "CN¥": "CNY", "₱": "PHP", "₺": "TRY", "₪": "ILS", "₦": "NGN", "₴": "UAH", "₲": "PYG", "₡": "CRC", "₾": "GEL", "₸": "KZT", "₵": "GHS", "GH₵": "GHS", "৳": "BDT", "₭": "LAK", "₮": "MNT", "₼": "AZN", "֏": "AMD",
  "zł": "PLN", "Kč": "CZK", Ft: "HUF", lei: "RON", "S/": "PEN", KSh: "KES", Ksh: "KES", TSh: "TZS", USh: "UGX", "E£": "EGP" };
/** Signs several currencies share, and which of Orbit's they can be. The phone's region settles it. */
const SHARED_SIGNS: Record<string, CurrencyCode[]> = {
  KR: ["SEK", "NOK", "DKK", "ISK"],
  R: ["ZAR"],
  $: ["USD", "AUD", "SGD", "CAD", "NZD", "HKD", "TWD", "MXN", "ARS", "CLP", "COP"],
  "¥": ["JPY", "CNY"],
  RS: ["INR", "NPR", "LKR", "PKR", "MUR"],
  "₨": ["INR", "NPR", "LKR", "PKR", "MUR"],
};

/** The sign or code beside the number, without spaces and dots: "₹", "Rs", "NPR", "US$". */
function signOf(p: Pick<PriceText, "prefix" | "suffix">): string {
  return `${p.prefix}${p.suffix}`.replace(/[\s\u00a0\u202f.]/g, "");
}

/**
 * "₹" and "INR" are Indian rupees. "Rs" alone is not: Nepal, Sri Lanka, Pakistan and Mauritius
 * write it too, and so do codes such as "LKRs" and "NPRs". A three-letter code is taken as the code.
 */
function sureCurrency(sign: string): CurrencyCode | null {
  if (sign in SURE_SIGNS) return SURE_SIGNS[sign];
  const code = /^([A-Za-z]{3})s?$/.exec(sign)?.[1].toUpperCase();
  return code && code in CURRENCY_META ? (code as CurrencyCode) : null;
}

/**
 * The currency a store price is in, to book it as a trip expense: what its sign or code says for
 * certain, else the phone region's currency when the sign fits it ("$" in the US, "Rs" in Nepal).
 * Null when it can't be told, and then nothing is booked.
 */
export function priceCurrency(p: PriceText, locale: string | undefined): CurrencyCode | null {
  if (p.currency) return p.currency;
  const local = regionCurrency(locale);
  return local && SHARED_SIGNS[signOf(p).toUpperCase()]?.includes(local) ? local : null;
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
  const currency = sureCurrency(signOf({ prefix, suffix }));
  // A price of 1,00,000 or more shows its own grouping; a smaller one can't, so only rupees known to be Indian get lakhs
  const groups = whole.split(/\D+/).filter(Boolean);
  const lakh = groups.join("").length >= 6 && groups.length > 1 ? groups.length >= 3 && groups.slice(1, -1).every((g) => g.length === 2) : currency === "INR";
  return { value, prefix, suffix, decimals, decimalSep, groupSep, lakh, currency };
}

function group(int: string, sep: string, lakh: boolean): string {
  if (int.length <= 3) return int;
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const size = lakh ? 2 : 3;
  const parts: string[] = [];
  for (let i = rest.length; i > 0; i -= size) parts.unshift(rest.slice(Math.max(0, i - size), i));
  return [...parts, last3].join(sep);
}

/** `n` written the way `like` writes its price. */
export function formatLike(like: PriceText, n: number, decimals = like.decimals): string {
  const fixed = Math.max(0, n).toFixed(decimals);
  const [int, frac] = fixed.split(".");
  return `${like.prefix}${group(int, like.groupSep, like.lakh)}${frac ? like.decimalSep + frac : ""}${like.suffix}`;
}

/** Whole-percent saving of yearly over 12 months; null when it can't be read or isn't a saving. */
export function yearlySaving(monthly: PriceText | null, yearly: PriceText | null): number | null {
  if (!monthly || !yearly || monthly.value <= 0) return null;
  const pct = Math.round((1 - yearly.value / (monthly.value * 12)) * 100);
  return pct > 0 && pct < 100 ? pct : null;
}
