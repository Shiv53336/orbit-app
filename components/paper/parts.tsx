"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { guests, travellers } from "@/lib/agency";
import type { Trip } from "@/lib/types";
import { initialOf } from "../ui/Avatar";
import { Icon, type IconName } from "../ui/Icon";
import { cn } from "../ui/cn";

/** The words at the foot of the big picture. They travel by themselves as a trip opens or closes (lib/router.ts overPhoto). */
export function HeroText({ children, className }: { children: ReactNode; className?: string }) {
  return <div data-hero-words className={cn("pp-hero-text", className)}>{children}</div>;
}

/** A round button on the picture. `white` is for the person's own initial and the main "Add". `dot`: something new. */
export const RoundButton = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { label: string; icon?: IconName; white?: boolean; dot?: boolean; children?: ReactNode }>(function RoundButton(
  { label, icon, white, dot, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} aria-label={label} className={cn("pp-round", white && "pp-round-white t-body font-bold", className)} {...rest}>
      {icon ? <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} /> : children}
      {dot && <span className="pp-new" aria-hidden />}
    </button>
  );
});

/** The white label over a trip's name: "Live, day 2 of 4". */
export function StatusPill({ children, live }: { children: ReactNode; live?: boolean }) {
  return (
    <span className="pp-pill">
      {live && <i className="pp-dot" aria-hidden />}
      {children}
    </span>
  );
}

/** One bar per day: full for a day that is over, part full for today. `done` is 0 to 1 for each day. */
export function DayBars({ done }: { done: number[] }) {
  // Past about ten days the bars would be thinner than their gaps: one bar for the whole trip instead
  const bars = done.length > 10 ? [done.reduce((n, d) => n + d, 0) / done.length] : done;
  return (
    <div className="pp-days" aria-hidden>
      {bars.map((p, i) => (
        <i key={i} style={{ "--p": `${Math.round(p * 100)}%` } as React.CSSProperties} />
      ))}
    </div>
  );
}

export type PaperTone = "gold" | "line" | "navy" | "text";

/** The class string, for links that look like a button. One gold button to a ticket. */
export const paperBtn = (tone: PaperTone = "line", className?: string) => cn("pp-btn", `pp-btn-${tone}`, className);

export const PaperButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { tone?: PaperTone; icon?: IconName; loading?: boolean }>(function PaperButton(
  { tone = "line", icon, loading, className, children, type = "button", disabled, ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={paperBtn(tone, className)} {...rest}>
      {loading ? <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden /> : icon && <Icon name={icon} className="w-5 h-5 shrink-0" strokeWidth={1.9} />}
      {children}
    </button>
  );
});

/** A heading on the page, with a short count or a quiet button on the right. */
export function PaperHead({ title, side, id }: { title: ReactNode; side?: ReactNode; id?: string }) {
  return (
    <div className="pp-hd">
      <h2 id={id}>{title}</h2>
      {typeof side === "string" ? <span>{side}</span> : side}
    </div>
  );
}

/** A navy line that leads somewhere, with an arrow. */
export function PaperRow({ children, onClick, className }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn("pp-row", className)}>
      <span className="min-w-0">{children}</span>
      <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
    </button>
  );
}

/** The bar at the bottom of a screen with its main button. */
export function Dock({ children }: { children: ReactNode }) {
  return <div className="pp-dock">{children}</div>;
}

/** Who is going, as initials on the picture: up to four, then "+3". */
export function People({ trip, onClick }: { trip: Trip; onClick?: () => void }) {
  // On an agency trip the group is its clients: the leaders go along, but are not counted among them
  const all = trip.agency ? guests(trip) : travellers(trip);
  const shown = all.length <= 4 ? all : all.slice(0, 3);
  const more = all.length - shown.length;
  const say = `${all.length} ${all.length === 1 ? "traveller" : "travellers"}`;
  const faces = (
    <>
      {shown.map((m) => (
        <b key={m.id}>{initialOf(m.name)}</b>
      ))}
      {more > 0 && <b>+{more}</b>}
    </>
  );
  if (!onClick)
    return (
      <span className="pp-ppl" role="img" aria-label={say}>
        {faces}
      </span>
    );
  return (
    <button type="button" onClick={onClick} aria-label={`${say}. Trip info`} className="pp-ppl relative before:absolute before:-inset-2 before:content-['']">
      {faces}
    </button>
  );
}

/** The white button on the picture beside the menu: "+ Add", "Update", "Help". */
export function PageAction({ icon = "plus", children, label, tip, onClick }: { icon?: IconName; children: ReactNode; label?: string; /** Its name for the tips on a first trip (lib/tips.ts) */ tip?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} data-tip={tip} className="pp-add">
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      <span>{children}</span>
    </button>
  );
}
