/** UPI virtual payment address, e.g. shiv@okhdfcbank or 9876543210@ybl */
const UPI_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;

export function normalizeUpi(v: string): string {
  return v.trim().toLowerCase();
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
  if (opts.note) params.set("tn", opts.note.slice(0, 50));
  return `upi://pay?${params.toString().replace(/\+/g, "%20")}`;
}
