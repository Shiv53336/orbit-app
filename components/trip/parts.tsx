"use client";

import type { ReactNode, Ref } from "react";
import { useOnline } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import { CHIP_CLASS, chipToneFor, dayColor } from "@/lib/theme";
import { fmtTime } from "@/lib/dates";
import type { Stop, StopChip } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { useTripData } from "./TripContext";

/** Green = online, amber = offline (everything still works from the device). */
export function NetDot() {
  const online = useOnline();
  return (
    <span
      title={online ? "Online" : "Offline — working from this device"}
      className={cn("w-2 h-2 rounded-full shrink-0 ring-2", online ? "bg-emerald-500 ring-emerald-500/25" : "bg-amber-500 ring-amber-500/25")}
    >
      <span className="sr-only">{online ? "Online" : "Offline"}</span>
    </span>
  );
}

export function BackPill({ compact = false }: { compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => navigate({ name: "hub" })}
      aria-label="Back to My Orbits"
      className={cn(
        "rounded-xl bg-white border border-slate-200/80 text-[11px] font-bold text-slate-700 hover:border-indigo-400 transition shrink-0 flex items-center gap-0.5",
        compact ? "w-8 h-8 justify-center" : "px-2 py-1.5",
      )}
    >
      <Icon name="chevronLeft" className="w-3.5 h-3.5" strokeWidth={2.5} />
      {!compact && <span>Orbits</span>}
    </button>
  );
}

/**
 * Per-tab header (each screen of the design has its own). The trip name opens
 * the orbit settings from any tab.
 */
export function TripHeader({
  subtitle,
  right,
  align = "center",
  children,
}: {
  subtitle: ReactNode;
  right?: ReactNode;
  align?: "center" | "left";
  children?: ReactNode;
}) {
  const { trip, openSettings, pendingRequests } = useTripData();
  const title = (
    <button type="button" onClick={openSettings} className={cn("min-w-0 group", align === "center" ? "text-center" : "text-left")} aria-label={`${trip.name} — orbit settings`}>
      <span className={cn("flex items-center gap-1.5", align === "center" && "justify-center")}>
        <span className={cn("font-extrabold tracking-tight text-slate-900 truncate group-hover:text-indigo-700", align === "center" ? "text-[14px]" : "text-[16px]")}>{trip.name}</span>
        <NetDot />
        {pendingRequests > 0 && <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" title={`${pendingRequests} join request${pendingRequests === 1 ? "" : "s"}`} />}
      </span>
      <span className={cn("block font-semibold text-slate-500 truncate leading-tight mt-0.5", align === "center" ? "text-[10px]" : "text-[11px]")}>{subtitle}</span>
    </button>
  );
  return (
    <header className="relative z-20 px-3.5 pt-2 pb-2.5 safe-top bg-warmbg/95 backdrop-blur-md border-b border-slate-200/70 shrink-0 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        {align === "center" ? (
          <>
            <BackPill />
            <div className="flex-1 min-w-0 flex justify-center">{title}</div>
          </>
        ) : (
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <BackPill compact />
            {title}
          </div>
        )}
        <div className="flex items-center gap-1.5 shrink-0">{right}</div>
      </div>
      {children}
    </header>
  );
}

export function Segmented<T extends string>({ options, value, onChange, className }: { options: { key: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("grid bg-slate-100 p-1 rounded-2xl border border-slate-200/60 text-xs font-bold", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }} role="tablist">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={o.key === value}
          onClick={() => onChange(o.key)}
          className={cn("py-1.5 rounded-xl transition truncate px-1", o.key === value ? "bg-white text-indigo-600 shadow-xs" : "text-slate-500")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold border transition whitespace-nowrap",
        active ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" : "bg-white text-slate-600 border-slate-200/80",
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
      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-extrabold shadow-sm shadow-indigo-600/25 transition flex items-center gap-1"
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
      className="relative w-8 h-8 rounded-xl bg-white border border-slate-200/80 text-slate-600 hover:border-indigo-400 hover:text-indigo-600 flex items-center justify-center transition"
    >
      {children}
      {badge && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-warmbg" aria-hidden />}
    </button>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 gap-2">
      <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{children}</h2>
      {right}
    </div>
  );
}

export function EmptyCard({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="bg-white rounded-2xl p-7 border border-slate-200/80 text-center space-y-1.5">
      <p className="text-sm font-extrabold text-slate-800">{title}</p>
      {hint && <p className="text-xs text-slate-500 leading-relaxed">{hint}</p>}
      {children}
    </div>
  );
}

export function DayBadge({ day, children }: { day: number; children?: ReactNode }) {
  return (
    <span className="shrink-0 px-2 py-0.5 rounded-lg text-[10px] font-extrabold text-white" style={{ background: dayColor(day) }}>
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
      {chips.map((c, i) => (
        <span key={i} className={cn("px-2 py-0.5 rounded-lg text-[10px] font-bold", CHIP_CLASS[c.tone] ?? CHIP_CLASS[chipToneFor(c.text)])}>
          {c.text}
        </span>
      ))}
    </div>
  );
}

/** "Day 3 • Tirumala Darshan" for a stop id, or null. */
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
