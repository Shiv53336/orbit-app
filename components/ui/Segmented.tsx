"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";

/** The one toggle for 2–3 views or modes: selected is the raised card with ink text. */
export function Segmented<T extends string>({ options, value, onChange, className }: { options: { key: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("grid bg-well p-1 rounded-2xl border border-line", options.length > 2 ? "t-label" : "t-body", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="tablist">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={o.key === value}
          onClick={() => onChange(o.key)}
          className={cn("min-h-9 py-1.5 rounded-xl transition truncate px-1", o.key === value ? "bg-card text-ink shadow-xs font-bold" : "text-muted font-semibold")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
