"use client";

import { useState } from "react";
import { MAX_TRIP_DAYS, NO_DATES, addDays, fmtSpan, spanDays, toISODate } from "@/lib/dates";
import { lastDay } from "@/lib/newTrip";
import { PaperButton } from "../paper";
import { LengthChips, RangeCalendar, type DayRange } from "./RangeCalendar";
import { Sheet } from "./Sheet";

/**
 * A trip's dates in a sheet of their own (Home, Trip info): the same calendar as New trip's second step.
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
  const [{ from, to }, setRange] = useState<DayRange>(() => {
    if (start < NO_DATES) return { from: start, to: end };
    // A trip without dates: a week from now, as long as it is
    const from = toISODate(addDays(new Date(), 7));
    return { from, to: lastDay(from, spanDays(start, end)) };
  });
  const [busy, setBusy] = useState(false);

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

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <>
          <span className="block t-headline">{title}</span>
          <span className="block t-label font-semibold text-muted mt-0.5" aria-live="polite">
            {to ? `${fmtSpan(from, to)}, ${days} ${days === 1 ? "day" : "days"}` : `From ${fmtSpan(from, from)}. Now tap the last day`}
          </span>
        </>
      }
      footer={
        <PaperButton tone="navy" className="w-full" loading={busy} disabled={!to} onClick={() => void confirm()}>
          {to ? "Save dates" : "Tap the last day"}
        </PaperButton>
      }
    >
      <div className="space-y-3.5" style={{ "--rc-bleed": "20px" } as React.CSSProperties}>
        <RangeCalendar from={from} to={to} onChange={setRange} steady />
        <LengthChips from={from} to={to} onChange={setRange} />
        <p className="t-label text-muted text-center">{to ? "Tap any day to pick new dates." : `Trips can be up to ${MAX_TRIP_DAYS} days.`}</p>
      </div>
    </Sheet>
  );
}
