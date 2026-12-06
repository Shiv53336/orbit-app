"use client";

import { useState, type ReactNode, type Ref } from "react";
import { MAX_TRIP_DAYS, fmtDateRange, fmtMonthDay, fmtTime, fmtTripRange, parseISODate, spanDays, tripEndISO, tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { resizeDays, shrinkBlocker } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import { CHIP_CLASS, chipParts, chipToneFor, dayColor } from "@/lib/theme";
import type { Stop, StopChip, Trip } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { DateRangeSheet } from "../ui/DateRangeSheet";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { copyInvite, shareInvite } from "./actions";
import { useTripData } from "./TripContext";
import { VideoSheet } from "./VideoSheet";

export function BackPill() {
  return (
    <button
      type="button"
      onClick={() => navigate({ name: "hub" })}
      aria-label="Back to Home"
      className="w-11 h-11 rounded-full bg-card border border-line text-ink hover:border-orbit-500 transition shrink-0 flex items-center justify-center"
    >
      <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.2} />
    </button>
  );
}

/** "Jan 23 – 31" in one month, "Jan 30 – Feb 2" across two. */
function shortRange(trip: Pick<Trip, "startDate" | "days">): string {
  const a = parseISODate(trip.startDate);
  const b = parseISODate(tripEndISO(trip));
  if (trip.days.length <= 1) return fmtMonthDay(a);
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? `${fmtMonthDay(a)} – ${b.getDate()}` : `${fmtMonthDay(a)} – ${fmtMonthDay(b)}`;
}

/** Under the trip name: the dates and where the trip stands. The admin taps it to change the dates. */
function DateChip({ onEdit }: { onEdit?: () => void }) {
  const { trip } = useTripData();
  const online = useOnline();
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const range = shortRange(trip);
  // Short enough to sit beside the tab's action on a phone; the full wording goes to screen readers
  const text = phase.phase === "live" ? `Live · Day ${phase.day} of ${trip.days.length}` : phase.phase === "upcoming" ? `${range} · ${phase.inDays === 1 ? "tomorrow" : `${phase.inDays}d`}` : `${range} · Done`;
  const spoken =
    phase.phase === "live"
      ? `Live, day ${phase.day} of ${trip.days.length}, ${range}`
      : phase.phase === "upcoming"
        ? `${range}, starts ${phase.inDays === 1 ? "tomorrow" : `in ${phase.inDays} days`}`
        : `${range}, completed`;
  const inner = (
    <>
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", phase.phase === "live" ? "bg-emerald-600" : phase.phase === "upcoming" ? "bg-gold-400" : "bg-muted")} aria-hidden />
      <span className="truncate" aria-hidden>
        {text}
      </span>
      <span className="sr-only">{spoken}</span>
      {!online && (
        <span className="shrink-0 inline-flex items-center gap-1 text-gold-800 dark:text-amber-300">
          · <Icon name="wifiOff" className="w-3.5 h-3.5" strokeWidth={2} /> Offline
        </span>
      )}
      {onEdit && <Icon name="chevronDown" className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={2.4} />}
    </>
  );
  const cls = "max-w-full inline-flex items-center gap-1.5 t-caption font-semibold text-muted min-w-0";
  return onEdit ? (
    <button type="button" onClick={onEdit} aria-label={`${spoken}. Change dates`} className={cn(cls, "min-h-7 -my-1 hover:text-orbit-600 transition")}>
      {inner}
    </button>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

function MenuRow({ icon, label, sub, tag, tone = "navy", badge, onClick }: { icon: IconName; label: string; sub: string; tag?: string; tone?: "navy" | "gold"; badge?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full min-h-16 px-3.5 py-3 flex items-center gap-3 text-left hover:bg-well transition">
      <MenuIcon icon={icon} tone={tone} />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="t-body font-bold text-ink">{label}</span>
          {tag && <span className="px-1.5 py-0.5 rounded-md bg-gold-50 text-gold-800 text-[10px] leading-none font-extrabold tracking-wider uppercase">{tag}</span>}
        </span>
        <span className="block t-caption font-medium text-muted truncate">{sub}</span>
      </span>
      {!!badge && <span className="min-w-6 h-6 px-1.5 rounded-full bg-terracotta-600 text-white t-caption flex items-center justify-center shrink-0">{badge}</span>}
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

function MenuIcon({ icon, tone }: { icon: IconName; tone: "navy" | "gold" }) {
  return (
    <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", tone === "gold" ? "bg-gold-50 text-gold-800" : "bg-card border border-line text-orbit-600")}>
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
    </span>
  );
}

/**
 * The same slim header on every tab: back, the trip's name with its dates, the tab's one action,
 * and ⋯ for everything else about the trip (dates, import, video, invite, settings).
 */
export function TripHeader({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
  const { trip, isOwner, openSettings, pendingRequests, photos, expenses, docs } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [menu, setMenu] = useState(false);
  const [dates, setDates] = useState(false);
  const [video, setVideo] = useState(false);
  const members = trip.members.length;

  function run(fn: () => void) {
    setMenu(false);
    fn();
  }

  async function saveDates(start: string, end: string): Promise<boolean> {
    const n = Math.min(MAX_TRIP_DAYS, spanDays(start, end));
    const blocker = shrinkBlocker(trip, n, { photos, expenses, docs });
    if (blocker) {
      toast(blocker);
      return false;
    }
    await repo().updateTrip(trip.id, { startDate: start, days: resizeDays(trip.days, n) });
    toast(`Dates updated: ${fmtDateRange(start, end)} · ${n} ${n === 1 ? "day" : "days"}`);
    return true;
  }

  return (
    <header className="relative z-20 px-4 pt-2 pb-2.5 safe-top bg-warmbg shrink-0 space-y-2.5">
      <div className="flex items-center gap-2">
        <BackPill />
        <div className="flex-1 min-w-0 flex flex-col items-start">
          <h1 className="max-w-full t-title font-extrabold text-ink truncate leading-tight">
            {trip.name}
            <span className="sr-only">, {title}</span>
          </h1>
          <DateChip onEdit={isOwner ? () => setDates(true) : undefined} />
        </div>
        {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        <IconButton onClick={() => setMenu(true)} label={pendingRequests > 0 ? `Trip menu — ${pendingRequests} join request${pendingRequests === 1 ? "" : "s"}` : "Trip menu"} badge={pendingRequests > 0}>
          <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
        </IconButton>
      </div>
      {children}

      <Sheet
        open={menu}
        onClose={() => setMenu(false)}
        title={
          <>
            <span className="block truncate">{trip.name}</span>
            <span className="block t-label font-semibold text-muted mt-0.5">
              {fmtTripRange(trip)} · {members} {members === 1 ? "member" : "members"}
            </span>
          </>
        }
      >
        <div className="space-y-3 pb-1">
          <div className="bg-warmbg rounded-2xl border border-line divide-y divide-line overflow-hidden">
            {isOwner && <MenuRow icon="calendar" label="Edit dates" sub={fmtTripRange(trip)} onClick={() => run(() => setDates(true))} />}
            <MenuRow
              icon="file"
              label="Import a plan"
              sub="PDF, screenshot or WhatsApp text"
              onClick={() =>
                run(() => {
                  setUI({ importOpen: true });
                  navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
                })
              }
            />
            <MenuRow icon="video" label="Make a trip video" tag="Reel" tone="gold" sub="Your route and photos as a short video" onClick={() => run(() => setVideo(true))} />
            <div className="flex items-center">
              <button type="button" onClick={() => run(() => void shareInvite(trip))} className="flex-1 min-w-0 min-h-16 pl-3.5 py-3 flex items-center gap-3 text-left hover:bg-well transition">
                <MenuIcon icon="share" tone="navy" />
                <span className="min-w-0">
                  <span className="block t-body font-bold text-ink">Share invite</span>
                  <span className="block t-caption font-medium text-muted truncate">Invite your group</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => void copyInvite(trip)}
                aria-label={`Copy invite code ${trip.code}`}
                className="mr-3 ml-2 min-h-10 px-3 rounded-full bg-gold-50 hover:bg-gold-400 text-gold-800 hover:text-ongold t-caption font-extrabold tracking-wide inline-flex items-center gap-1.5 shrink-0 transition"
              >
                {trip.code}
                <Icon name="copy" className="w-3.5 h-3.5" strokeWidth={2.3} />
              </button>
            </div>
          </div>
          <div className="bg-warmbg rounded-2xl border border-line overflow-hidden">
            <MenuRow icon="settings" label="Trip settings" sub={pendingRequests > 0 ? `${pendingRequests} join request${pendingRequests === 1 ? "" : "s"} waiting` : "Members, invite code, photos and files"} badge={pendingRequests} onClick={() => run(openSettings)} />
          </div>
        </div>
      </Sheet>

      {dates && <DateRangeSheet start={trip.startDate} end={tripEndISO(trip)} title="Trip dates" onConfirm={saveDates} onClose={() => setDates(false)} />}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}
    </header>
  );
}

// The one two/three-way toggle, also used inside sheets (see components/ui/Segmented).
export { Segmented } from "../ui/Segmented";

export function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 min-h-9 px-3.5 py-1.5 rounded-full t-label border transition whitespace-nowrap inline-flex items-center gap-1.5",
        active ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-ink border-line hover:border-orbit-400",
      )}
    >
      {children}
    </button>
  );
}

/** The tab's one action beside the trip name: navy "+ Add", or a plain pill (Map on the Plan tab). */
export function HeaderButton({ onClick, children, label, plain = false }: { onClick: () => void; children: ReactNode; label?: string; plain?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "min-h-11 px-3.5 rounded-full active:scale-95 t-label font-bold transition flex items-center gap-1.5",
        plain ? "bg-card border border-line text-ink hover:border-orbit-400" : "bg-orbit-600 hover:bg-orbit-700 text-white shadow-sm shadow-orbit-600/20",
      )}
    >
      {children}
    </button>
  );
}

/** "+ Add" for a tab's header; the full name of what it adds goes to screen readers. */
export function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <HeaderButton onClick={onClick} label={label}>
      <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
      <span>Add</span>
    </HeaderButton>
  );
}

export function IconButton({ onClick, label, children, badge }: { onClick: () => void; label: string; children: ReactNode; badge?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="relative w-11 h-11 rounded-full bg-card border border-line text-ink hover:border-orbit-500 flex items-center justify-center transition shrink-0"
    >
      {children}
      {badge && <span className="absolute top-0 right-0 w-3 h-3 rounded-full bg-terracotta-600 ring-2 ring-warmbg" aria-hidden />}
    </button>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 gap-2">
      <h2 className="t-eyebrow text-muted">{children}</h2>
      {right}
    </div>
  );
}

export function EmptyCard({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="bg-card rounded-2xl p-7 border border-line text-center space-y-1.5">
      <p className="t-title text-ink">{title}</p>
      {hint && <p className="t-label font-medium text-muted leading-relaxed">{hint}</p>}
      {children}
    </div>
  );
}

export function DayBadge({ day, children }: { day: number; children?: ReactNode }) {
  return (
    <span className="shrink-0 px-2.5 py-0.5 rounded-lg t-caption text-white" style={{ background: dayColor(day) }}>
      {children ?? `Day ${day}`}
    </span>
  );
}

/** A stop's rule chips: the group's own tags, plus the closing time when one is set. */
export function stopChips(stop: Stop): StopChip[] {
  const chips = [...(stop.chips ?? [])];
  if (stop.closesAt && !chips.some((c) => /close|exit|⏰/i.test(c.text))) chips.push({ text: `⏰ Closes ${fmtTime(stop.closesAt)}`, tone: "amber" });
  return chips;
}

export function Chips({ chips, className }: { chips: StopChip[]; className?: string }) {
  if (!chips.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {chips.map((c, i) => {
        const { icon, label } = chipParts(c.text);
        return (
          <span key={i} className={cn("min-h-6 px-2 py-0.5 rounded-lg t-caption font-semibold inline-flex items-center gap-1", CHIP_CLASS[c.tone] ?? CHIP_CLASS[chipToneFor(c.text)])}>
            {icon && <Icon name={icon} className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />}
            {label}
          </span>
        );
      })}
    </div>
  );
}

/** "Day 3 · Tirumala Darshan" for a stop id, or null. */
export function useStopIndex() {
  const { trip } = useTripData();
  const map = new Map<string, { stop: Stop; day: number }>();
  trip.days.forEach((d, i) => d.stops.forEach((s) => map.set(s.id, { stop: s, day: i + 1 })));
  return map;
}

/** Scroll area under a tab header; leaves room for the bottom nav. */
export function TabBody({ children, className, bodyRef }: { children: ReactNode; className?: string; bodyRef?: Ref<HTMLElement> }) {
  return (
    <main ref={bodyRef} className={cn("flex-1 overflow-y-auto overscroll-contain no-scrollbar pb-[calc(6rem+env(safe-area-inset-bottom))]", className)}>
      {children}
    </main>
  );
}
