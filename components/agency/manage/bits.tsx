"use client";

/**
 * Small pieces of Manage, Tour leaders and Roll call: a person's initial, a picture row with where it stands,
 * a quiet one-line row, an option in a sheet and a few icons the app's set does not have.
 */
import "../manage.css";
import type { ReactNode } from "react";
import type { Stand } from "@/lib/manage";
import { initialOf } from "../../ui/Avatar";
import { Icon, type IconName } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/** Orbit's own small drawings (public/art), one per thing a trip has */
export type Drawing = "m-pay" | "m-id" | "m-room" | "m-tkt" | "m-lead" | "m-bus" | "m-sos" | "s-train";
export const drawing = (d: Drawing) => `/art/${d}.jpg`;

const PATHS = {
  userPlus: <path d="M15 20v-1a5 5 0 0 0-10 0v1M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M19 8v6M16 11h6" />,
  bus: (
    <>
      <rect x="4" y="4" width="16" height="13.5" rx="2.5" />
      <path d="M4 11h16M12 4v7M7 17.5V20M17 17.5V20M7.5 14.3h.01M16.5 14.3h.01" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  flag: <path d="M6 21V4M6 5h11l-2.5 3.5L17 12H6" />,
  phone: <path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4z" />,
  chat: (
    <>
      <path d="M4 19.5l1.2-4A8 8 0 1 1 8.5 18.7z" />
      <path d="M9 11.5h.01M12.2 11.5h.01M15.4 11.5h.01" strokeWidth="2.6" />
    </>
  ),
} as const;

/** Icons drawn for the agency's screens, on the same 24 grid as components/ui/Icon */
export function Glyph({ name, className = "w-5 h-5" }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}

/** One of five colours for a person, the same every time for the same name */
export const hueOf = (name: string): number => [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 5;

export function Face({ name, big, className }: { name: string; big?: boolean; className?: string }) {
  return (
    <i aria-hidden className={cn("mg-face", `mg-h${hueOf(name)}`, big && "mg-face-big", className)}>
      {initialOf(name)}
    </i>
  );
}

export function Chev() {
  return <Icon name="chevronRight" className="mg-chev w-[19px] h-[19px]" strokeWidth={1.9} />;
}

/** A row of the big card: a picture, what it is, where it stands. `arrow`: also beside its label, where the row is the way on. */
export function PicRow({ pic, picture, tip, title, stand, arrow, onClick }: { pic?: Drawing; /** Something else in the picture's place */ picture?: ReactNode; /** Its name for the tips on a first trip (lib/tips.ts) */ tip?: string; title: string; stand: Stand; arrow?: boolean; onClick: () => void }) {
  return (
    <button type="button" data-tip={tip} onClick={onClick} className="mg-row press">
      <span className="mg-row-pic" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {pic ? <img src={drawing(pic)} alt="" draggable={false} /> : picture}
      </span>
      <span className="mg-row-t">
        <b>{title}</b>
        {stand.text && <small>{stand.text}</small>}
      </span>
      {stand.pill ? (
        arrow ? (
          <span className="mg-row-end">
            <span className={cn("mg-pill", `mg-${stand.tone ?? "warn"}`)}>{stand.pill}</span>
            <Chev />
          </span>
        ) : (
          <span className={cn("mg-pill", `mg-${stand.tone ?? "warn"}`)}>{stand.pill}</span>
        )
      ) : (
        <Chev />
      )}
    </button>
  );
}

/** A quiet line for a tool that is not needed every day. */
export function Line({
  icon,
  glyph,
  title,
  note,
  stand,
  danger,
  onClick,
}: {
  icon?: IconName;
  glyph?: keyof typeof PATHS;
  title: string;
  note?: string;
  /** Where it stands: a label only when something is left to do */ stand?: Stand;
  danger?: boolean;
  onClick: () => void;
}) {
  const left = stand?.pill && stand.tone !== "good" ? stand : null;
  const say = note ?? stand?.pill ?? stand?.text;
  return (
    <button type="button" onClick={onClick} className={cn("mg-line press", danger && "mg-line-red")}>
      {glyph ? <Glyph name={glyph} /> : <Icon name={icon!} className="w-5 h-5" strokeWidth={1.9} />}
      <span>{title}</span>
      {left ? <b className={cn("mg-pill", `mg-${left.tone ?? "warn"}`)}>{left.pill}</b> : say && <small>{say}</small>}
    </button>
  );
}

/** One thing to do, in a sheet that is only a menu. */
export function Option({ icon, glyph, children, note, danger, onClick }: { icon?: IconName; glyph?: keyof typeof PATHS; children: ReactNode; note?: string; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("mg-o press", danger && "mg-o-red")}>
      {glyph ? <Glyph name={glyph} /> : <Icon name={icon!} className="w-5 h-5" strokeWidth={1.9} />}
      <span className="min-w-0">{children}</span>
      {note && <small>{note}</small>}
    </button>
  );
}

/** The heading of these screens' sheets */
export const SheetTitle = ({ children }: { children: ReactNode }) => <span className="mg-t">{children}</span>;

/** The last buttons of a sheet, always in reach */
export const SheetEnd = ({ children }: { children: ReactNode }) => <div className="mg-end">{children}</div>;

const digits = (phone: string) => phone.replace(/[^\d+]/g, "");

/** Dials a number. Nothing when there is no number to dial. */
export function Call({ phone, who, label, className }: { phone: string; who: string; label?: string; className?: string }) {
  if (!digits(phone)) return null;
  return (
    <a href={`tel:${digits(phone)}`} aria-label={`Call ${who}`} className={cn("mg-do press", !label && "mg-do-round", className)}>
      <Glyph name="phone" className="w-[18px] h-[18px]" />
      {label}
    </a>
  );
}

/** One of a list of people or things that can be ticked. */
export function Tick({ on, left, title, note, sorry, onClick }: { on: boolean; left: ReactNode; title: string; note?: string; /** The note is a warning */ sorry?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick} className="mg-p press">
      {left}
      <span className="mg-row-t">
        <b>{title}</b>
        {note && <small className={sorry ? "mg-sorry" : undefined}>{note}</small>}
      </span>
      <span className="mg-check" aria-hidden>
        <Icon name="check" className="w-[19px] h-[19px]" strokeWidth={3} />
      </span>
    </button>
  );
}

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
