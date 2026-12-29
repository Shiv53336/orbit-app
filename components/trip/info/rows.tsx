"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { Member, MemberColor } from "@/lib/types";
import { initialOf } from "../../ui/Avatar";
import { Icon, type IconName } from "../../ui/Icon";
import { OVERLAY_ROOT_ID } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { useFit } from "../expenses/parts";
import "./info.css";

/** The paper look's own shade for each person's colour */
const SHADE: Record<MemberColor, string> = { indigo: "--in-a0", rose: "--in-a1", emerald: "--in-a2", amber: "--in-a3", violet: "--in-a4", sky: "--in-a5", pink: "--in-a6", teal: "--in-a7" };

export function Face({ member, text, small, className }: { member: Pick<Member, "name" | "color">; /** Instead of the initial, such as "+12" */ text?: string; small?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("in-av", small && "in-av-s", className)} style={{ "--av": `var(${SHADE[member.color] ?? "--in-a0"})` } as CSSProperties}>
      {text ?? initialOf(member.name)}
    </span>
  );
}

/** An icon in a circle where a list of people has a face */
export function FaceSign({ icon }: { icon: IconName }) {
  return (
    <span aria-hidden className="in-av in-av-sign">
      <Icon name={icon} strokeWidth={1.9} />
    </span>
  );
}

/** A person and a plus: "Invite" */
export function PersonPlus({ className = "w-5 h-5 shrink-0" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 20v-1a5 5 0 0 0-10 0v1M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M19 8v6M16 11h6" />
    </svg>
  );
}

/** A sheet's title at the size of the paper look */
export function SheetTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <span className="in-title">
      {children}
      {sub && <span className="block in-p font-medium mt-0.5">{sub}</span>}
    </span>
  );
}

/** The invite code, as large as the ticket is wide: with the phone's text turned up it shrinks to fit, so no letter of it is lost. */
export function InviteCode({ code }: { code: string }) {
  const box = useFit<HTMLParagraphElement>(code);
  return (
    <p ref={box} className="in-code" style={{ "--n": code.length } as CSSProperties}>
      <span data-fit>{code}</span>
    </p>
  );
}

/** A row in a white card. With `onClick` it is a button with an arrow; without, it only says something. */
export function InfoRow({ face, icon, title, sub, label, tag, onClick, chevron = true, red }: { face?: ReactNode; icon?: IconName; title?: ReactNode; sub?: ReactNode; /** A small label over the value, as in "Dates" over "27 to 30 December" */ label?: ReactNode; tag?: ReactNode; onClick?: () => void; chevron?: boolean; red?: boolean }) {
  const inside = (
    <>
      {face}
      {icon && <Icon name={icon} strokeWidth={1.9} />}
      <span>
        {label && <small>{label}</small>}
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      {tag && <em>{tag}</em>}
      {onClick && chevron && <Icon name="chevronRight" strokeWidth={1.9} />}
    </>
  );
  const cls = cn("in-row", red && "in-row-red");
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {inside}
    </button>
  ) : (
    <div className={cls}>{inside}</div>
  );
}

/** A setting that is on or off: the whole row is the switch. */
export function SwitchLine({ title, sub, checked, onChange, disabled }: { title: ReactNode; sub: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="in-row in-switch">
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <i aria-hidden />
    </button>
  );
}

/** A line in a sheet: an icon and what it does. */
export function OptRow({ icon, title, sub, tag, onClick, red, chevron, disabled }: { icon: IconName; title: ReactNode; sub?: ReactNode; tag?: ReactNode; onClick: () => void; red?: boolean; chevron?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn("in-opt", red && "in-opt-red")}>
      <Icon name={icon} strokeWidth={1.9} />
      <span>
        {title}
        {sub && <small>{sub}</small>}
      </span>
      {tag && <em>{tag}</em>}
      {chevron && <Icon name="chevronRight" strokeWidth={1.9} />}
    </button>
  );
}

/**
 * For a page of our own drawn over everything (one photo, the invite): the screen and any page under it are inert,
 * focus moves in, and goes back to whatever opened it. Escape is the page's own (useEscape in ui/Sheet).
 * `focus: false` for a page that sees to the focus itself (PaperPage) and only needs the page under it out of reach;
 * `box` can then be anything inside it.
 */
export function useOverPage(box: RefObject<HTMLElement | null>, focus = true) {
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const me = box.current;
    if (!me) return;
    opener.current = document.activeElement instanceof HTMLElement && !me.contains(document.activeElement) ? document.activeElement : null;
    const root = document.getElementById(OVERLAY_ROOT_ID);
    const marked: Element[] = [];
    const mark = (el: Element) => {
      if (el === me || el.contains(me) || el.hasAttribute("inert")) return;
      el.setAttribute("inert", "");
      marked.push(el);
    };
    for (let el = root?.previousElementSibling; el; el = el.previousElementSibling) mark(el);
    for (const el of Array.from(root?.children ?? [])) if (el.compareDocumentPosition(me) & Node.DOCUMENT_POSITION_FOLLOWING) mark(el);
    if (focus && !me.contains(document.activeElement)) me.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      if (!focus) return;
      requestAnimationFrame(() => {
        const now = document.activeElement;
        const to = opener.current;
        if ((!now || now === document.body || !now.isConnected) && to?.isConnected && !to.closest("[inert]")) to.focus({ preventScroll: true });
      });
    };
  }, [box, focus]);
}
