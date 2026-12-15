"use client";

import { formatMoney } from "@/lib/money";
import type { CurrencyCode } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { RollingNumber } from "../../ui/SlidingTabs";
import { cn } from "../../ui/cn";

/** The navy card under the wallet: your balance in the chosen currency, the totals, and the two actions. */
export function BalanceHero({
  cur,
  myNet,
  who,
  totalMinor,
  shareMinor,
  onSettle,
  onSummary,
}: {
  cur: CurrencyCode;
  myNet: number;
  /** "₹400 to Asha · ₹120 from Ravi" */
  who: string;
  totalMinor: number;
  shareMinor: number;
  onSettle: () => void;
  onSummary: () => void;
}) {
  const fm = (minor: number) => formatMoney(Math.round(minor), cur);
  const state = myNet >= 50 ? "receive" : myNet <= -50 ? "pay" : "settled";
  const line = state === "receive" ? "You are owed" : state === "pay" ? "You owe" : "All settled";
  const pill = state === "receive" ? "To receive" : state === "pay" ? "To pay" : "Settled";

  return (
    <section aria-label="Your balance" className="relative overflow-hidden rounded-[28px] bg-hero text-white p-4.5 shadow-deep">
      <span aria-hidden className="absolute -right-16 -top-20 w-56 h-56 rounded-full border-2 border-gold-400/20" />
      <div className="relative flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="t-label font-semibold uppercase tracking-[0.08em] text-hero-muted">Your balance</p>
          <p className="t-display text-white mt-1">
            {/* key: a new currency starts fresh instead of rolling from another currency's figure */}
            <RollingNumber key={cur} value={state === "settled" ? 0 : Math.abs(myNet)} format={fm} />
          </p>
          <p className="t-label font-semibold text-white mt-0.5">{line}</p>
          {who && <p className="t-label font-semibold text-hero-muted mt-1">{who}</p>}
        </div>
        <span className={cn("px-2.5 py-1 rounded-full t-label font-semibold border shrink-0", state === "pay" ? "bg-gold-400 text-ongold border-gold-400" : "bg-white/10 text-white border-white/20")}>{pill}</span>
      </div>
      <div className="relative grid grid-cols-2 gap-2.5 bg-white/5 rounded-[18px] p-3 border border-white/10 mt-3.5">
        <div className="min-w-0">
          <p className="t-label font-semibold text-hero-muted">Total trip spend</p>
          <p className="t-title tabular-nums mt-0.5 truncate">{fm(totalMinor)}</p>
        </div>
        <div className="min-w-0 border-l border-white/15 pl-3">
          <p className="t-label font-semibold text-hero-muted">Your share</p>
          <p className="t-title tabular-nums mt-0.5 truncate">{fm(shareMinor)}</p>
        </div>
      </div>
      <div className="relative grid grid-cols-2 gap-2 mt-3">
        <button type="button" onClick={onSettle} className="press min-h-12 px-3 rounded-[14px] bg-gold-400 text-ongold t-body font-semibold shadow-xs">
          Settle up
        </button>
        <button type="button" onClick={onSummary} className="press min-h-12 px-3 rounded-[14px] bg-white/10 hover:bg-white/15 text-white t-body font-semibold border border-white/20 inline-flex items-center justify-center gap-1.5">
          <Icon name="chat" className="w-4 h-4" strokeWidth={1.9} />
          Share summary
        </button>
      </div>
    </section>
  );
}
