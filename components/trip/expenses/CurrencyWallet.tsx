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

/** Card faces, in turn: navy, gold, slate blue. Fixed colours that read the same in both themes. */
const FACES: { bg: string; text: string; ring: string; chip: string }[] = [
  { bg: "linear-gradient(135deg, var(--color-orbit-500), var(--color-navy) 72%)", text: "text-white", ring: "border-white/20", chip: "bg-white/15" },
  { bg: "linear-gradient(135deg, var(--color-gold-500), var(--color-gold-400) 80%)", text: "text-ongold", ring: "border-navy/15", chip: "bg-navy/10" },
  { bg: "linear-gradient(135deg, var(--color-orbit-400), var(--color-orbit-500) 70%, var(--color-navy))", text: "text-white", ring: "border-white/20", chip: "bg-white/15" },
];

const CARD_H = 156;
/** How far each card behind the front one peeks out below it, and how much smaller it is */
const PEEK = 22;
const SHRINK = 0.05;
/** Fanned out: the gap from one card's top to the next */
const FAN_STEP = CARD_H - 14;

/**
 * One card per currency the trip has spent in, stacked like cards in a wallet: the chosen one in
 * front, the others a little lower and smaller behind it. Tap a card to bring it to the front;
 * "Show all currencies" fans them out. Each currency stays separate: nothing is converted.
 */
export function CurrencyWallet({ cards, value, onChange }: { cards: WalletCard[]; value: CurrencyCode; onChange: (c: CurrencyCode) => void }) {
  const [fan, setFan] = useState(false);
  const many = cards.length > 1;
  const sel = Math.max(0, cards.findIndex((c) => c.currency === value));
  // Front to back: the chosen card first, then the rest in their usual order
  const order = [sel, ...cards.map((_, i) => i).filter((i) => i !== sel)];
  const behind = Math.min(cards.length - 1, 2);
  const height = fan ? (cards.length - 1) * FAN_STEP + CARD_H + 6 : CARD_H + behind * PEEK + 6;

  function tap(i: number) {
    const c = cards[i].currency;
    if (!many) return;
    if (!fan && i === sel) {
      setFan(true);
      return;
    }
    onChange(c);
    setFan(false);
  }

  return (
    <div>
      <div
        role="group"
        aria-label="Currencies on this trip"
        className="relative transition-[height] duration-500 ease-[var(--ease-spring)] motion-reduce:transition-none"
        style={{ height }}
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
            opacity: !fan && pos > 2 ? 0 : 1,
          };
          return (
            <button
              key={card.currency}
              type="button"
              onClick={() => tap(i)}
              tabIndex={!fan && pos > 2 ? -1 : undefined}
              aria-pressed={many ? front : undefined}
              aria-label={`${meta.name}: ${formatMoney(card.totalMinor, card.currency)} spent, ${card.count} ${card.count === 1 ? "expense" : "expenses"}, ${status}${many && !front ? `. Show ${card.currency}` : ""}`}
              className={cn(
                "absolute inset-x-0 top-0 rounded-3xl px-4.5 py-4 flex flex-col justify-between text-left overflow-hidden shadow-deep will-change-transform",
                "transition-[transform,opacity] duration-500 ease-[var(--ease-spring)] motion-reduce:transition-none",
                face.text,
                fan && front && "ring-[3px] ring-gold-400 ring-offset-2 ring-offset-warmbg",
              )}
              style={style}
            >
              {/* The orbit ring in the corner */}
              <span aria-hidden className={cn("absolute -right-10 -top-16 w-44 h-44 rounded-full border-2", face.ring)} />
              <span className="relative flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  <span className={cn("min-w-9 h-9 px-1.5 rounded-xl flex items-center justify-center t-title tabular-nums", face.chip)} aria-hidden>
                    {meta.symbol.trim()}
                  </span>
                  <span className="t-label font-semibold truncate opacity-90">{meta.name}</span>
                </span>
                <span className={cn("px-2 py-0.5 rounded-lg t-label font-semibold shrink-0", face.chip)}>{card.currency}</span>
              </span>
              <span className="relative block">
                <span className="block t-display tabular-nums">{formatMoney(card.totalMinor, card.currency)}</span>
                <span className="block t-label font-semibold tabular-nums opacity-80 truncate">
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
            <button type="button" onClick={() => setFan((f) => !f)} aria-expanded={fan} className="min-h-11 px-3 t-label font-semibold text-orbit-600 press">
              {fan ? "Fold the cards" : "Show all currencies"}
            </button>
          </div>
          <p className="t-label font-semibold text-muted text-center px-2">Tap a card to switch currency. Each one is kept separate, with no conversion.</p>
        </>
      )}
    </div>
  );
}
