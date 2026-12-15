"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "../../ui/cn";

/**
 * Expenses | Balances | Breakdown, as in the mockup (.seg2): a warm well with a white pill that
 * slides to the chosen view. A radio group: arrow keys move between views, Tab enters and leaves it.
 */
export function ViewSwitch<T extends string>({ options, value, onChange, label, className }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; label: string; className?: string }) {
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
    <div
      ref={box}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
      className={cn("relative grid bg-well p-1 rounded-[14px]", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {at >= 0 && (
        <span
          aria-hidden
          className="slide-pill absolute top-1 bottom-1 left-1 rounded-[11px] bg-card"
          style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${at * 100}%)`, boxShadow: "0 2px 8px rgba(20, 33, 61, 0.15)" }}
        />
      )}
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={o.key === value}
          tabIndex={o.key === value ? 0 : -1}
          onClick={() => onChange(o.key)}
          className={cn("relative z-[1] min-h-11 px-1 rounded-[11px] t-label font-extrabold truncate transition-colors duration-200", o.key === value ? "text-ink" : "text-muted")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
