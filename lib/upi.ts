import { regionCurrency } from "./money";

/** UPI virtual payment address, e.g. yourname@upi or 9876543210@ybl */
// Neither side ends in a dot or a dash: "name@upi." passed, and no UPI app takes it
const UPI_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}[a-zA-Z0-9]@[a-zA-Z][a-zA-Z0-9.-]{0,62}[a-zA-Z0-9]$/;

export function normalizeUpi(v: string): string {
  return v.trim().toLowerCase();
}

/**
 * Whether a UPI ID is of any use to this person: UPI pays rupees between Indian bank accounts only. Someone who has
 * one saved, whose phone is set to India, or who is in India now.
 */
export function usesUpi(o: { upiId?: string | null; locale?: string; timeZone?: string }): boolean {
  return !!o.upiId || regionCurrency(o.locale) === "INR" || o.timeZone === "Asia/Kolkata" || o.timeZone === "Asia/Calcutta";
}

export function isValidUpi(v: string): boolean {
  return UPI_RE.test(normalizeUpi(v));
}

/**
 * Standard UPI deep link — opens GPay / PhonePe / Paytm / BHIM with the payee
 * and amount filled in. The payer still confirms in their UPI app.
 */
export function upiPayUrl(opts: { upiId: string; name: string; amountPaise: number; note?: string }): string {
  const params = new URLSearchParams({
    pa: normalizeUpi(opts.upiId),
    pn: opts.name,
    am: (opts.amountPaise / 100).toFixed(2),
    cu: "INR",
  });
  if (opts.note) params.set("tn", clipText(opts.note, 50));
  return `upi://pay?${params.toString().replace(/\+/g, "%20")}`;
}

/** Between two people UPI carries one lakh rupees in a payment, and most banks stop at that for the whole day. In paise. */
export const UPI_MOST = 1_00_000_00;

/** An amount in the payments UPI can carry: ₹1,50,000 is ₹1,00,000 and ₹50,000. */
export function upiParts(amountPaise: number): number[] {
  const out: number[] = [];
  for (let left = amountPaise; left > 0; left -= UPI_MOST) out.push(Math.min(left, UPI_MOST));
  return out;
}

/**
 * The first `max` characters of a text as a person counts them. Cutting by position could stop in the
 * middle of an emoji or an accented letter and leave half a character in the note the bank shows.
 */
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: "grapheme" }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  const parts = Seg ? Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment) : Array.from(text);
  let out = "";
  for (const p of parts) {
    if (out.length + p.length > max) break;
    out += p;
  }
  return out.trimEnd();
}

/**
 * Opens the UPI app for a pay link, and says so when none did. A phone with no UPI app (or a browser that
 * drops the link) did nothing at all on a tap, with no word why. When a UPI app opens, Orbit goes to the
 * background; if it is still in front after a moment, `onNothing` is called.
 */
export function openUpi(url: string, onNothing: () => void, waitMs = 1800): void {
  let left = false;
  const gone = () => (left = true);
  window.addEventListener("blur", gone, { once: true });
  document.addEventListener("visibilitychange", gone, { once: true });
  window.location.href = url;
  setTimeout(() => {
    window.removeEventListener("blur", gone);
    document.removeEventListener("visibilitychange", gone);
    if (stayedInFront(left, document.visibilityState)) onNothing();
  }, waitMs);
}

/** Nothing took the link: the app never lost focus and is still showing. */
export function stayedInFront(lostFocus: boolean, visibility: string): boolean {
  return !lostFocus && visibility === "visible";
}

export const NO_UPI_APP = "No UPI app opened on this phone. Copy the UPI ID and pay from your bank's app.";
