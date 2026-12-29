"use client";

import { useRef, type KeyboardEvent, type Ref } from "react";

/**
 * Expenses, Balances, Breakdown: a white pill that slides to the chosen view, and stays under the bar while the
 * list scrolls. A radio group: arrow keys move between views, Tab enters and leaves it.
 */
export function ViewSwitch<T extends string>({ options, value, onChange, label, barRef }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; label: string; barRef?: Ref<HTMLDivElement> }) {
  const box = useRef<HTMLDivElement>(null);
  const at = options.findIndex((o) => o.key === value);
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (at + by + options.length) % options.length;
    onChange(options[next].key);
    box.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[next]?.focus();
  }
  return (
    <div ref={barRef} className="mn-tabs">
      <div ref={box} role="radiogroup" aria-label={label} onKeyDown={onKey} className="mn-seg" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {at >= 0 && <i aria-hidden className="slide-pill" style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${at * 100}%)` }} />}
        {options.map((o) => (
          <button key={o.key} type="button" role="radio" aria-checked={o.key === value} tabIndex={o.key === value ? 0 : -1} onClick={() => onChange(o.key)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
