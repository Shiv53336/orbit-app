"use client";

import type { ReactNode } from "react";
import { formatMoney } from "@/lib/money";
import type { CurrencyCode } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { RollingNumber } from "../../ui/SlidingTabs";
import { cn } from "../../ui/cn";

/** The navy-blue gradient card shared by the balance card and the solo card (the mockup's .xhero) */
export const HERO_BG = "linear-gradient(150deg, var(--color-money-navy-hi), var(--color-money-navy) 70%)";
export const HERO_MUTED = { color: "var(--color-money-hero-muted)" } as const;

export function HeroCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="relative overflow-hidden rounded-[28px] text-white p-4.5 shadow-deep" style={{ background: HERO_BG }}>
      <span aria-hidden className="absolute -right-15 -top-20 w-[220px] h-[220px] rounded-full border-2 border-gold-400/22" />
      {children}
    </section>
  );
}

/** Total trip spend | Your share */
export function HeroTotals({ left, right }: { left: [string, string]; right: [string, string] }) {
  return (
    <div className="relative z-[1] grid grid-cols-2 gap-2.5 bg-white/6 rounded-[18px] p-3 border border-white/10 mt-3.5 mb-3">
      {[left, right].map(([k, v], i) => (
        <div key={k} className={cn("min-w-0", i > 0 && "border-l border-white/15 pl-3")}>
          <p className="t-label font-semibold" style={HERO_MUTED}>
            {k}
          </p>
          <p className="t-title font-extrabold tabular-nums mt-0.5 truncate">{v}</p>
        </div>
      ))}
    </div>
  );
}

/** The two buttons along the bottom of the hero: white (gold when you owe) and glass */
export function heroBtn(kind: "main" | "pay" | "glass") {
  return cn(
    "press min-h-12 px-2.5 rounded-[14px] t-body font-extrabold whitespace-nowrap inline-flex items-center justify-center gap-1.5",
    kind === "main" && "bg-white text-ongold",
    kind === "pay" && "bg-gold-400 text-ongold",
    kind === "glass" && "bg-white/10 hover:bg-white/15 text-white border border-white/20",
  );
}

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
  const pill = state === "receive" ? "To receive" : state === "pay" ? "To pay" : "Settled";

  return (
    <HeroCard label="Your balance">
      <div className="relative z-[1] flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="t-label font-extrabold uppercase tracking-[0.08em]" style={HERO_MUTED}>
            Your balance
          </p>
          <p className="t-hero text-white mt-1">
            {state === "settled" ? (
              "You're all settled"
            ) : (
              <>
                {state === "receive" ? "You get back " : "You owe "}
                {/* key: a new currency starts fresh instead of rolling from another currency's figure */}
                <RollingNumber key={cur} value={Math.abs(myNet)} format={fm} />
              </>
            )}
          </p>
          {who && (
            <p className="t-label font-semibold mt-1" style={HERO_MUTED}>
              {who}
            </p>
          )}
        </div>
        <span className={cn("px-2.5 py-1 rounded-full t-label font-extrabold border shrink-0", state === "pay" ? "bg-gold-400 text-ongold border-gold-400" : "bg-white/10 text-white border-white/20")}>{pill}</span>
      </div>
      <HeroTotals left={["Total trip spend", fm(totalMinor)]} right={["Your share", fm(shareMinor)]} />
      <div className="relative z-[1] grid grid-cols-2 gap-2">
        <button type="button" onClick={onSettle} className={heroBtn(state === "pay" ? "pay" : "main")}>
          Settle up
        </button>
        <button type="button" onClick={onSummary} className={heroBtn("glass")}>
          <Icon name="chat" className="w-[18px] h-[18px]" strokeWidth={2} />
          Share summary
        </button>
      </div>
    </HeroCard>
  );
}
