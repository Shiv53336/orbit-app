"use client";

/**
 * Small pieces the agency screens share: section labels, status chips, the tinted
 * "needs attention" card, the icon tile and the record-only note.
 */
import type { ReactNode } from "react";
import { Icon, type IconName } from "../ui/Icon";
import { cn } from "../ui/cn";

/** Navy, from deep to a touch lighter: the agency's header, the payments summary. */
export const NAVY_FILL = { background: "linear-gradient(150deg, color-mix(in srgb, var(--color-orbit-500) 55%, var(--color-navy)), var(--color-navy) 75%)" } as const;
/** The joined / received bar */
export const NAVY_BAR = { background: "linear-gradient(90deg, var(--color-orbit-600), var(--color-orbit-500))" } as const;
export const GOLD_BAR = { background: "linear-gradient(90deg, var(--color-gold-500), var(--color-gold-400))" } as const;

export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** A short heading above a group of cards, with an optional note on the right. */
export function Slab({ title, note, tone }: { title: string; note?: ReactNode; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-1 pt-2">
      <h2 className={cn("t-label font-extrabold", tone ?? "text-ink")}>{title}</h2>
      {note != null && <span className="t-label text-muted truncate">{note}</span>}
    </div>
  );
}

export type ChipTone = "live" | "up" | "done" | "ok" | "bad" | "warn" | "navy" | "gold";
const CHIP: Record<ChipTone, string> = {
  live: "bg-success-tint text-success",
  ok: "bg-success-tint text-success",
  up: "bg-gold-50 text-gold-800",
  warn: "bg-gold-50 text-gold-800",
  gold: "bg-gold-50 text-gold-800",
  done: "bg-danger-tint text-danger",
  bad: "bg-danger-tint text-danger",
  navy: "bg-orbit-50 text-orbit-700",
};

/** A rounded status chip. `dot` adds the coloured dot; on live trips it breathes. */
export function Chip({ tone, dot, icon, children }: { tone: ChipTone; dot?: boolean; icon?: IconName; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full t-label font-bold whitespace-nowrap", CHIP[tone])}>
      {dot && <span aria-hidden className={cn("w-1.5 h-1.5 rounded-full bg-current shrink-0", tone === "live" && "chip-pulse")} />}
      {icon && <Icon name={icon} className="w-3.5 h-3.5 shrink-0" strokeWidth={2.4} />}
      {children}
    </span>
  );
}

/** The navy-on-pale icon square at the start of a row */
export function IconTile({ icon, tone = "navy", big, className }: { icon: IconName; tone?: "navy" | "gold" | "white"; big?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("rounded-xl flex items-center justify-center shrink-0", big ? "w-11 h-11" : "w-10 h-10", tone === "gold" ? "bg-gold-100 text-gold-800" : tone === "white" ? "bg-card text-orbit-700" : "bg-orbit-50 text-orbit-600 dark:text-orbit-700", className)}>
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
    </span>
  );
}

/** A row in a card: icon tile, title, one line under it, chevron. */
export function LinkRow({ icon, title, text, tag, onClick }: { icon: IconName; title: string; text: string; tag?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press w-full min-h-[62px] pl-3.5 pr-3 py-2.5 flex items-center gap-3 text-left">
      <IconTile icon={icon} />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-1.5 t-body font-semibold text-ink">
          {title}
          {tag}
        </span>
        <span className="block t-label text-muted truncate">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/** A tinted card for something that needs doing: red when money is owed, gold otherwise. */
export function AttentionCard({ tone, icon, title, text, onClick }: { tone: "red" | "gold"; icon: IconName; title: string; text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("press w-full min-h-[60px] pl-3.5 pr-3 py-3 rounded-2xl border flex items-center gap-3 text-left", tone === "red" ? "bg-danger-tint border-danger-line text-danger" : "bg-gold-50 border-gold-200 text-gold-800")}
    >
      <Icon name={icon} className="w-5 h-5 shrink-0" strokeWidth={2.1} />
      <span className="flex-1 min-w-0">
        <span className="block t-body font-bold text-ink">{title}</span>
        <span className="block t-label text-muted truncate">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/** Payments are a record only. Said wherever money shows. */
export function RecordNote({ children }: { children?: ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 px-3.5 py-3 rounded-2xl bg-gold-50 border border-gold-200 t-label font-bold text-gold-800">
      <Icon name="info" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.2} />
      <span>{children ?? "A record only. Orbit never collects or holds money."}</span>
    </p>
  );
}

/** A progress bar that grows (width transition, off with reduced motion through motion-reduce) */
export function Progress({ value, total, label, fill = NAVY_BAR, track = "bg-well", height = "h-2.5", className }: { value: number; total: number; label: string; fill?: React.CSSProperties; track?: string; height?: string; className?: string }) {
  const pct = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <div role="img" aria-label={label} className={cn(height, "rounded-full overflow-hidden", track, className)}>
      <div className="h-full rounded-full transition-[width] duration-700 ease-[var(--ease-soft)] motion-reduce:transition-none" style={{ ...fill, width: `${pct}%` }} />
    </div>
  );
}

/** Five stars, filled to the rounded value */
export function Stars({ value, size = "w-[18px] h-[18px]", dim = "fill-line" }: { value: number; size?: string; dim?: string }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} aria-hidden viewBox="0 0 24 24" className={cn(size, n <= Math.round(value) ? "fill-gold-400" : dim)}>
          <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z" />
        </svg>
      ))}
    </span>
  );
}
