"use client";

/**
 * Small pieces the agency's people screens share (Travellers, Rooms, Tickets): a coloured face, the rows of a
 * menu sheet, a labelled field, and a card held up over a dark ground.
 */
import { useEffect, useId, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { fmtMonthDay, tripSpan } from "@/lib/dates";
import { readJSON, writeJSON } from "@/lib/storage";
import { markWords, nextMark, readMark, type Mark, type Went } from "@/lib/went";
import { initialOf } from "../../ui/Avatar";
import { Icon, type IconName } from "../../ui/Icon";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { useLeaving } from "../../ui/leave";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import { Glyph } from "../manage/bits";
import "./people.css";

/** Rows a long list shows before "Show 24 more" */
export const FIRST_ROWS = 8;

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const people = (n: number) => many(n, "person", "people");
export const datesOf = tripSpan;

/** "Asha", "Asha and Ravi", "Asha, Ravi and 3 others" */
export function nameLine(names: string[], max = 3): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= max) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${names.slice(0, max - 1).join(", ")} and ${names.length - max + 1} others`;
}

/** Someone's initial on their own colour: the same person has the same one on every screen. */
export function Face({ name, large }: { name: string; large?: boolean }) {
  const tone = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 5;
  return (
    <span aria-hidden className={cn("tv-face", tone > 0 && `tv-face-${tone}`, large && "tv-face-lg")}>
      {initialOf(name)}
    </span>
  );
}

/** A sheet's title, a size up from the kit's */
export const SheetTitle = ({ children }: { children: ReactNode }) => <span className="tv-sheet-title">{children}</span>;

/** One line of a menu sheet. With `href` it is a link that opens outside the app. */
export function MenuLine({ icon, glyph, children, note, red, href, onClick }: { icon?: IconName; /** One of the agency's own icons instead */ glyph?: "eye"; children: ReactNode; note?: ReactNode; red?: boolean; href?: string; onClick?: () => void }) {
  const inner = (
    <>
      {glyph ? <Glyph name={glyph} /> : <Icon name={icon!} className="w-5 h-5 shrink-0" strokeWidth={1.9} />}
      <span>
        {children}
        {note && <small>{note}</small>}
      </span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cn(red && "tv-red")}>
      {inner}
    </button>
  );
}

/** A labelled field in a sheet, with one line of help or what is wrong under it */
export function Field({ id, label, help, error, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; help?: ReactNode; error?: string | null }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="tv-label">
        {label}
      </label>
      <input id={id} autoComplete="off" className="tv-field" aria-invalid={error ? true : undefined} aria-describedby={error || help ? `${id}-say` : undefined} {...rest} />
      {(error || help) && (
        <p id={`${id}-say`} role={error ? "alert" : undefined} className={cn("mt-2 mx-1", error ? "tv-err" : "tv-sub")}>
          {error || help}
        </p>
      )}
    </div>
  );
}

/** The pale button at the end of a row: "Received", "Place", "Move". `ok`: it has been done. */
export function SoftButton({ ok, solid, className, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { ok?: boolean; solid?: boolean }) {
  return <button type={type} className={cn("tv-soft", ok ? "tv-soft-ok" : solid && "tv-solid", className)} {...rest} />;
}

/** One thing at the foot of a card held up: an icon with its word under it */
export function BarAction({ icon, children, href, ...rest }: { icon: IconName; children: ReactNode; href?: string } & ButtonHTMLAttributes<HTMLButtonElement> & Pick<AnchorHTMLAttributes<HTMLAnchorElement>, "target" | "rel">) {
  const inner = (
    <>
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      {children}
    </>
  );
  const { target, rel, ...button } = rest;
  return href ? (
    <a href={href} target={target} rel={rel} aria-label={rest["aria-label"]}>
      {inner}
    </a>
  ) : (
    <button type="button" {...button}>
      {inner}
    </button>
  );
}

/**
 * A card held up over a dark ground, the way a ticket is held up in the Vault: one traveller, one ticket.
 * It behaves like a dialog (PaperPage does the same): what is behind is inert, focus moves to the title and back
 * to the opener, and Escape closes it.
 */
export function HeldUp({ title, onClose, foot, children }: { title: string; onClose: () => void; foot?: ReactNode; children: ReactNode }) {
  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  useLeaving(box, "fade");
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const marked: Element[] = [];
    const mark = (from: Element | null | undefined) => {
      for (let el = from; el; el = el.previousElementSibling) {
        if (el.hasAttribute("inert")) continue;
        el.setAttribute("inert", "");
        marked.push(el);
      }
    };
    mark(document.getElementById(OVERLAY_ROOT_ID)?.previousElementSibling);
    // The page this card was opened from stands before it among the overlays
    mark(box.current?.previousElementSibling);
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
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} className="tv-held absolute inset-0 flex flex-col animate-fade-up [animation-duration:0.18s] motion-reduce:animate-none">
        <div className="tv-held-bar">
          <h1 ref={head} id={titleId} tabIndex={-1} className="outline-none">
            {title}
          </h1>
          <button type="button" onClick={onClose} aria-label="Close" className="pp-round">
            <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
          </button>
        </div>
        {children}
        {foot && <div className="tv-held-foot">{foot}</div>}
      </div>
    </Overlay>
  );
}

/** Beside the document viewer, which listens for Escape by itself: keeps the page behind from closing with it. */
export function HoldEscape() {
  useEscape(true, () => undefined);
  return null;
}

/**
 * When this phone last wrote to someone, so nobody is asked twice by accident. Only the time and how much is known
 * about it are kept, on this phone: a chat that was opened is not a message that was sent (lib/went.ts).
 */
export interface SentLog {
  of: (memberId: string) => Mark | undefined;
  /** What came of trying, or "sent" because the person says so. Nothing is kept for one that was closed or failed. */
  mark: (memberId: string, went: Went) => void;
  /** "Asked today", "Message opened today", or null */
  words: (memberId: string, now: Date) => string | null;
}

export function useSentLog(tripId: string, what: "id" | "invite" | "pay"): SentLog {
  const key = `orbit.v1.asked.${what}.${tripId}`;
  const [log, setLog] = useState<Record<string, unknown>>(() => readJSON<Record<string, unknown>>(key, {}));
  const of = (id: string) => readMark(log[id]);
  return {
    of,
    mark: (id, went) => {
      if (went === "closed" || went === "failed") return;
      const kept = readJSON<Record<string, unknown>>(key, {});
      const next = { ...kept, [id]: nextMark(readMark(kept[id]), went, Date.now()) };
      setLog(next);
      writeJSON(key, next);
    },
    words: (id, now) => {
      const m = of(id);
      return m ? markWords(m, dayWord(m.at, now)) : null;
    },
  };
}

/** "today", or "18 Dec" */
export function dayWord(at: number, now: Date): string {
  const d = new Date(at);
  return d.toDateString() === now.toDateString() ? "today" : fmtMonthDay(d);
}
