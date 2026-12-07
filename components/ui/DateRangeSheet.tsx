"use client";

import { useRef, useState } from "react";
import { MAX_TRIP_DAYS, addDays, fmtDateRange, parseISODate, spanDays, toISODate } from "@/lib/dates";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { cn } from "./cn";
import { primaryBtn } from "./form";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The 42 cells (6 weeks) of a month, so the sheet keeps one height from month to month. */
function monthCells(year: number, month: number): (string | null)[] {
  const lead = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: 42 }, (_, i) => {
    const d = i - lead + 1;
    return d >= 1 && d <= count ? toISODate(new Date(year, month, d)) : null;
  });
}

/**
 * Orbit's own date picker: one calendar for the whole trip. The first tap picks the first day, the
 * second the last day; days the trip can't reach (over 30 days) are greyed out while choosing.
 */
export function DateRangeSheet({
  start,
  end,
  title = "Select dates",
  onConfirm,
  onClose,
}: {
  start: string;
  end: string;
  title?: string;
  /** Return false to keep the sheet open (the change was refused). */
  onConfirm: (start: string, end: string) => void | boolean | Promise<void | boolean>;
  onClose: () => void;
}) {
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState<string | null>(end);
  const first = parseISODate(start);
  const [view, setView] = useState({ y: first.getFullYear(), m: first.getMonth() });
  const [busy, setBusy] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const today = toISODate(new Date());
  const lastAllowed = toISODate(addDays(parseISODate(from), MAX_TRIP_DAYS - 1));

  function pick(iso: string) {
    if (to !== null || iso < from) {
      setFrom(iso);
      setTo(null);
    } else {
      setTo(iso);
    }
  }

  function step(n: number) {
    setView((v) => {
      const d = new Date(v.y, v.m + n, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  async function confirm() {
    if (!to) return;
    setBusy(true);
    try {
      const ok = await onConfirm(from, to);
      if (ok !== false) onClose();
    } finally {
      setBusy(false);
    }
  }

  const days = to ? spanDays(from, to) : 0;
  const monthName = new Date(view.y, view.m, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <>
          <span className="block">{title}</span>
          <span className="block t-label font-semibold text-muted mt-0.5" aria-live="polite">
            {to ? `${fmtDateRange(from, to)} · ${days} ${days === 1 ? "day" : "days"}` : `${fmtDateRange(from, from)} · now tap the last day`}
          </span>
        </>
      }
      footer={
        <button type="button" onClick={confirm} disabled={!to || busy} className={primaryBtn}>
          {busy ? "Saving…" : to ? "Confirm dates" : "Tap the last day"}
        </button>
      }
    >
      <div
        className="bg-warmbg rounded-2xl border border-line p-3"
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
        <div className="flex items-center justify-between mb-2">
          <button type="button" onClick={() => step(-1)} aria-label="Previous month" className="w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center">
            <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
          </button>
          <span className="t-body font-extrabold text-ink" aria-live="polite">
            {monthName}
          </span>
          <button type="button" onClick={() => step(1)} aria-label="Next month" className="w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center">
            <Icon name="chevronRight" className="w-5 h-5" strokeWidth={2.4} />
          </button>
        </div>

        <div className="grid grid-cols-7 text-center t-caption font-bold text-muted mb-1" aria-hidden>
          {WEEKDAYS.map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-1" role="group" aria-label={monthName}>
          {monthCells(view.y, view.m).map((iso, i) => {
            if (!iso) return <span key={i} className="h-10" />;
            const isStart = iso === from;
            const isEnd = to !== null && iso === to;
            const inside = to !== null && iso > from && iso < to;
            const tooFar = to === null && iso > lastAllowed;
            const col = i % 7;
            // The band runs between the two days; no stub past the row's edge when a range starts on a Saturday or ends on a Sunday
            const band = to !== null && from !== to && (inside || (isStart && col < 6) || (isEnd && col > 0));
            const d = parseISODate(iso);
            const label = `${WEEKDAY_NAMES[d.getDay()]}, ${d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
            return (
              <span key={iso} className="relative h-10 flex items-center justify-center">
                {band && (
                  <span
                    className={cn("absolute inset-y-0.5 bg-gold-200 dark:bg-orbit-100", isStart ? "left-1/2 right-0" : isEnd ? "left-0 right-1/2" : "inset-x-0")}
                    aria-hidden
                  />
                )}
                <button
                  type="button"
                  disabled={tooFar}
                  onClick={() => pick(iso)}
                  aria-label={`${label}${isStart ? ", first day" : ""}${isEnd ? ", last day" : ""}`}
                  aria-pressed={isStart || isEnd}
                  aria-current={iso === today ? "date" : undefined}
                  className={cn(
                    "relative w-10 h-10 rounded-full t-label flex items-center justify-center transition",
                    isStart || isEnd
                      ? "bg-orbit-600 text-white font-extrabold shadow-sm"
                      : inside
                        ? "text-ink font-bold"
                        : tooFar
                          ? "text-muted/35"
                          : "text-ink font-semibold hover:bg-well",
                    iso === today && !(isStart || isEnd) && "ring-[1.5px] ring-inset ring-orbit-400",
                  )}
                >
                  {d.getDate()}
                </button>
              </span>
            );
          })}
        </div>
      </div>
      <p className="t-caption font-medium text-muted text-center">
        {to ? "Tap any day to pick new dates." : `Trips can be up to ${MAX_TRIP_DAYS} days.`}
      </p>
    </Sheet>
  );
}
