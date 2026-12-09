"use client";

import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { cn } from "./cn";

/**
 * Filter chips are buttons (36 px to look at, 44 px to tap); tags and status chips are labels.
 * Status tones: live (gold), success, danger, neutral.
 */
export function FilterChip({ active, onClick, icon, children, className }: { active: boolean; onClick: () => void; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative shrink-0 min-h-9 px-3.5 py-1.5 rounded-full t-label border transition whitespace-nowrap inline-flex items-center gap-1.5 before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']",
        active ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-ink border-line hover:border-orbit-400",
        className,
      )}
    >
      {icon && <Icon name={icon} className="w-4 h-4 shrink-0" strokeWidth={2.2} />}
      {children}
    </button>
  );
}

export type StatusTone = "live" | "success" | "danger" | "neutral" | "brand";

const STATUS: Record<StatusTone, string> = {
  live: "bg-gold-50 text-gold-800 border-gold-200",
  success: "bg-success-tint text-success border-success-line",
  danger: "bg-danger-tint text-danger border-danger-line",
  neutral: "bg-well text-muted border-line",
  brand: "bg-orbit-50 text-orbit-700 border-orbit-200",
};

export function StatusChip({ tone = "neutral", icon, dot, children, className }: { tone?: StatusTone; icon?: IconName; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 min-h-6 px-2 py-0.5 rounded-full border t-label font-semibold whitespace-nowrap", STATUS[tone], className)}>
      {dot && <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", tone === "live" ? "bg-live" : tone === "success" ? "bg-success" : tone === "danger" ? "bg-danger" : "bg-current")} aria-hidden />}
      {icon && <Icon name={icon} className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />}
      {children}
    </span>
  );
}
