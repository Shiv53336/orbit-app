"use client";

import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { cn } from "./cn";

/** − value + with 44 px buttons. `decLabel`/`incLabel` say what a tap does ("One day less in Pune"). */
export function Stepper({ value, onChange, min = 0, max = Infinity, step = 1, decLabel, incLabel, children, className }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; decLabel: string; incLabel: string; children?: ReactNode; className?: string }) {
  const btn = "w-11 h-11 rounded-full border border-control bg-card text-ink flex items-center justify-center shrink-0 transition active:scale-95 hover:bg-well disabled:opacity-45 disabled:pointer-events-none";
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <button type="button" className={btn} onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min} aria-label={decLabel}>
        <Icon name="minus" className="w-4 h-4" strokeWidth={2.4} />
      </button>
      <span className="min-w-12 text-center t-label font-semibold text-ink tabular-nums" aria-live="polite">
        {children ?? value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max} aria-label={incLabel}>
        <Icon name="plus" className="w-4 h-4" strokeWidth={2.4} />
      </button>
    </span>
  );
}
