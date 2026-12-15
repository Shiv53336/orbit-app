"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

export interface SlidingTab<T extends string> {
  key: T;
  label: string;
  icon?: IconName;
  /** A small count on the tab (photos that need a day…) */
  badge?: number;
}

/**
 * Tabs with a navy pill that slides (and stretches a little, on a spring) to the chosen one.
 * A real tablist: arrow keys move between tabs. The pill is measured from the buttons, so
 * tabs of any width work; with reduced motion it simply jumps.
 */
export function SlidingTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  className,
  tone = "navy",
  idPrefix,
}: {
  tabs: SlidingTab<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  /** navy: white text on a navy pill (trip page). card: a raised white pill (inside a card).
   *  chips: each tab its own small white chip, the open one solid navy (the trip page under the photo). */
  tone?: "navy" | "card" | "chips";
  /** When set, each tab gets id `${idPrefix}-tab-${key}` and points at `${idPrefix}-panel-${key}` */
  idPrefix?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  const at = tabs.findIndex((t) => t.key === value);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const b = el.querySelectorAll<HTMLButtonElement>("[role=tab]")[at];
      if (b) setPill({ x: b.offsetLeft, w: b.offsetWidth });
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [at, tabs.length]);

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (at + by + tabs.length) % tabs.length;
    onChange(tabs[next].key);
    box.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }

  const navy = tone !== "card";
  const chips = tone === "chips";
  const cols = { gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` };
  return (
    <div
      ref={box}
      role="tablist"
      aria-label={label}
      onKeyDown={onKey}
      className={cn("relative grid", chips ? "gap-2" : "gap-1 p-1.5 rounded-[20px]", tone === "navy" && "bg-well", tone === "card" && "bg-well border border-line", className)}
      style={cols}
    >
      {chips && (
        // The white chips sit under the sliding navy pill, so the pill visibly travels over them
        <span aria-hidden className="absolute inset-0 grid gap-2 pointer-events-none" style={cols}>
          {tabs.map((t) => (
            <span key={t.key} className="rounded-2xl bg-card border border-line/70 shadow-[0_1px_3px_rgba(20,33,61,0.06)]" />
          ))}
        </span>
      )}
      {pill && (
        <span
          aria-hidden
          className={cn(
            "slide-pill absolute left-0",
            chips ? "top-0 bottom-0 rounded-2xl bg-orbit-700 dark:bg-orbit-600 shadow-[0_6px_14px_-6px_rgba(20,33,61,0.55)]" : "top-1.5 bottom-1.5 rounded-[15px]",
            !chips && (navy ? "bg-orbit-700 dark:bg-orbit-600 shadow-[0_8px_18px_-6px_rgba(20,33,61,0.55)]" : "bg-card shadow-xs"),
          )}
          style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
        />
      )}
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={idPrefix ? `${idPrefix}-tab-${t.key}` : undefined}
            aria-controls={idPrefix ? `${idPrefix}-panel-${t.key}` : undefined}
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.key)}
            className={cn(
              "relative z-[1] flex flex-col items-center justify-center transition-colors duration-200",
              chips ? "rounded-2xl gap-1 t-caption font-semibold min-h-[58px]" : "rounded-[15px] gap-0.5 t-label font-semibold",
              !chips && (t.icon ? "min-h-14" : "min-h-11"),
              on ? (navy ? "text-white" : "text-ink") : chips ? "text-ink/80 hover:text-ink" : "text-muted hover:text-ink",
            )}
          >
            {t.icon && <Icon name={t.icon} className={chips ? "w-[18px] h-[18px]" : "w-5 h-5"} strokeWidth={on ? 2.2 : 1.9} />}
            <span className="truncate max-w-full px-1">{t.label}</span>
            {!!t.badge && (
              <span className="absolute top-1 right-2 min-w-5 h-5 px-1 rounded-full bg-gold-400 text-ongold t-label font-semibold flex items-center justify-center" aria-label={`${t.badge} need you`}>
                {t.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** A count that rolls to its new value (prices, totals). Tabular figures so nothing jumps. */
export function RollingNumber({ value, format, className }: { value: number; format: (n: number) => string; className?: string }): ReactNode {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useLayoutEffect(() => {
    const start = from.current;
    if (start === value) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 520);
      const e = 1 - Math.pow(1 - k, 3);
      const v = start + (value - start) * e;
      setShown(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className={cn("tabular-nums", className)}>{format(shown)}</span>;
}
