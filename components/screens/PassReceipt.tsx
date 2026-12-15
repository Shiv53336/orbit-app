"use client";

import { useState } from "react";
import { PRODUCTS, PRO_BASE_PLANS } from "@/lib/plans";
import type { PlanPrices, PurchaseKind } from "@/lib/purchases";
import { cn } from "../ui/cn";
import { formatLike, readPrice } from "./priceText";

/**
 * The ticket the paywall shows after a purchase the server counted: a navy top with a tick that
 * draws itself, what was bought, the amount and when, and a perforated stub that tears off.
 * Google Play's order id doesn't reach the app, so the stub carries the plan's product id.
 */

/** Bar widths for the stub's barcode-like stripes (dark, gap, dark, gap…) */
const BARS = [3, 1, 2, 1, 4, 1, 1, 3, 2, 1, 1, 2, 3, 1, 2, 2, 1, 4, 1, 2, 1, 1, 3, 1, 2, 1, 3, 2, 1, 1, 2, 4, 1, 1, 2, 1, 3, 1, 2, 1];

function Barcode() {
  let x = 0;
  const rects: { x: number; w: number }[] = [];
  BARS.forEach((w, i) => {
    if (i % 2 === 0) rects.push({ x, w: w * 2.4 });
    x += w * 2.4 + 1.6;
  });
  return (
    <svg viewBox={`0 0 ${x} 44`} preserveAspectRatio="none" className="block w-full h-11 text-ink" aria-hidden>
      {rects.map((r) => (
        <rect key={r.x} x={r.x} width={r.w} height={44} fill="currentColor" />
      ))}
    </svg>
  );
}

/** The two half-circle bites at the perforation, in the colour behind the ticket */
function Notches() {
  return (
    <>
      <span aria-hidden className="absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-hero" />
      <span aria-hidden className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-hero" />
    </>
  );
}

export function PassReceipt({ kind, prices, tripName, reason, at }: { kind: PurchaseKind; prices: PlanPrices; tripName?: string; reason: "new-trip" | "unlock"; at: number }) {
  const [tearing, setTearing] = useState(false);
  const [torn, setTorn] = useState(false);
  const isPass = kind === "pass";
  const trial = kind === "yearly" && prices.yearlyTrial;

  const title = isPass ? (tripName ? `Trip Pass for ${tripName}` : "Trip Pass") : kind === "yearly" ? "Orbit Pro, yearly" : "Orbit Pro, monthly";
  const sub = isPass ? (reason === "new-trip" ? "For your next trip, for everyone in it" : "Every feature, for everyone in this trip") : "Unlimited trips, every feature";
  const yearly = readPrice(prices.yearly);
  const paid = isPass ? prices.pass : kind === "monthly" ? prices.monthly : trial ? (yearly ? `${formatLike(yearly, 0, 0)} today` : "Free for 7 days") : prices.yearly;
  const headline = isPass ? "Your Trip Pass is ready" : trial ? "Your free week has started" : "Welcome to Orbit Pro";
  const line = isPass
    ? reason === "new-trip"
      ? "Your next trip has every feature, for everyone in it."
      : "This trip has every feature now, for everyone in it."
    : trial
      ? `Then ${prices.yearly} a year. Cancel any time in Google Play.`
      : "Every new trip now has every feature.";
  const when = new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const code = isPass ? PRODUCTS.tripPass : `${PRODUCTS.pro} · ${PRO_BASE_PLANS[kind]}`;

  function tear() {
    if (tearing) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) setTorn(true);
    else setTearing(true);
  }

  return (
    <div className="rounded-[28px] bg-hero px-4 pt-6 pb-5 flex flex-col items-center gap-4 text-center" role="status" aria-live="polite">
      <span className="w-[72px] h-[72px] rounded-full bg-gold-400 flex items-center justify-center shadow-[0_0_0_10px_rgba(233,196,106,0.15),0_0_0_22px_rgba(233,196,106,0.07)] animate-pop">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path pathLength={1} d="m5 12 5 5 9-10" stroke="var(--color-ongold)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.6s", animationDelay: "0.25s" }} />
        </svg>
      </span>
      <div className="space-y-1">
        <p className="t-label font-semibold text-gold-400">Payment successful</p>
        <h2 className="t-headline text-white">{headline}</h2>
        <p className="t-label text-hero-muted max-w-[30ch] mx-auto">{line}</p>
      </div>

      <div className="w-full max-w-[340px] text-left animate-fade-up [animation-delay:0.15s]">
        <div className="relative bg-card rounded-t-3xl p-4 pb-5">
          <div className="flex items-center gap-3">
            <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden className="shrink-0">
              <rect width="40" height="40" rx="11" fill="#14213d" />
              <circle cx="20" cy="20" r="7.5" fill="#e9c46a" />
              <path d="M7 25c3 6 25 2 28-8" stroke="#e9c46a" strokeWidth="2" fill="none" strokeLinecap="round" />
              <circle cx="33" cy="12" r="2.6" fill="#fff" />
            </svg>
            <span className="min-w-0">
              <b className="block t-title text-ink truncate">{title}</b>
              <span className="block t-label text-muted">{sub}</span>
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3">
            <div>
              <dt className="t-label text-muted">Paid</dt>
              <dd className="t-body font-bold text-ink tabular-nums">{paid}</dd>
            </div>
            <div className="text-right">
              <dt className="t-label text-muted">Through</dt>
              <dd className="t-body font-bold text-ink">Google Play</dd>
            </div>
            <div className="col-span-2">
              <dt className="t-label text-muted">Bought on</dt>
              <dd className="t-body font-bold text-ink tabular-nums">{when}</dd>
            </div>
          </dl>
        </div>

        <div className="relative h-0 bg-card">
          <span aria-hidden className="absolute left-4 right-4 top-0 border-t-2 border-dashed border-line" />
          <Notches />
        </div>

        <div
          className={cn("relative bg-card rounded-b-3xl px-4 pt-4 pb-3 origin-[20%_0]", tearing && "tear-off", torn && "invisible")}
          onAnimationEnd={(e) => e.target === e.currentTarget && tearing && setTorn(true)}
          aria-hidden={torn || undefined}
        >
          <Barcode />
          <div className="mt-1 flex justify-between gap-2 t-label font-semibold text-muted">
            <span>ORBIT</span>
            <span className="truncate">{code}</span>
          </div>
        </div>
      </div>

      {!torn && (
        <button type="button" onClick={tear} disabled={tearing} className="min-h-11 px-3 t-label font-semibold text-gold-400 press disabled:opacity-45">
          Tear off the stub
        </button>
      )}
    </div>
  );
}
