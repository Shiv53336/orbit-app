"use client";

import { useState, type CSSProperties } from "react";
import { CURRENCY_META, formatMoney } from "@/lib/money";
import type { CurrencyCode } from "@/lib/types";
import { cn } from "../../ui/cn";

export interface WalletCard {
  currency: CurrencyCode;
  totalMinor: number;
  count: number;
  /** Your net in this currency: + you get back, − you owe */
  myNet: number;
}

/**
 * Card faces, in turn: navy, gold, slate blue (the mockup's yen, rupee and dollar cards).
 * Fixed colours (--color-money-*, end of globals.css) that read the same in both themes.
 */
const FACES: { bg: string; text: string; ring: string; chip: string }[] = [
  { bg: "linear-gradient(135deg, var(--color-money-navy-hi), var(--color-money-navy))", text: "text-white", ring: "border-white/18", chip: "bg-white/18" },
  { bg: "linear-gradient(135deg, var(--color-money-gold), var(--color-money-gold-hi))", text: "text-ongold", ring: "border-white/30", chip: "bg-white/35" },
  { bg: "linear-gradient(135deg, var(--color-money-slate), var(--color-money-navy-hi))", text: "text-white", ring: "border-white/18", chip: "bg-white/18" },
];

const CARD_H = 156;
/** How far each card behind the front one peeks out below it, and how much smaller it is */
const PEEK = 24;
const SHRINK = 0.05;
/** Fanned out: the gap from one card's top to the next */
const FAN_STEP = 132;

/** The wallet's spring: a little overshoot, like the mockup's cards settling */
const SPRING = "cubic-bezier(0.3, 1.25, 0.5, 1)";

/**
 * One card per currency the trip has spent in, stacked like cards in a wallet: the chosen one in
 * front, the others a little lower and smaller behind it. Tap the front card (or "Show all
 * currencies") to fan them out; tap another card to bring it to the front. Each currency stays
 * separate: nothing is converted.
 */
export function CurrencyWallet({ cards, value, onChange }: { cards: WalletCard[]; value: CurrencyCode; onChange: (c: CurrencyCode) => void }) {
  const [fan, setFan] = useState(false);
  const many = cards.length > 1;
  const sel = Math.max(0, cards.findIndex((c) => c.currency === value));
  // Front to back: the chosen card first, then the rest in their usual order
  const order = [sel, ...cards.map((_, i) => i).filter((i) => i !== sel)];
  const behind = Math.min(cards.length - 1, 2);
  const height = fan ? (cards.length - 1) * FAN_STEP + CARD_H + 18 : CARD_H + behind * PEEK + 6;

  function tap(i: number) {
    if (!many) return;
    if (!fan && i === sel) {
      setFan(true);
      return;
    }
    onChange(cards[i].currency);
    setFan(false);
  }

  return (
    <div>
      <div
        role="group"
        aria-label="Currencies on this trip"
        className="relative motion-safe:transition-[height] motion-safe:duration-500"
        style={{ height, transitionTimingFunction: SPRING }}
      >
        {cards.map((card, i) => {
          const pos = order.indexOf(i);
          const face = FACES[i % FACES.length];
          const meta = CURRENCY_META[card.currency];
          const shown = Math.min(pos, 2);
          const y = fan ? i * FAN_STEP : shown * PEEK;
          const scale = fan ? 1 : 1 - shown * SHRINK;
          const front = pos === 0;
          const status = card.myNet >= 50 ? `you get back ${formatMoney(card.myNet, card.currency)}` : card.myNet <= -50 ? `you owe ${formatMoney(-card.myNet, card.currency)}` : "settled";
          const style: CSSProperties = {
            background: face.bg,
            height: CARD_H,
            transform: `translateY(${y}px) scale(${scale})`,
            zIndex: fan ? i + 1 : 10 - pos,
            transitionDelay: `${pos * 45}ms`,
            transitionTimingFunction: SPRING,
            opacity: !fan && pos > 2 ? 0 : 1,
            boxShadow: "0 14px 30px -10px rgba(20, 33, 61, 0.5)",
          };
          return (
            <button
              key={card.currency}
              type="button"
              onClick={() => tap(i)}
              tabIndex={!fan && pos > 2 ? -1 : undefined}
              aria-pressed={many ? front : undefined}
              aria-label={`${meta.name}: ${formatMoney(card.totalMinor, card.currency)} spent, ${card.count} ${card.count === 1 ? "expense" : "expenses"}, ${status}${many ? (front ? (fan ? "" : ". Show all currencies") : `. Show ${card.currency}`) : ""}`}
              className={cn(
                "absolute inset-x-0 top-0 rounded-3xl px-4.5 py-4 flex flex-col justify-between text-left overflow-hidden will-change-transform origin-top",
                "motion-safe:transition-[transform,opacity] motion-safe:duration-500",
                many ? "cursor-pointer" : "cursor-default",
                face.text,
              )}
              style={style}
            >
              {/* The orbit ring in the corner */}
              <span aria-hidden className={cn("absolute -right-10 -top-15 w-[170px] h-[170px] rounded-full border-2", face.ring)} />
              <span className="relative flex items-center justify-between gap-2">
                <span className="t-body font-bold truncate">{sentenceCase(meta.name)}</span>
                <span className={cn("px-2 py-0.5 rounded-lg t-label font-extrabold shrink-0", face.chip)}>{card.currency}</span>
              </span>
              <span className="relative block">
                <span className="block t-hero tabular-nums">{formatMoney(card.totalMinor, card.currency)}</span>
                <span className="block t-label font-semibold tabular-nums opacity-80 truncate mt-0.5">
                  {card.count} {card.count === 1 ? "expense" : "expenses"} · {status}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {many && (
        <>
          <div className="flex justify-center mt-1">
            <button type="button" onClick={() => setFan((f) => !f)} aria-expanded={fan} className="min-h-11 px-3 t-label font-bold text-orbit-600 press">
              {fan ? "Stack the cards" : "Show all currencies"}
            </button>
          </div>
          <p className="t-label font-semibold text-muted text-center px-1 mt-0.5">Tap a card to switch currency. Each one is kept separate, with no conversion.</p>
        </>
      )}
    </div>
  );
}

/** "Indian Rupee" → "Indian rupee", like the mockup's cards */
export function sentenceCase(s: string) {
  const [first, ...rest] = s.split(" ");
  return [first, ...rest.map((w) => w.toLowerCase())].join(" ");
}
