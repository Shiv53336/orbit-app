"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { IconButton, buttonCls } from "./Button";
import { cn } from "./cn";

export const OVERLAY_ROOT_ID = "orbit-overlay-root";

/** Renders into the phone frame (not <body>) so overlays stay inside the device on desktop. */
export function Overlay({ children }: { children: ReactNode }) {
  const root = typeof document === "undefined" ? null : document.getElementById(OVERLAY_ROOT_ID);
  return root ? createPortal(children, root) : <>{children}</>;
}

/** Open overlays, oldest first: Escape closes only the top one (a picker over a form). */
const escapeStack: object[] = [];

export function useEscape(open: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  useLayoutEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const token = {};
    escapeStack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && escapeStack[escapeStack.length - 1] === token) latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const i = escapeStack.indexOf(token);
      if (i >= 0) escapeStack.splice(i, 1);
    };
  }, [open]);
}

export function CloseButton({ onClick, dark = false }: { onClick: () => void; dark?: boolean }) {
  return <IconButton icon="x" label="Close" tone={dark ? "onDark" : "well"} onClick={onClick} className="-my-1.5 -mr-1.5" />;
}

/* ---------- Dialog behaviour shared by Sheet and CenterModal ---------- */

/** Open dialogs' backdrops, oldest first. Only the top one is interactive. */
const dialogStack: HTMLElement[] = [];
/** Elements this module made inert, so it only ever clears its own */
const madeInert = new Set<Element>();

function syncInert() {
  for (const el of madeInert) el.removeAttribute("inert");
  madeInert.clear();
  const top = dialogStack[dialogStack.length - 1];
  if (!top) return;
  const mark = (el: Element) => {
    if (el.hasAttribute("inert")) return;
    el.setAttribute("inert", "");
    madeInert.add(el);
  };
  // The screen behind the overlays (rendered before the overlay root)
  const root = document.getElementById(OVERLAY_ROOT_ID);
  for (let el = root?.previousElementSibling; el; el = el.previousElementSibling) mark(el);
  // Older overlays under the top one (a form under its confirm dialog)
  const host = top.parentElement;
  if (host) for (const el of Array.from(host.children)) if (el !== top) mark(el);
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function focusables(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0);
}

let autoIds = 0;

/**
 * The last two elements that took focus. A field with autoFocus inside a new sheet takes
 * focus before the sheet's effect runs, so the opener is the one focused before it.
 */
let lastFocus: Element | null = null;
let prevFocus: Element | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (e) => {
      prevFocus = lastFocus;
      lastFocus = e.target as Element;
    },
    true,
  );
}

/**
 * Accessible dialog: named by its title (or its first heading), focus moves in on open,
 * Tab stays inside, the rest of the app is inert, and focus goes back to the control that
 * opened it on close. Escape (and Android Back, which sends Escape) still closes it.
 */
function useDialog(open: boolean, backdrop: RefObject<HTMLDivElement | null>, panel: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const wrap = backdrop.current;
    const box = panel.current;
    if (!open || !wrap || !box) return;
    const active = document.activeElement;
    const opener = active && box.contains(active) ? prevFocus : active;
    const returnTo = opener instanceof HTMLElement && opener !== document.body && !box.contains(opener) ? opener : null;
    dialogStack.push(wrap);
    syncInert();

    // A name for screen readers: the title, else the first heading inside
    if (!box.hasAttribute("aria-labelledby") && !box.hasAttribute("aria-label")) {
      const h = box.querySelector<HTMLElement>("h1, h2, h3, h4");
      if (h) {
        if (!h.id) h.id = `dialog-title-${++autoIds}`;
        box.setAttribute("aria-labelledby", h.id);
      }
    }
    // Focus in, unless a field inside already took it (autoFocus): the title, so it's read out first
    if (!box.contains(document.activeElement)) {
      const titleId = box.getAttribute("aria-labelledby");
      const title = titleId ? document.getElementById(titleId) : null;
      const target = title && box.contains(title) ? title : box;
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || dialogStack[dialogStack.length - 1] !== wrap) return;
      const items = focusables(box);
      const active = document.activeElement;
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const inside = !!active && box.contains(active);
      const onItem = items.includes(active as HTMLElement);
      if (e.shiftKey) {
        // From the first control, or from the title (not in the Tab order), go round to the last
        if (!inside || active === first || !onItem) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);

    return () => {
      document.removeEventListener("keydown", onKey, true);
      const i = dialogStack.indexOf(wrap);
      if (i >= 0) dialogStack.splice(i, 1);
      syncInert();
      // Back to whatever opened it, unless focus has already gone somewhere on purpose (the next sheet)
      requestAnimationFrame(() => {
        const now = document.activeElement;
        const lost = !now || now === document.body || !now.isConnected;
        if (lost && returnTo?.isConnected && !returnTo.closest("[inert]")) returnTo.focus({ preventScroll: true });
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

/** Drag the handle or title down to close: more than 80 px, or a quick flick. */
function useDragToClose(panel: RefObject<HTMLDivElement | null>, onClose: () => void) {
  const drag = useRef<{ id: number; y: number; t: number; dy: number } | null>(null);
  const set = (dy: number, animate: boolean) => {
    const box = panel.current;
    if (!box) return;
    box.style.transition = animate ? "translate 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)" : "none";
    box.style.translate = dy ? `0 ${dy}px` : "";
  };
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, select, textarea, [role=switch]")) return;
      drag.current = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      d.dy = Math.max(0, e.clientY - d.y);
      set(d.dy, false);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      const speed = d.dy / Math.max(1, e.timeStamp - d.t);
      if (d.dy > 80 || (d.dy > 24 && speed > 0.6)) onClose();
      else set(0, true);
    },
    onPointerCancel: () => {
      drag.current = null;
      set(0, true);
    },
  };
}

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  variant?: "bottom" | "drawer";
  /** Pinned under the title (e.g. a search box) — doesn't scroll away */
  headerExtra?: ReactNode;
  /** Pinned at the bottom above the safe area (the sheet's main button) */
  footer?: ReactNode;
  /** Spoken name when the sheet has no title or heading of its own */
  label?: string;
  /** A form: once something has been typed, closing asks before throwing it away */
  guard?: boolean;
}

export function Sheet({ open, onClose, title, children, variant = "bottom", headerExtra, footer, label, guard }: SheetProps) {
  const titleId = useId();
  const typed = useRef(false);
  const [asking, setAsking] = useState(false);
  const backdrop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });
  /** Closing slides the sheet back out and fades the backdrop, then tells the owner. */
  const close = useCallback(() => {
    if (leaving.current) return;
    const box = panel.current;
    const bg = backdrop.current;
    if (!box || !bg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      latestClose.current();
      return;
    }
    leaving.current = true;
    box.style.transition = "translate 0.2s cubic-bezier(0.4, 0, 1, 1)";
    box.style.translate = variant === "drawer" ? "100% 0" : "0 100%";
    bg.style.transition = "background-color 0.2s ease-out";
    bg.style.backgroundColor = "transparent";
    window.setTimeout(() => {
      leaving.current = false;
      latestClose.current();
      // The owner may keep the sheet open (unsaved changes): bring it back
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!box.isConnected) return;
          box.style.translate = "";
          bg.style.backgroundColor = "";
        }),
      );
    }, 200);
  }, [variant]);
  /** The X, a tap outside, a drag down, Escape and Android's back button all come through here. */
  const askClose = useCallback(() => {
    if (asking) setAsking(false); // a second "close" answers the question with "keep editing"
    else if (guard && typed.current) setAsking(true);
    else close();
  }, [asking, guard, close]);
  useEscape(open, askClose);
  useDialog(open, backdrop, panel);
  const dragProps = useDragToClose(panel, askClose);
  if (!open) return null;

  if (variant === "drawer") {
    return (
      <Overlay>
        <div
          ref={backdrop}
          className="absolute inset-0 bg-stone-950/60 flex justify-end animate-fade-up [animation-duration:0.15s]"
          onClick={(e) => e.target === e.currentTarget && close()}
        >
          <div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="w-[86%] max-w-[340px] h-full bg-warmbg text-ink shadow-2xl p-5 pt-[calc(var(--safe-t)+1.25rem)] flex flex-col overflow-y-auto animate-drawer outline-none"
          >
            {children}
          </div>
        </div>
      </Overlay>
    );
  }

  return (
    <Overlay>
      <div ref={backdrop} className="absolute inset-0 bg-stone-950/60 flex items-end" onClick={(e) => e.target === e.currentTarget && askClose()}>
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title != null ? titleId : undefined}
          aria-label={title == null ? label : undefined}
          onInputCapture={guard ? () => (typed.current = true) : undefined}
          className="sheet-panel relative w-full bg-warmbg text-ink border-t border-line rounded-t-[28px] shadow-2xl animate-sheet max-h-[92%] flex flex-col outline-none"
        >
          <div className={cn("shrink-0 px-5 pt-3 touch-none", headerExtra ? "pb-3 border-b border-line space-y-3" : "pb-2")} {...dragProps}>
            <div className={cn("mx-auto h-1 w-9 rounded-full bg-control/70", title != null && "mb-2.5")} aria-hidden />
            {title != null && (
              <div className="flex items-center justify-between gap-3">
                <h2 id={titleId} tabIndex={-1} className="t-title text-ink min-w-0 outline-none">
                  {title}
                </h2>
                <CloseButton onClick={askClose} />
              </div>
            )}
            {headerExtra}
          </div>
          <div className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-2 space-y-4", footer ? "pb-4" : "pb-[max(1.25rem,var(--safe-b))]")}>{children}</div>
          {footer && <div className="shrink-0 px-5 pt-3 pb-[max(1.25rem,var(--safe-b))] border-t border-line/70 bg-warmbg rounded-b-none">{footer}</div>}
          {asking && (
            <div role="alertdialog" aria-labelledby={`${titleId}-ask`} className="absolute inset-0 z-10 flex items-end rounded-t-[28px] bg-stone-950/40 animate-fade-up [animation-duration:0.15s]">
              <div className="w-full bg-card border-t border-line rounded-t-[28px] px-5 pt-5 pb-[max(1.25rem,var(--safe-b))] space-y-3">
                <div>
                  <p id={`${titleId}-ask`} className="t-title text-ink">
                    Discard what you typed?
                  </p>
                  <p className="t-label text-muted mt-0.5">It hasn&apos;t been saved yet.</p>
                </div>
                <div className="flex gap-2.5">
                  <button type="button" autoFocus onClick={() => setAsking(false)} className={buttonCls({ variant: "secondary", size: "lg", className: "flex-1" })}>
                    Keep editing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      typed.current = false;
                      setAsking(false);
                      close();
                    }}
                    className={buttonCls({ variant: "danger", size: "lg", className: "flex-1" })}
                  >
                    Discard
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}

export function CenterModal({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label?: string }) {
  useEscape(open, onClose);
  const backdrop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useDialog(open, backdrop, panel);
  if (!open) return null;
  return (
    <Overlay>
      <div ref={backdrop} className="absolute inset-0 bg-stone-950/70 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div ref={panel} role="dialog" aria-modal="true" aria-label={label} className="w-full max-w-[350px] bg-card text-ink border border-line rounded-3xl overflow-hidden shadow-2xl animate-fade-up outline-none">
          {children}
        </div>
      </div>
    </Overlay>
  );
}
