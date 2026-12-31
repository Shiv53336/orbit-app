"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { andList } from "@/lib/crew";
import { NO_DATES } from "@/lib/dates";
import { joinedText, nextRowIndex, paidText, shortRange, type DepartureRow } from "@/lib/desk";
import { formatMoney } from "@/lib/money";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";

/**
 * The columns at three widths of the table itself (not of the window: the table narrows when a trip opens
 * beside it). Narrow: trip, people and money, attention. Medium: every column the brief names. Wide: the leader too.
 */
const COLS =
  "grid items-center gap-x-4 px-4 grid-cols-[minmax(0,1fr)_minmax(0,9.5rem)_minmax(0,9rem)] @3xl/dep:grid-cols-[minmax(0,1.5fr)_6.5rem_minmax(0,7.5rem)_minmax(0,1fr)_minmax(0,1fr)] @5xl/dep:grid-cols-[minmax(0,1.6fr)_7.5rem_8.5rem_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,8rem)]";
/** Shown only once the table is medium (its own column), or only while it is narrow (a second line in another cell) */
const MEDIUM_UP = "hidden @3xl/dep:block";
const NARROW_ONLY = "@3xl/dep:hidden";
const WIDE_UP = "hidden @5xl/dep:block";

const STATUS_TONE: Record<DepartureRow["phase"], string> = { live: "text-success", upcoming: "text-gold-800", done: "text-muted" };

function Attention({ row }: { row: DepartureRow }) {
  const first = row.attention[0];
  if (!first) return <span className="t-label text-muted">Nothing</span>;
  const more = row.attention.length - 1;
  return (
    <span className="flex flex-wrap items-center gap-1.5 min-w-0">
      <span className={cn("max-w-full px-2 py-0.5 rounded-lg t-label font-semibold [overflow-wrap:anywhere]", first.urgent ? "bg-danger-tint text-danger" : "bg-gold-50 text-gold-800")}>{first.text}</span>
      {more > 0 && (
        <span className="t-label font-semibold text-muted whitespace-nowrap" title={row.attention.slice(1).map((a) => a.text).join(", ")}>
          and {more} more
        </span>
      )}
      {/* The whole list, for screen readers and for anyone who can't hover */}
      {more > 0 && <span className="sr-only">: {row.attention.slice(1).map((a) => a.text).join(", ")}</span>}
    </span>
  );
}

/**
 * The agency's trips as a table: trip, dates, travellers, paid so far and what needs attention.
 * Up and Down (and Home, End, Page Up, Page Down) move along the rows, Enter or a click opens the trip
 * beside the table. One row at a time is in the Tab order, so Tab goes on to the open trip.
 */
export function DeparturesTable({ rows, openId, onOpen, onCopy, label }: { rows: DepartureRow[]; openId: string | null; onOpen: (id: string) => void; /** Finished trips: start a new trip from this one */ onCopy?: (id: string) => void; label: string }) {
  const body = useRef<HTMLDivElement>(null);
  // The row the keyboard is on: the open trip to start with, then wherever the arrows went
  const [at, setAt] = useState<string | null>(null);
  const current = rows.some((r) => r.id === at) ? at : rows.some((r) => r.id === openId) ? openId : (rows[0]?.id ?? null);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Only from a row's own button: the arrow keys keep their meaning inside "Copy this trip" and the like
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-row-open]");
    if (!from) return;
    const i = rows.findIndex((r) => r.id === from.dataset.rowOpen);
    const next = nextRowIndex(e.key, i, rows.length);
    if (next === null) return;
    e.preventDefault();
    const target = body.current?.querySelector<HTMLElement>(`[data-row-open="${rows[next].id}"]`);
    target?.focus();
    target?.closest("[data-row]")?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div role="table" aria-label={label} aria-rowcount={rows.length + 1} className="bg-card rounded-card shadow-lift dark:border dark:border-line overflow-hidden">
      <div role="rowgroup">
        <div role="row" className={cn(COLS, "min-h-11 border-b border-line bg-warmbg/60 t-label font-semibold text-muted")}>
          <span role="columnheader">Trip</span>
          <span role="columnheader" className={MEDIUM_UP}>
            Dates
          </span>
          <span role="columnheader">
            Travellers<span className={NARROW_ONLY}>, paid</span>
          </span>
          <span role="columnheader" className={MEDIUM_UP}>
            Paid so far
          </span>
          <span role="columnheader">Needs attention</span>
          <span role="columnheader" className={WIDE_UP}>
            Leader
          </span>
        </div>
      </div>
      <div role="rowgroup" ref={body} onKeyDown={onKeyDown} className="divide-y divide-line">
        {rows.map((row) => {
          const open = row.id === openId;
          const dates = shortRange(row.startISO, row.endISO);
          // Without dates the line above the name says so already
          const dated = row.startISO < NO_DATES;
          const paid = paidText(row.pay, formatMoney);
          const late = row.pay && row.pay.overdue > 0;
          return (
            <div key={row.id} role="row" data-row aria-current={open ? "true" : undefined} className={cn(COLS, "desk-row relative min-h-[4.25rem] py-2.5 transition-colors", open ? "bg-orbit-50" : "hover:bg-well/60")}>
              <span role="cell" className="min-w-0">
                <span className={cn("flex items-center gap-1.5 t-caption font-bold", STATUS_TONE[row.phase])}>
                  {row.phase === "live" && <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current chip-pulse" />}
                  {row.status}
                </span>
                {/* The button's hit area is the whole row (its ::after); the row shows the focus ring (desk.css) */}
                <button
                  type="button"
                  data-row-open={row.id}
                  tabIndex={row.id === current ? 0 : -1}
                  onFocus={() => setAt(row.id)}
                  onClick={() => onOpen(row.id)}
                  aria-label={`${open ? "Open now: " : "Open "}${row.name}, ${row.status}${dated ? `, ${dates}` : ""}`}
                  className="desk-row-open block max-w-full text-left t-body font-bold text-ink break-words after:absolute after:inset-0 after:content-['']"
                >
                  {row.name}
                </button>
                {dated && <span className={cn("block t-label text-muted", NARROW_ONLY)}>{dates}</span>}
                {onCopy && (
                  <button
                    type="button"
                    onClick={() => onCopy(row.id)}
                    aria-label={`Copy this trip: ${row.name}`}
                    className="relative z-[1] mt-1.5 min-h-12 -mb-1.5 inline-flex items-center gap-1.5 t-label font-bold text-orbit-600 hover:text-ink transition-colors"
                  >
                    <Icon name="copy" className="w-4 h-4" strokeWidth={2.2} />
                    Copy this trip
                  </button>
                )}
              </span>
              <span role="cell" className={cn(MEDIUM_UP, "t-body text-ink tabular-nums")}>
                {dates}
              </span>
              <span role="cell" className="min-w-0 t-body text-ink tabular-nums">
                {joinedText(row)}
                <span className={cn("block t-label [overflow-wrap:anywhere]", NARROW_ONLY, late ? "text-danger font-semibold" : "text-muted")}>{paid}</span>
              </span>
              <span role="cell" className={cn(MEDIUM_UP, "min-w-0 t-body tabular-nums [overflow-wrap:anywhere]", row.pay ? "text-ink" : "text-muted")}>
                {paid}
              </span>
              <span role="cell" className="min-w-0">
                <Attention row={row} />
              </span>
              <span role="cell" className={cn(WIDE_UP, "min-w-0 t-body [overflow-wrap:anywhere]", row.leader ? "text-ink" : "text-muted")}>
                {row.leaders.length > 2 ? (
                  <>
                    <span aria-hidden title={andList(row.leaders)}>
                      {row.leader}
                    </span>
                    <span className="sr-only">{andList(row.leaders)}</span>
                  </>
                ) : row.phase === "done" && !row.leader ? (
                  ""
                ) : (
                  (row.leader ?? "No leader yet")
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
