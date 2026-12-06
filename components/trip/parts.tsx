"use client";

import { useState, type ReactNode, type Ref } from "react";
import { useNow, useOnline } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import { CHIP_CLASS, chipParts, chipToneFor, dayColor } from "@/lib/theme";
import { fmtTime, phaseLabel, tripPhase } from "@/lib/dates";
import type { Stop, StopChip } from "@/lib/types";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { shareInvite } from "./actions";
import { useTripData } from "./TripContext";

/** The trip's status line under its name: "Live · Day 3 of 9", "Starts in 4 days", "Completed" — plus Offline when there's no signal. */
export function TripStatus() {
  const { trip } = useTripData();
  const online = useOnline();
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const text =
    phase.phase === "live" ? `Live · Day ${phase.day} of ${trip.days.length}` : phase.phase === "upcoming" ? phaseLabel(phase).label : "Completed";
  return (
    <span className="flex items-center justify-center gap-1.5 t-caption font-medium text-muted min-w-0">
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", phase.phase === "live" ? "bg-emerald-600" : phase.phase === "upcoming" ? "bg-orbit-600" : "bg-muted")} aria-hidden />
      <span className="truncate">{text}</span>
      {!online && (
        <span className="shrink-0 inline-flex items-center gap-1 text-gold-800 dark:text-amber-300">
          · <Icon name="wifiOff" className="w-3.5 h-3.5" strokeWidth={2} /> Offline
        </span>
      )}
    </span>
  );
}

export function BackPill() {
  return (
    <button
      type="button"
      onClick={() => navigate({ name: "hub" })}
      aria-label="Back to My Orbits"
      className="w-11 h-11 rounded-full bg-card border border-line text-ink hover:border-orbit-500 transition shrink-0 flex items-center justify-center"
    >
      <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.2} />
    </button>
  );
}

export interface MoreItem {
  label: string;
  icon: IconName;
  onSelect: () => void;
  badge?: number;
}

/**
 * The same header on every tab: back, trip name + status, More (settings, share invite and the
 * tab's own extras), then the tab name as the page title with one main action.
 */
export function TripHeader({
  title,
  meta,
  action,
  more = [],
  children,
}: {
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  more?: MoreItem[];
  children?: ReactNode;
}) {
  const { trip, openSettings, pendingRequests } = useTripData();
  const [moreOpen, setMoreOpen] = useState(false);
  const items: MoreItem[] = [
    ...more,
    { label: "Share invite", icon: "share", onSelect: () => shareInvite(trip) },
    { label: "Orbit settings", icon: "settings", onSelect: openSettings, badge: pendingRequests },
  ];
  return (
    <header className="relative z-20 px-4 pt-2.5 pb-3 safe-top bg-warmbg/95 backdrop-blur-md border-b border-line shrink-0 space-y-3">
      <div className="flex items-center gap-3">
        <BackPill />
        <div className="flex-1 min-w-0 text-center">
          <p className="t-title font-extrabold text-ink truncate">{trip.name}</p>
          <TripStatus />
        </div>
        <IconButton onClick={() => setMoreOpen(true)} label={pendingRequests > 0 ? `More — ${pendingRequests} join request${pendingRequests === 1 ? "" : "s"}` : "More"} badge={pendingRequests > 0}>
          <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
        </IconButton>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="t-display text-ink">{title}</h1>
          {meta && <p className="t-caption font-medium text-muted line-clamp-2">{meta}</p>}
        </div>
        {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
      </div>
      {children}
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title={trip.name}>
        <div className="-mx-1 pb-1">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                it.onSelect();
              }}
              className="w-full min-h-12 px-2 rounded-2xl flex items-center gap-3 text-left text-ink t-body font-semibold hover:bg-well transition"
            >
              <span className="w-10 h-10 rounded-xl bg-well text-ink flex items-center justify-center shrink-0">
                <Icon name={it.icon} className="w-5 h-5" strokeWidth={1.9} />
              </span>
              <span className="flex-1">{it.label}</span>
              {!!it.badge && <span className="min-w-6 h-6 px-1.5 rounded-full bg-terracotta-600 text-white t-caption flex items-center justify-center">{it.badge}</span>}
              <Icon name="chevronRight" className="w-4 h-4 text-muted" />
            </button>
          ))}
        </div>
      </Sheet>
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
        active ? "bg-ink text-warmbg border-ink" : "bg-card text-ink border-line hover:border-orbit-400",
      )}
    >
      {children}
    </button>
  );
}

export function HeaderButton({ onClick, children, label }: { onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="min-h-11 px-3.5 rounded-xl bg-orbit-600 hover:bg-orbit-700 active:scale-95 text-white t-label font-bold shadow-sm shadow-orbit-600/20 transition flex items-center gap-1.5"
    >
      {children}
    </button>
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
