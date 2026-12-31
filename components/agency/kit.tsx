"use client";

/**
 * Small pieces the agency screens share: section labels, status chips, the tinted
 * "needs attention" card, the icon tile and the record-only note.
 */
import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from "react";
import { greetName } from "@/lib/names";
import { Icon, type IconName } from "../ui/Icon";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { useLeaving } from "../ui/leave";
import { useOverlayStatusIcons } from "../ui/statusIcons";

/** Orbit's deep navy for the strong buttons (Add, Record, Call); a lighter navy in dark mode so it still reads. */
export const NAVY_BTN = "bg-navy text-white dark:bg-orbit-600";
/** The small label over a group or a field */
export const EYEBROW = "t-label font-semibold text-muted";
/** One choice in a row of chips (kind of update, who paid): navy when picked */
export function CHOICE(on: boolean): string {
  return cn("press min-h-11 px-3 rounded-xl border t-label font-bold inline-flex items-center gap-1.5 transition-colors duration-200 motion-reduce:transition-none", on ? "bg-navy border-navy text-white dark:bg-orbit-600 dark:border-orbit-600" : "bg-well border-line text-muted");
}
/** The white card every list sits in */
export const CARD = "bg-card rounded-card border border-line shadow-xs";

/**
 * A full screen that slides in over the trip (Travellers, Payments, Feedback): a round back
 * button and the title on top, the content scrolling under it. Behaves like a dialog: the
 * screen behind is inert, focus moves to the title and back to the opener, and Escape
 * (Android Back) closes it. Sheets opened from it stack on top as usual.
 */
export function AgencyPage({ title, onClose, action, footer, dock, children, backLabel = "Back" }: { title: string; onClose: () => void; action?: ReactNode; footer?: ReactNode; /** The page's one main action, floating at the bottom over a fade (the mockup's dock). Use DOCK_BTN. */ dock?: ReactNode; children: ReactNode; backLabel?: string }) {
  useEscape(true, onClose);
  // The page is cream (navy on the dark theme) up to the top edge, whatever picture is on the trip behind it
  useOverlayStatusIcons("page");
  const page = useRef<HTMLDivElement>(null);
  useLeaving(page, "right");
  const titleId = useId();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById(OVERLAY_ROOT_ID);
    const marked: Element[] = [];
    for (let el = root?.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.hasAttribute("inert")) continue;
      el.setAttribute("inert", "");
      marked.push(el);
    }
    head.current?.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if ((!now || now === document.body || !now.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <Overlay>
      <div ref={page} role="dialog" aria-modal="true" aria-labelledby={titleId} className="absolute inset-0 isolate bg-warmbg text-ink flex flex-col animate-drawer motion-reduce:animate-none">
        <header className="shrink-0 flex items-center gap-3 px-4 pt-[max(1rem,calc(var(--safe-t)+0.5rem))] pb-2">
          <button type="button" onClick={onClose} aria-label={backLabel} className="press w-11 h-11 rounded-full bg-card shadow-xs text-ink flex items-center justify-center shrink-0">
            <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
          </button>
          <h1 ref={head} id={titleId} tabIndex={-1} className="flex-1 min-w-0 t-title font-extrabold text-ink truncate outline-none">
            {title}
          </h1>
          {action}
        </header>
        <div className={cn("flex-1 overflow-y-auto overscroll-contain no-scrollbar px-4 pt-1.5", dock ? "pb-[calc(max(0.875rem,var(--safe-b))+6.5rem)]" : "pb-[max(2.5rem,var(--safe-b))]")}>{children}</div>
        {footer && <div className="shrink-0 px-4 pt-3 pb-[max(1.25rem,var(--safe-b))] bg-warmbg">{footer}</div>}
        {dock && <Dock>{dock}</Dock>}
      </div>
    </Overlay>
  );
}

/** The dark pill docked at the bottom of a page ("New client trip", "Remind everyone who owes") */
export const DOCK_BTN = cn("press pointer-events-auto flex-1 min-w-0 min-h-[54px] px-5 rounded-full t-body font-bold inline-flex items-center justify-center gap-2 shadow-deep", NAVY_BTN);

/** Floats the page's main action at the bottom; the list fades out under it so nothing is cut by a hard edge. */
export function Dock({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-x-0 bottom-0 z-10 pointer-events-none">
      <div aria-hidden className="h-16" style={{ background: "linear-gradient(to bottom, transparent, var(--color-warmbg))" }} />
      <div className="flex gap-2 px-4 pb-[max(0.875rem,var(--safe-b))] bg-warmbg">{children}</div>
    </div>
  );
}

/** The navy pill in a page's top bar ("+ Add") */
export function TopAction({ icon = "plus", label, aria, onClick }: { icon?: IconName; label: string; aria?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={aria} className={cn("press min-h-11 pl-3 pr-4 rounded-full t-body font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-lift", NAVY_BTN)}>
      <Icon name={icon} className="w-[18px] h-[18px]" strokeWidth={2.6} />
      {label}
    </button>
  );
}

/** A labelled input in the agency forms: small label, white field, the hint under it. */
export function AgencyInput({ id, label, helper, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; helper?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block mx-0.5 mb-1.5 t-label font-medium text-muted">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={helper ? `${id}-hint` : undefined}
        className="w-full min-h-[50px] px-3.5 rounded-2xl bg-card border-[1.5px] border-line focus:border-orbit-600 outline-none t-body font-medium text-ink placeholder:text-placeholder transition-colors duration-200"
        {...rest}
      />
      {helper && (
        <p id={`${id}-hint`} className="t-caption font-medium text-muted mt-1.5 mx-0.5">
          {helper}
        </p>
      )}
    </div>
  );
}

/** Navy, from deep to a touch lighter: the agency's header, the payments summary. */
export const NAVY_FILL = { background: "linear-gradient(150deg, color-mix(in srgb, var(--color-orbit-500) 55%, var(--color-navy)), var(--color-navy) 75%)" } as const;
/** The joined / received bar */
export const NAVY_BAR = { background: "linear-gradient(90deg, var(--color-orbit-600), var(--color-orbit-500))" } as const;
export const GOLD_BAR = { background: "linear-gradient(90deg, var(--color-gold-500), var(--color-gold-400))" } as const;

export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
}

/** What to call someone in a line of text: "Henry" for "Dr. Henry Whitfield" (lib/names.ts) */
export const firstName = greetName;

/** A short heading above a group of cards, with an optional note on the right. */
export function Slab({ title, note, tone }: { title: string; note?: ReactNode; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-0.5 pt-3">
      <h2 className={cn("t-title font-bold", tone ?? "text-ink")}>{title}</h2>
      {note != null && <span className="t-caption font-medium text-muted text-right">{note}</span>}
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
        <span className="block t-caption font-medium text-muted line-clamp-2">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/** A row for something that needs doing, in the "Needs attention" card: a red tile when money is owed, gold otherwise. */
export function AttentionCard({ tone, icon, title, text, onClick }: { tone: "red" | "gold"; icon: IconName; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press w-full min-h-[62px] pl-3.5 pr-3 py-2.5 flex items-center gap-3 text-left">
      <span aria-hidden className={cn("w-[38px] h-[38px] rounded-xl flex items-center justify-center shrink-0", tone === "red" ? "bg-danger-tint text-danger" : "bg-gold-50 text-gold-800")}>
        <Icon name={icon} className="w-[18px] h-[18px]" strokeWidth={2.1} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink">{title}</span>
        <span className="block t-caption font-medium text-muted line-clamp-2">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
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
