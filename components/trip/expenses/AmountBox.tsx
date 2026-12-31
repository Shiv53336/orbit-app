"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { shownAmount, typeAmount, type AmountMarks } from "@/lib/amountInput";
import { measured } from "@/lib/fit";
import { currencyChoices, currencyMeta, currencyName } from "@/lib/money";
import { CURRENCIES, type CurrencyCode } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { radioKeys } from "./parts";

/** The figure stays in the middle of the sheet until it would have to be smaller than this to do so */
const SMALLEST_CENTRED = 0.6;

/**
 * The amount of an expense, with its currency beside it and the trip's own currencies under it. The box is exactly as
 * wide as what stands in it (a copy of the figure behind the input sets the width), so it stays in the middle, and it
 * shrinks as a whole before a digit is cut off.
 */
export function AmountBox({
  raw,
  onRaw,
  marks,
  currency,
  onCurrency,
  quick,
  note,
  inputRef,
}: {
  /** What was typed (lib/amountInput.ts) */
  raw: string;
  onRaw: (raw: string) => void;
  marks: AmountMarks;
  currency: CurrencyCode;
  onCurrency: (c: CurrencyCode) => void;
  /** The currencies offered under the amount */
  quick: CurrencyCode[];
  note: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const shown = shownAmount(raw, marks);
  const row = useRef<HTMLDivElement>(null);
  const sym = currencyMeta(currency).symbol.trim();
  const choices = currencyChoices(quick);

  // Marks come and go around the caret: it stays beside the figure it was beside
  const caret = useRef<number | null>(null);
  const selection = useRef({ all: false, forward: false });
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el && caret.current !== null && document.activeElement === el) el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const before = (e: InputEvent) => {
      selection.current = { all: el.value.length > 0 && el.selectionStart === 0 && el.selectionEnd === el.value.length, forward: e.inputType === "deleteContentForward" };
    };
    el.addEventListener("beforeinput", before);
    return () => el.removeEventListener("beforeinput", before);
  }, [inputRef]);

  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const fit = () =>
      measured(el, () => {
        const figure = el.children[0] as HTMLElement;
        const side = (el.children[1] as HTMLElement).offsetWidth + 10;
        el.style.setProperty("--k", "1");
        const need = figure.offsetWidth;
        const all = el.clientWidth;
        const centred = (all - 2 * side) / need;
        el.style.setProperty("--k", Math.min(1, centred >= SMALLEST_CENTRED ? centred : Math.min(SMALLEST_CENTRED, (all - side) / need)).toFixed(3));
      });
    fit();
    void document.fonts?.ready.then(fit);
    if (typeof ResizeObserver === "undefined") return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w) return;
      w = el.clientWidth;
      fit();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown, sym, quick.length]);

  return (
    <>
      <div ref={row} className="mn-amount">
        <div className="mn-amount-in">
          <span aria-hidden>{sym}</span>
          <label htmlFor="ex-amount" className="sr-only">
            Amount in {currencyMeta(currency).name}
          </label>
          <span className="mn-amount-num">
            <span aria-hidden>{shown || "0"}</span>
            <input
              id="ex-amount"
              ref={inputRef}
              aria-describedby={note ? "ex-amount-read" : undefined}
              required
              inputMode="decimal"
              autoComplete="off"
              value={shown}
              onChange={(e) => {
                const t = typeAmount(raw, e.target.value, marks, { caret: e.target.selectionStart ?? undefined, ...selection.current });
                caret.current = t.caret;
                selection.current = { all: false, forward: false };
                onRaw(t.raw);
              }}
              placeholder="0"
            />
          </span>
        </div>
        <span className="mn-amount-cur">
          <span className="mn-curpick">
            {quick.length > 1 ? <span aria-hidden>More</span> : <span aria-hidden>{currency}</span>}
            <Icon name="chevronDown" className="w-4 h-4" strokeWidth={2.2} />
            <select aria-label="Currency" value={currency} onChange={(e) => onCurrency(e.target.value as CurrencyCode)}>
              {/* A currency this version doesn't know (saved by a newer one) stays pickable */}
              {!(CURRENCIES as readonly string[]).includes(currency) && <option value={currency}>{currency}</option>}
              <optgroup label="On this trip">
                {choices.first.map((c) => (
                  <option key={c} value={c}>
                    {currencyName(c)} ({c})
                  </option>
                ))}
              </optgroup>
              <optgroup label="All currencies, A to Z">
                {choices.rest.map((c) => (
                  <option key={c} value={c}>
                    {currencyName(c)} ({c})
                  </option>
                ))}
              </optgroup>
            </select>
          </span>
        </span>
      </div>
      {note && (
        <p id="ex-amount-read" role="status" className="mn-small mt-2 text-center">
          {note}
        </p>
      )}
      {quick.length > 1 && (
        <div role="radiogroup" aria-label="Currencies on this trip" onKeyDown={radioKeys} className="mn-curs">
          {quick.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={currency === c} tabIndex={currency === c ? 0 : -1} aria-label={currencyName(c)} onClick={() => onCurrency(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
