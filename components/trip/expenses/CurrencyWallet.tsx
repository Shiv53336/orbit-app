"use client";

import { useState, type CSSProperties } from "react";
import { currencyName, formatMoney } from "@/lib/money";
import type { CurrencyCode } from "@/lib/types";
import { cn } from "../../ui/cn";

export interface WalletCard {
  currency: CurrencyCode;
  totalMinor: number;
  count: number;
  /** Your net in this currency: + you get back, − you owe */
  myNet: number;
  /** There is something for this person to pay or to get, also when the two come to nothing */
  open: boolean;
}

/** Card faces, in turn: navy, slate blue, gold. Fixed colours (--color-money-*, end of globals.css) that read the same in both themes. */
const FACES: { bg: string; gold?: boolean }[] = [
  { bg: "linear-gradient(135deg, var(--color-money-navy-hi), var(--color-money-navy))" },
  { bg: "linear-gradient(135deg, var(--color-money-slate), var(--color-money-navy-hi))" },
  { bg: "linear-gradient(135deg, var(--color-money-gold), var(--color-money-gold-hi))", gold: true },
];

/** In em, of the text in the wallet: with the phone's text set large the cards grow with their words (74 px at the usual size) */
const CARD_H = 4.625;
/** How far each card behind the front one peeks out below it, and how much smaller it is */
const PEEK = 0.75;
const SHRINK = 0.05;
/** Fanned out: the gap from one card's top to the next */
const FAN_STEP = 5.125;

/** The wallet's spring: a little overshoot, as the cards settle */
const SPRING = "cubic-bezier(0.3, 1.25, 0.5, 1)";

/**
 * One card per currency the trip has spent in, stacked like cards in a wallet: the chosen one in
 * front, the others a little lower and smaller behind it. Tap the front card (or "Show all")
 * to fan them out; tap another card to bring it to the front. The total, the ticket, the list and
 * the balances follow the card in front. Each currency stays separate: nothing is converted.
 */
export function CurrencyWallet({ cards, value, onChange }: { cards: WalletCard[]; value: CurrencyCode; onChange: (c: CurrencyCode) => void }) {
  const [fan, setFan] = useState(false);
  const many = cards.length > 1;
  const sel = Math.max(0, cards.findIndex((c) => c.currency === value));
  // Front to back: the chosen card first, then the rest in their usual order
  const order = [sel, ...cards.map((_, i) => i).filter((i) => i !== sel)];
  const behind = Math.min(cards.length - 1, 2);
  const height = fan ? (cards.length - 1) * FAN_STEP + CARD_H : CARD_H + behind * PEEK;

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
    <div className="mn-purse">
      <div role="group" aria-label="Currencies on this trip" style={{ height: `${height}em` }}>
        {cards.map((card, i) => {
          const pos = order.indexOf(i);
          const face = FACES[i % FACES.length];
          const name = currencyName(card.currency);
          const shown = Math.min(pos, 2);
          const y = fan ? i * FAN_STEP : shown * PEEK;
          const scale = fan ? 1 : 1 - shown * SHRINK;
          const front = pos === 0;
          const status = card.myNet >= 50 ? `you get back ${formatMoney(card.myNet, card.currency)}` : card.myNet <= -50 ? `you owe ${formatMoney(-card.myNet, card.currency)}` : card.open ? "still open" : "settled";
          const style: CSSProperties = {
            background: face.bg,
            height: `${CARD_H}em`,
            transform: `translateY(${y}em) scale(${scale})`,
            zIndex: fan ? i + 1 : 10 - pos,
            transitionDelay: `${pos * 45}ms`,
            transitionTimingFunction: SPRING,
            opacity: !fan && pos > 2 ? 0 : 1,
          };
          return (
            <button
              key={card.currency}
              type="button"
              onClick={() => tap(i)}
              tabIndex={!fan && pos > 2 ? -1 : undefined}
              aria-pressed={many ? front : undefined}
              aria-label={`${name}: ${formatMoney(card.totalMinor, card.currency)} spent, ${card.count} ${card.count === 1 ? "expense" : "expenses"}, ${status}${many ? (front ? (fan ? "" : ". Show all currencies") : `. Show ${card.currency}`) : ""}`}
              className={cn("mn-cur motion-safe:transition-[transform,opacity] motion-safe:duration-500", face.gold && "mn-cur-gold")}
              style={style}
            >
              <span>
                <em>
                  {card.currency} <small>{name}</small>
                </em>
                <b>{formatMoney(card.totalMinor, card.currency)}</b>
              </span>
              <small>
                {card.count} {card.count === 1 ? "expense" : "expenses"}, {status}
              </small>
            </button>
          );
        })}
      </div>
      {many && (
        <span className="mn-lab">
          <span className="mn-small">Each currency is kept apart. Nothing is converted.</span>
          <button type="button" onClick={() => setFan((f) => !f)} aria-expanded={fan} aria-label={fan ? "Stack the currency cards" : "Show all currencies"} className="mn-text">
            {fan ? "Stack them" : "Show all"}
          </button>
        </span>
      )}
    </div>
  );
}
