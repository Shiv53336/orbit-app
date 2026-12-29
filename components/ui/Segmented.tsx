"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";

/**
 * The one toggle for 2–3 views or modes, in the look of every row of tabs (.pp-tabs in paper.css).
 * A radio group: one option is chosen, the arrow keys move between options, and Tab
 * enters and leaves the group as one stop.
 */
export function Segmented<T extends string>({ options, value, onChange, className, label }: { options: { key: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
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
      className={cn("pp-tabs", className)}
    >
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={o.key === value} tabIndex={o.key === value ? 0 : -1} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
