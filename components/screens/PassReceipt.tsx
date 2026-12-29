"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PaywallReason } from "@/lib/paywallOffer";
import type { PlanPrices, PurchaseKind } from "@/lib/purchases";
import { cn } from "../ui/cn";
import { formatLike, readPrice } from "./priceText";

/**
 * The ticket the paywall shows after a purchase the server counted, on a full navy screen:
 * a gold tick that draws itself, what was bought, the amount and when, and a perforated stub
 * that can be pulled down (or torn off with the button under it).
 * Google Play's order id doesn't reach the app, so the stub names the pass.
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
    <svg viewBox={`0 0 ${x} 52`} preserveAspectRatio="none" className="block w-full h-[52px] text-paper-ink" aria-hidden>
      {rects.map((r) => (
        <rect key={r.x} x={r.x} width={r.w} height={52} fill="currentColor" />
      ))}
    </svg>
  );
}

/** The two round bites at the perforation, in the navy behind the ticket (each half clipped by its card) */
function Notches({ at }: { at: "top" | "bottom" }) {
  const y = at === "top" ? "-top-3" : "-bottom-3";
  return (
    <>
      <span aria-hidden className={cn("absolute -left-3 w-6 h-6 rounded-full rcp-bite", y)} />
      <span aria-hidden className={cn("absolute -right-3 w-6 h-6 rounded-full rcp-bite", y)} />
    </>
  );
}

function reduced() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** How far down the stub sits once torn */
const TORN_Y = 90;

const small = { fontSize: "0.8125rem", lineHeight: 1.35 } as const;

export function PassReceipt({
  kind,
  prices,
  tripName,
  reason,
  others = 0,
  at,
  onDone,
}: {
  kind: PurchaseKind;
  prices: PlanPrices;
  tripName?: string;
  reason: PaywallReason;
  /** With Orbit Pro: how many other trips of this person were unlocked with it */
  others?: number;
  at: number;
  onDone: () => void;
}) {
  const [y, setY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [torn, setTorn] = useState(false);
  const drag = useRef<{ id: number; y0: number } | null>(null);
  const isBig = kind === "big";
  const isPass = kind === "pass" || isBig;
  const trial = kind === "yearly" && prices.yearlyTrial;

  const title = isPass ? (isBig ? "Big Group Pass" : "Trip Pass") : kind === "yearly" ? "Orbit Pro, yearly" : "Orbit Pro, monthly";
  // The trip it was bought from is unlocked by now, with Orbit Pro too
  const forTrip = reason === "unlock" && tripName ? tripName : null;
  const sub = isPass ? (forTrip ? "Every feature, for everyone in it" : "For one trip") : "Every trip you make";
  const yearly = readPrice(prices.yearly);
  const paid = isPass ? (isBig ? prices.big : prices.pass) : kind === "monthly" ? prices.monthly : trial ? (yearly ? `${formatLike(yearly, 0, 0)} today` : "Free for 7 days") : prices.yearly;
  const headline = isPass ? (reason === "unlock" ? "Unlocked for everyone" : "Your pass is ready") : trial ? "Your free week has started" : "Welcome to Orbit Pro";
  const line = isPass
    ? reason === "new-trip"
      ? "Your next trip has every feature, for everyone in it."
      : reason === "profile"
        ? "Open a free trip, then Trip info, and unlock it there."
        : "This trip has every feature now, for everyone in it."
    : `${forTrip ? `${forTrip} is unlocked${others ? `, and so ${others === 1 ? "is the other trip" : `are the ${others} other trips`} you made` : ""}. New trips you make are too.` : others ? `${others === 1 ? "The trip" : `The ${others} trips`} you made ${others === 1 ? "is" : "are"} unlocked, and new ones are too.` : "Every new trip you make has every feature."}${trial ? ` After 7 days it is ${prices.yearly} a year, until you cancel in Google Play.` : ""}`;
  const when = new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const forWhat = isPass ? (forTrip ?? (reason === "new-trip" ? "Your next trip" : "One trip")) : forTrip ? `${forTrip}, and every trip you make` : "Every trip you make";
  const doneLabel = reason === "new-trip" ? "Create my trip" : reason === "profile" ? "Done" : "Back to the trip";

  // The ticket rises in just after the tick (straight in when motion is reduced)
  const [shown, setShown] = useState(reduced);
  useEffect(() => {
    if (shown) return;
    const t = setTimeout(() => setShown(true), 30);
    return () => clearTimeout(t);
  }, [shown]);

  function settle(tear: boolean) {
    setTorn(tear);
    setY(tear ? TORN_Y : 0);
  }

  const stubEvents = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      drag.current = { id: e.pointerId, y0: e.clientY - y };
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      let n = e.clientY - d.y0;
      // It resists past 60 px until it gives
      if (!torn && n > 60) n = 60 + (n - 60) * 0.35;
      setY(Math.max(-4, n));
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      setDragging(false);
      settle(y > 48);
    },
    onPointerCancel: () => {
      drag.current = null;
      setDragging(false);
      settle(torn);
    },
  };

  const field = (label: string, value: string, wide = false) => (
    <div className={cn("mt-3.5 min-w-0", wide && "col-span-full")}>
      <dt className="t-label font-bold text-paper-muted" style={small}>
        {label}
      </dt>
      <dd className="t-body font-bold tabular-nums [overflow-wrap:anywhere]">
        {value}
      </dd>
    </div>
  );

  return (
    <div className="min-h-full px-[18px] pt-[calc(var(--safe-t)+24px)] pb-[max(30px,var(--safe-b))] flex flex-col items-center gap-4 text-center">
      <span className="mt-2 w-[76px] h-[76px] rounded-full bg-gold-400 flex items-center justify-center rcp-rings animate-pop shrink-0" aria-hidden>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
          <path pathLength={1} d="m5 12 5 5 9-10" stroke="var(--color-ongold)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.6s", animationDelay: "0.35s" }} />
        </svg>
      </span>
      <div role="status" className="flex flex-col items-center gap-2">
        <span className="sr-only">Payment successful.</span>
        <h2 className="t-hero text-white outline-none" style={{ lineHeight: 1.08, letterSpacing: "-0.03em" }}>
          {headline}
        </h2>
        <p className="t-body pw-sub max-w-[34ch] [overflow-wrap:anywhere]">
          {line}
        </p>
      </div>

      <div
        className="w-full max-w-[340px] text-left rcp-ticket"
        style={{
          opacity: shown ? 1 : 0,
          transform: shown ? "none" : "translateY(70px)",
          // A torn stub hangs below the ticket: what follows moves down to make room
          marginBottom: torn ? TORN_Y + 8 : 0,
          transition: "opacity 0.45s ease 0.15s, transform 0.6s var(--ease-spring) 0.15s, margin-bottom 0.45s var(--ease-soft)",
        }}
      >
        <div className="relative overflow-hidden bg-paper text-paper-ink rounded-t-3xl p-[18px]">
          <Notches at="bottom" />
          <div className="flex items-center gap-2.5">
            <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden className="shrink-0">
              <rect width="40" height="40" rx="11" fill="#14213d" />
              <circle cx="20" cy="20" r="7.5" fill="#e9c46a" />
              <path d="M7 25c3 6 25 2 28-8" stroke="#e9c46a" strokeWidth="2" fill="none" strokeLinecap="round" />
              <circle cx="33" cy="12" r="2.6" fill="#fff" />
            </svg>
            <span className="min-w-0">
              <b className="block t-headline" style={{ lineHeight: 1.2, letterSpacing: "-0.02em", fontWeight: 700 }}>
                {title}
              </b>
              <span className="block t-label text-paper-muted">
                {sub}
              </span>
            </span>
          </div>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(8.5em,1fr))] gap-x-4">
            {field("For", forWhat, true)}
            {paid && field("Paid", paid)}
            {field("Bought on", when)}
            {field("Through", "Google Play")}
          </dl>
        </div>

        <div className="relative h-0 z-[1]">
          <span aria-hidden className="absolute left-3.5 right-3.5 -top-px border-t-2 border-dashed border-paper-line" />
        </div>

        <div
          {...stubEvents}
          className={cn("relative overflow-hidden bg-paper rounded-b-3xl px-[18px] py-4 origin-[20%_0] touch-none select-none", torn && !dragging ? "pointer-events-none" : dragging ? "cursor-grabbing" : "cursor-grab")}
          style={{ transform: y ? `translateY(${y}px) rotate(${-y * 0.045}deg)` : undefined, transition: dragging ? "none" : "transform 0.45s var(--ease-spring)" }}
          role="img"
          aria-label={torn ? "Ticket stub, torn off" : "Ticket stub. Drag it down to tear it off."}
        >
          <Notches at="top" />
          <Barcode />
          <div className="mt-1 flex justify-between gap-2 t-label font-bold text-paper-muted tracking-[0.06em]" style={small}>
            <span>ORBIT</span>
            <span className="uppercase text-right">{title}</span>
          </div>
        </div>
      </div>

      <button type="button" onClick={() => settle(!torn)} className="min-h-11 px-3 t-label font-bold text-gold-400">
        {torn ? "Put the stub back" : "Pull the stub down, or tap here to tear it off"}
      </button>
      <div className="w-full max-w-[340px]">
        <button type="button" onClick={onDone} className="w-full min-h-14 rounded-2xl bg-gold-400 hover:bg-gold-500 text-ongold t-body font-extrabold press pw-gold-shadow">
          {doneLabel}
        </button>
      </div>
    </div>
  );
}
