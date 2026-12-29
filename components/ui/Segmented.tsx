"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";

/**
 * The one toggle for 2–3 views or modes: selected is the raised card with ink text.
 * A radio group: one option is chosen, the arrow keys move between options, and Tab
 * enters and leaves the group as one stop.
 */
export function Segmented<T extends string>({ options, value, onChange, className, label }: { options: { key: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const at = options.findIndex((o) => o.key === value);
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = options.findIndex((o) => o.key === value);
    const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (i + by + options.length) % options.length;
    onChange(options[next].key);
    box.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[next]?.focus();
  }
  return (
    <div
      ref={box}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
      className={cn("relative isolate grid bg-well p-1 rounded-2xl border border-line", options.length > 2 ? "t-label" : "t-body", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {/* The raised card slides from one option to the next */}
      {at >= 0 && (
        <span
          aria-hidden
          className="slide-pill absolute top-1 bottom-1 left-1 rounded-xl bg-card shadow-xs"
          style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${at * 100}%)` }}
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
          className={cn("relative z-[1] min-h-11 py-1.5 rounded-xl transition-colors duration-200 leading-snug [overflow-wrap:anywhere] px-1 font-semibold", o.key === value ? "text-ink" : "text-muted")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
