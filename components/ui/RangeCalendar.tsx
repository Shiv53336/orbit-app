"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { MAX_TRIP_DAYS, addDays, parseISODate, spanDays, toISODate } from "@/lib/dates";
import { calendarMonths, lastDay } from "@/lib/newTrip";
import { cellsBefore, firstWeekday, weekdayNames } from "@/lib/week";
import { cn } from "./cn";
import "./range-calendar.css";

const monthKey = (y: number, m: number) => `${y}-${m}`;
const longDay = (d: Date) => d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

/** A trip's first and last day. `to` is null while only the first one is picked. */
export interface DayRange {
  from: string;
  to: string | null;
}

/**
 * Orbit's own calendar for a whole trip. The first tap picks the first day, the second the last one; days the trip
 * can't reach (past MAX_TRIP_DAYS) are greyed out while choosing. Months are picked above it, or by swiping it.
 * `steady` keeps it six weeks tall, so a sheet does not change height from month to month.
 */
export function RangeCalendar({ from, to, onChange, steady }: DayRange & { onChange: (r: DayRange) => void; steady?: boolean }) {
  const first = parseISODate(from);
  const [view, setView] = useState({ y: first.getFullYear(), m: first.getMonth() });
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const chips = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const today = toISODate(new Date());
  const lastAllowed = lastDay(from, MAX_TRIP_DAYS);
  const shown = toISODate(new Date(view.y, view.m, 1));
  const months = useMemo(() => calendarMonths(today, [from, to ?? from, shown]), [today, from, to, shown]);
  const now = parseISODate(today);
  const monthName = new Date(view.y, view.m, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  // Dates set from outside (a length, the suggested weekend): show the month they start in
  useEffect(() => {
    const d = parseISODate(from);
    setView((v) => (v.y === d.getFullYear() && v.m === d.getMonth() ? v : { y: d.getFullYear(), m: d.getMonth() }));
  }, [from]);

  // The month on show stands in the middle of the row; this month stands first, with the ones to come beside it
  useEffect(() => {
    const row = chips.current;
    const on = row?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!row || !on) return;
    const pad = parseFloat(getComputedStyle(row).paddingLeft) || 0;
    const thisMonth = view.y === now.getFullYear() && view.m === now.getMonth();
    row.scrollLeft = thisMonth ? on.offsetLeft - row.offsetLeft - pad : on.offsetLeft - row.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.y, view.m, months.length]);

  // With large text "Wed" is wider than its column, and the row reads as one word: then one letter each
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const fit = () => {
      const names = [...el.querySelectorAll<HTMLElement>("[data-wd]")];
      setTight(names.some((n) => n.offsetWidth + 4 > n.parentElement!.clientWidth));
    };
    fit();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    watch?.observe(el);
    return () => watch?.disconnect();
  }, []);

  const pick = (iso: string) => onChange(to !== null || iso < from ? { from: iso, to: null } : { from, to: iso });
  const step = (n: number) =>
    setView((v) => {
      const d = new Date(v.y, v.m + n, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  /** The arrow keys go from day to day and from week to week, on into the next month */
  function onKey(e: KeyboardEvent) {
    const at = (e.target as HTMLElement).dataset?.day;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!at || !by) return;
    e.preventDefault();
    const next = addDays(parseISODate(at), by);
    setView({ y: next.getFullYear(), m: next.getMonth() });
    requestAnimationFrame(() => requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${toISODate(next)}"]`)?.focus()));
  }

  // Weeks start on the day they start on where this phone is from
  const weekStart = firstWeekday();
  const lead = cellsBefore(view.y, view.m, weekStart);
  const count = new Date(view.y, view.m + 1, 0).getDate();
  const cells = steady ? 42 : lead + count;
  const range = to !== null && to > from;

  return (
    <div className="rc">
      <div ref={chips} className="rc-chips" role="group" aria-label="Month">
        {months.map(([y, m]) => {
          const d = new Date(y, m, 1);
          return (
            <button key={monthKey(y, m)} type="button" aria-pressed={y === view.y && m === view.m} aria-label={d.toLocaleDateString("en-US", { month: "long", year: "numeric" })} onClick={() => setView({ y, m })}>
              {d.toLocaleDateString("en-US", { month: "short" })}
              {/* Two years are in the row: each January says which one it starts */}
              {m === 0 && ` ${y}`}
            </button>
          );
        })}
      </div>
      <div
        className="rc-card"
        onTouchStart={(e) => (swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.changedTouches[0].clientX - s.x;
          const dy = e.changedTouches[0].clientY - s.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
        }}
      >
        <h3 aria-live="polite">{monthName}</h3>
        <div ref={grid} className="rc-grid" role="group" aria-label={monthName} onKeyDown={onKey}>
          {weekdayNames(weekStart).map((w) => (
            <span key={w} aria-hidden className={cn(tight && "rc-tight")}>
              <b data-wd>{w}</b>
              {tight && [...w][0]}
            </span>
          ))}
          {Array.from({ length: cells }, (_, i) => {
            const n = i - lead + 1;
            if (n < 1 || n > count) return <span key={`x${i}`} className="rc-none" />;
            const iso = toISODate(new Date(view.y, view.m, n));
            const isFrom = iso === from;
            const isTo = to !== null && iso === to;
            return (
              <button
                key={iso}
                type="button"
                data-day={iso}
                disabled={to === null && iso > lastAllowed}
                onClick={() => pick(iso)}
                aria-label={`${longDay(new Date(view.y, view.m, n))}${isFrom ? ", first day" : ""}${isTo ? ", last day" : ""}`}
                aria-pressed={isFrom || isTo}
                aria-current={iso === today ? "date" : undefined}
                className={cn(
                  isFrom || isTo ? "rc-end" : range && iso > from && iso < to! ? "rc-in" : iso < today ? "rc-past" : iso === today && "rc-today",
                  isFrom && range && "rc-from",
                  isTo && range && "rc-to",
                )}
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const LENGTHS: [number, string][] = [
  [1, "1 day"],
  [2, "2 days"],
  [3, "3 days"],
  [5, "5 days"],
  [7, "1 week"],
  [10, "10 days"],
  [14, "2 weeks"],
  [21, "3 weeks"],
  [30, "30 days"],
];

/** Quick lengths under the calendar: the first day stays, the last day follows. */
export function LengthChips({ from, to, onChange }: DayRange & { onChange: (r: DayRange) => void }) {
  const days = to ? spanDays(from, to) : 0;
  return (
    <div className="rc">
      <div className="rc-chips" role="group" aria-label="How long">
        {LENGTHS.map(([n, label]) => (
          <button key={n} type="button" aria-pressed={days === n} onClick={() => onChange({ from, to: lastDay(from, n) })}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
