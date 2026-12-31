"use client";

import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { AI_IMPORTS_PER_DAY, PEOPLE_LIMIT, PHOTO_LIMIT } from "@/lib/plans";
import type { TicketKind } from "@/lib/paywallOffer";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { useLeaving } from "../../ui/leave";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import "./paywall.css";

export const TICKET_NAME: Record<TicketKind, string> = { pass: "Trip Pass", big: "Big Group Pass", pro: "Orbit Pro" };

const PASS = [`${PHOTO_LIMIT.pass} photos in original quality`, "Photos kept online for 6 months after the trip", `AI import of PDFs and screenshots, up to ${AI_IMPORTS_PER_DAY} a day`, "AI help when you're running late", "Trip video in full HD, without the Orbit mark"];

/** What each ticket gives, as store/BILLING.md has it */
export const PERKS: Record<TicketKind, string[]> = {
  pass: PASS,
  big: [`Up to ${PEOPLE_LIMIT.big} people sharing photos`, ...PASS],
  pro: ["Everything in the Trip Pass", "On every trip you make, for everyone on it", `${PHOTO_LIMIT.pro.toLocaleString("en")} photos in all, kept online while you subscribe and 90 days after`],
};

export function Perks({ kind }: { kind: TicketKind }) {
  return (
    <ul>
      {PERKS[kind].map((f) => (
        <li key={f}>
          <Icon name="check" strokeWidth={2.8} />
          <span>{f}</span>
        </li>
      ))}
    </ul>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A full-screen dialog over the phone (the tickets and the receipt fill the screen, like a page).
 * Same behaviour as the kit's sheets: named, focus moves in to the heading, Tab stays inside,
 * the screen behind is inert, Escape / Android Back closes it, and focus goes back on close.
 * `page`: when it changes, what it shows is another page: that starts at its top, with its heading in focus.
 */
export function FullScreen({ label, page = "", onClose, className, children }: { label: string; page?: string; onClose: () => void; className?: string; children: ReactNode }) {
  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  const box = useRef<HTMLDivElement>(null);
  useLeaving(box, "down");
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    // Everything behind: the app screen before the overlay root, and older overlays in it
    const made: Element[] = [];
    const mark = (n: Element) => {
      if (n === el || n.hasAttribute("inert")) return;
      n.setAttribute("inert", "");
      made.push(n);
    };
    const root = document.getElementById(OVERLAY_ROOT_ID);
    for (let n = root?.previousElementSibling; n; n = n.previousElementSibling) mark(n);
    if (root) for (const n of Array.from(root.children)) if (!n.contains(el)) mark(n);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.getClientRects().length > 0);
      // Moves focus itself: a sheet under this one (the new-trip form) also listens for Tab
      e.preventDefault();
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i < 0 || i === items.length - 1 ? 0 : i + 1;
      items[next].focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      for (const n of made) n.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if ((!now || now === document.body || !now.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.scrollTop = 0;
    const h = el.querySelector<HTMLElement>("h2") ?? el;
    h.setAttribute("tabindex", "-1");
    h.focus({ preventScroll: true });
  }, [page]);
  return (
    <Overlay>
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} className={cn("absolute inset-0 z-[70] flex flex-col overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar outline-none animate-sheet", className)}>
        {children}
      </div>
    </Overlay>
  );
}

export function TicketBar({ onClose, disabled }: { onClose: () => void; disabled?: boolean }) {
  return (
    <div className="tk-bar">
      <IconButton icon="chevronLeft" label="Back" tone="onDark" onClick={onClose} disabled={disabled} />
    </div>
  );
}

/** Arrow keys move through a group of radio buttons, as they do in a form */
export function radioKeys(e: ReactKeyboardEvent<HTMLElement>) {
  const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
  if (!step) return;
  const group = e.currentTarget;
  const all = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]')).filter((r) => r.closest('[role="radiogroup"]') === group);
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const to = all[(at + step + all.length) % all.length];
  to.focus();
  to.click();
}
