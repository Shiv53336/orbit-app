"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { WIDE_MIN } from "@/lib/desk";
import { isMinWidth, useMinWidth } from "../desk/useMinWidth";
import { IconButton } from "./Button";
import { cn } from "./cn";
import { reducedMotion, springTo } from "./motion";

export const OVERLAY_ROOT_ID = "orbit-overlay-root";

/**
 * Renders into the app's overlay layer (not <body>): it covers the screen on a phone and the whole window on
 * a laptop, where a bottom sheet is shown as a dialog in the middle (components/desk/desk.css) and a drawer
 * stays a panel on the right. Focus, Escape and the inert screen behind work the same at every width.
 */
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
const stackListeners = new Set<() => void>();
/** Whether a sheet or a question is open, for what has to make room for it (ui/Toast.tsx) */
export function useSheetOpen(): boolean {
  return useSyncExternalStore(
    (cb) => {
      stackListeners.add(cb);
      return () => void stackListeners.delete(cb);
    },
    () => dialogStack.length > 0,
    () => false,
  );
}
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
  // ...but a map whose places the sheet lists can still be moved and tapped above it
  if (host) for (const el of Array.from(host.children)) if (el !== top && !(top.hasAttribute("data-beside-map") && el.hasAttribute("data-map-page"))) mark(el);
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
  // The keyboard opening shrinks the window: keep the field being typed in on screen,
  // even one near the bottom of a sheet or a form (the WebView doesn't always do it)
  const keepFieldInView = () => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || !el.matches("input, textarea, select, [contenteditable=true]")) return;
    requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" }));
  };
  (window.visualViewport ?? window).addEventListener("resize", keepFieldInView);
  // A field that takes focus while its sheet is still sliding up sits below the screen for a moment, and the
  // browser scrolls the phone frame (overflow: hidden, never meant to scroll) to show it: the whole app then
  // stays shifted up with a gap under the sheet. Put the frame back; the sheet's own list does the scrolling.
  document.addEventListener(
    "scroll",
    (e) => {
      const t = e.target;
      if (!(t instanceof HTMLElement) || !(t.id === "app-shell" || t.firstElementChild?.id === "app-shell" || t.id === OVERLAY_ROOT_ID)) return;
      if (t.scrollTop || t.scrollLeft) {
        t.scrollTop = 0;
        t.scrollLeft = 0;
      }
    },
    true,
  );
}

/**
 * Accessible dialog: named by its title (or its first heading), focus moves in on open,
 * Tab stays inside, the rest of the app is inert, and focus goes back to the control that
 * opened it on close. Escape (and Android Back, which sends Escape) still closes it.
 */
export function useDialog(open: boolean, backdrop: RefObject<HTMLDivElement | null>, panel: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const wrap = backdrop.current;
    const box = panel.current;
    if (!open || !wrap || !box) return;
    const active = document.activeElement;
    const opener = active && box.contains(active) ? prevFocus : active;
    const returnTo = opener instanceof HTMLElement && opener !== document.body && !box.contains(opener) ? opener : null;
    dialogStack.push(wrap);
    stackListeners.forEach((l) => l());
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
      // Focus is moved here only so screen readers start at the title: no focus box drawn round a heading
      if (target.getAttribute("tabindex") === "-1") target.style.outline = "none";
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
      stackListeners.forEach((l) => l());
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

/**
 * A choice in a sheet closes it by taking it off the page at once, while its X slides it down. This leaves a copy of it
 * behind that slides down in the same way: only a picture, which nothing can tap, find or read.
 */
function slideAway(wrap: HTMLElement, box: HTMLElement) {
  const root = document.getElementById(OVERLAY_ROOT_ID);
  if (!root?.parentElement || reducedMotion()) return;
  const ghost = wrap.cloneNode(true) as HTMLElement;
  const panel = ghost.children[Array.from(wrap.children).indexOf(box)] as HTMLElement | undefined;
  if (!panel) return;
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.dataset.leaving = "";
  for (const el of [panel, ...Array.from(ghost.querySelectorAll<HTMLElement>("[id], [role], [autofocus]"))]) for (const a of ["id", "role", "aria-modal", "aria-labelledby", "autofocus"]) el.removeAttribute(a);
  const layer = document.createElement("div");
  layer.className = "absolute inset-0 z-50 pointer-events-none overflow-hidden";
  layer.append(ghost);
  // Before the sheets' own layer, so the next sheet comes up over it
  root.before(layer);
  // A copy starts at the top of its lists
  const lists = Array.from(box.querySelectorAll<HTMLElement>("*"));
  const copies = panel.querySelectorAll<HTMLElement>("*");
  lists.forEach((el, i) => el.scrollTop && copies[i] && (copies[i].scrollTop = el.scrollTop));
  panel.style.animation = "none";
  ghost.style.animation = "none";
  const how = isMinWidth(WIDE_MIN) ? [{ opacity: 1 }, { opacity: 0 }] : [{ translate: panel.style.translate || "0 0" }, { translate: "0 100%" }];
  panel.animate(how, { duration: 200, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
  ghost.animate([{}, { backgroundColor: "transparent" }], { duration: 200, easing: "ease-out", fill: "forwards" });
  setTimeout(() => layer.remove(), 200);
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
      // A dialog in the middle of a wide window isn't dragged away: its Close button, Escape and a click outside close it
      if (isMinWidth(WIDE_MIN)) return;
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

/* ---------- Snap points (opt in with `snapPoints`) ---------- */

export type SheetSnap = "peek" | "half" | "full";
/** Each snap point's height, as a share of the screen the sheet sits in */
const SNAP_SHARE: Record<SheetSnap, number> = { peek: 0.32, half: 0.56, full: 0.92 };
const SNAP_NAME: Record<SheetSnap, string> = { peek: "small", half: "half height", full: "full height" };

/**
 * A sheet that rests at a few heights. Drag the handle or the title, or flick, and it springs to
 * the nearest one (the flick's speed carries); past the top it stretches a little, below the
 * lowest it follows the finger and closes as before. The screen behind sinks back and darkens as
 * the sheet rises. Tapping the handle (or its arrow keys) steps through the heights. A field
 * that takes focus opens the sheet to full, so the keyboard never hides it.
 */
function useSnapSheet(
  points: SheetSnap[] | undefined,
  initial: SheetSnap | undefined,
  open: boolean,
  backdrop: RefObject<HTMLDivElement | null>,
  panel: RefObject<HTMLDivElement | null>,
  onClose: () => void,
) {
  const on = !!points?.length;
  const order = useRef<SheetSnap[]>([]);
  order.current = on ? [...points!].sort((a, b) => SNAP_SHARE[a] - SNAP_SHARE[b]) : [];
  const [at, setAt] = useState<SheetSnap>(() => (on ? (initial && points!.includes(initial) ? initial : order.current[Math.min(1, order.current.length - 1)]) : "full"));
  const st = useRef({ h: 0, stop: () => {} });
  const behind = useRef<{ el: HTMLElement; css: string }[]>([]);

  const heights = () => {
    const H = backdrop.current?.clientHeight ?? 0;
    return { H, list: order.current.map((p) => Math.round(H * SNAP_SHARE[p])) };
  };
  /** Height h (and how far below the lowest point the finger has pulled it) to the screen */
  const apply = (h: number, below = 0) => {
    const box = panel.current;
    const wrap = backdrop.current;
    if (!box || !wrap) return;
    st.current.h = h;
    box.style.height = `${h}px`;
    box.style.translate = below ? `0 ${below}px` : "";
    const { list } = heights();
    const lo = list[0];
    const hi = list[list.length - 1];
    const p = Math.max(0, Math.min(1, hi > lo ? (h - lo) / (hi - lo) : 1)) * (1 - Math.min(1, below / Math.max(1, lo)));
    wrap.style.backgroundColor = `rgb(12 10 9 / ${(0.22 + 0.4 * p).toFixed(3)})`;
    if (reducedMotion()) return;
    for (const { el } of behind.current) {
      el.style.transformOrigin = "50% 0";
      el.style.transform = p > 0.001 ? `scale(${(1 - 0.06 * p).toFixed(4)}) translateY(${(12 * p).toFixed(1)}px)` : "";
      el.style.clipPath = p > 0.001 ? `inset(0 round ${(22 * p).toFixed(1)}px)` : "";
    }
  };
  const goTo = (snap: SheetSnap, v0 = 0) => {
    const i = order.current.indexOf(snap);
    if (i < 0) return;
    setAt(snap);
    st.current.stop();
    const box = panel.current;
    if (box) box.style.translate = "";
    st.current.stop = springTo(st.current.h, heights().list[i], v0, (h) => apply(h));
  };

  // Size it on open and whenever the screen changes size (rotation, the keyboard)
  useLayoutEffect(() => {
    if (!on || !open) return;
    const root = document.getElementById(OVERLAY_ROOT_ID);
    behind.current = [];
    for (let el = root?.previousElementSibling; el; el = el.previousElementSibling) if (el instanceof HTMLElement) behind.current.push({ el, css: el.style.cssText });
    const fit = () => {
      st.current.stop();
      apply(heights().list[order.current.indexOf(atRef.current)] ?? 0);
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" && backdrop.current ? new ResizeObserver(fit) : null;
    if (ro && backdrop.current) ro.observe(backdrop.current);
    const box = panel.current;
    const wrap = backdrop.current;
    return () => {
      ro?.disconnect();
      st.current.stop();
      for (const { el, css } of behind.current) el.style.cssText = css;
      behind.current = [];
      // The window was made wider while the sheet was open: nothing of the snap height stays on the dialog
      if (box?.isConnected) box.style.height = "";
      if (wrap?.isConnected) wrap.style.backgroundColor = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, open]);
  const atRef = useRef(at);
  atRef.current = at;

  const drag = useRef<{ id: number; y: number; h: number; lastY: number; lastT: number; v: number; moved: boolean; below: number } | null>(null);
  const dragProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button:not([data-snap-handle]), a, input, select, textarea, [role=switch]")) return;
      st.current.stop();
      drag.current = { id: e.pointerId, y: e.clientY, h: st.current.h, lastY: e.clientY, lastT: e.timeStamp, v: 0, moved: false, below: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const up = d.y - e.clientY;
      if (Math.abs(up) > 4) d.moved = true;
      const { H, list } = heights();
      const lo = list[0];
      const hi = list[list.length - 1];
      let h = d.h + up;
      let below = 0;
      if (h > hi) h = Math.min(H * 0.98, hi + (h - hi) * 0.25);
      else if (h < lo) {
        below = lo - h;
        h = lo;
      }
      d.below = below;
      apply(h, below);
      const dt = e.timeStamp - d.lastT;
      if (dt > 0) d.v = 0.8 * (((d.lastY - e.clientY) / dt) * 1000) + 0.2 * d.v;
      d.lastY = e.clientY;
      d.lastT = e.timeStamp;
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      drag.current = null;
      if (!d.moved) return;
      // Pulled well below the lowest point, or flicked down from it: close, as every sheet does
      if (d.below > 80 || (d.below > 24 && d.v < -600)) {
        onClose();
        return;
      }
      const { list } = heights();
      const proj = st.current.h - d.below + d.v * 0.18;
      // A hard flick down closes it only from the lowest height; from higher up it steps down
      if (d.h <= list[0] + 2 && proj < list[0] - 120 && d.v < -900) {
        onClose();
        return;
      }
      let best = 0;
      list.forEach((hh, i) => {
        if (Math.abs(hh - proj) < Math.abs(list[best] - proj)) best = i;
      });
      if (d.below) {
        // Spring the pulled-down sheet back up into place
        const box = panel.current;
        const from = d.below;
        st.current.stop = springTo(from, 0, 0, (y) => {
          if (box) box.style.translate = y > 0.5 ? `0 ${y}px` : "";
          apply(st.current.h, Math.max(0, y));
        });
        setAt(order.current[0]);
        return;
      }
      goTo(order.current[best], d.v);
    },
    onPointerCancel: () => {
      const d = drag.current;
      drag.current = null;
      if (d) goTo(atRef.current);
    },
  };

  const step = (by: 1 | -1) => {
    const i = order.current.indexOf(atRef.current);
    const next = order.current[i + by];
    if (next) goTo(next);
  };
  const handle = on ? (
    <button
      type="button"
      data-snap-handle
      aria-label={`Resize sheet, now ${SNAP_NAME[at]}`}
      onClick={() => {
        const i = order.current.indexOf(atRef.current);
        goTo(order.current[i === order.current.length - 1 ? 0 : i + 1]);
      }}
      onKeyDown={(e: ReactKeyboardEvent) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          step(e.key === "ArrowUp" ? 1 : -1);
        }
      }}
      className="relative mx-auto -mt-1.5 -mb-1 flex h-6 w-16 items-center justify-center rounded-full before:absolute before:-inset-x-2 before:-inset-y-2.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-orbit-600"
    >
      <span aria-hidden className="h-1 w-9 rounded-full bg-control/70" />
    </button>
  ) : null;

  /** A field inside took focus: open to full so the keyboard doesn't cover it */
  const onFocusIn = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!on) return;
    const t = e.target as HTMLElement;
    const full = order.current[order.current.length - 1];
    if (t.matches("input, textarea, select, [contenteditable=true]") && atRef.current !== full) goTo(full);
  };

  return { on, dragProps, handle, onFocusIn };
}

/** How long after a sheet has gone a second tap on the same spot still belongs to it, and how near counts as the same */
const DOUBLE_TAP_MS = 700;
const SAME_SPOT = 24;

/**
 * A double tap on a sheet's button: the first tap closes the sheet, and the second would land on whatever lies under
 * it ("Add to Monday" opened Photos). That second tap is dropped. Any other spot works at once.
 */
function useSwallowSecondTap(panel: RefObject<HTMLDivElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    let last: { x: number; y: number; at: number } | null = null;
    const note = (e: PointerEvent) => {
      last = panel.current?.contains(e.target as Node) ? { x: e.clientX, y: e.clientY, at: performance.now() } : null;
    };
    document.addEventListener("pointerdown", note, true);
    return () => {
      document.removeEventListener("pointerdown", note, true);
      // Closed by something else, long after the last tap in it
      if (!last || performance.now() - last.at > 2 * DOUBLE_TAP_MS) return;
      const { x, y } = last;
      const drop = (e: MouseEvent) => {
        // A click from the keyboard has no spot
        if (e.detail === 0 || Math.hypot(e.clientX - x, e.clientY - y) > SAME_SPOT) return;
        e.preventDefault();
        e.stopPropagation();
      };
      document.addEventListener("click", drop, true);
      setTimeout(() => document.removeEventListener("click", drop, true), DOUBLE_TAP_MS);
    };
  }, [open, panel]);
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
  /**
   * Opt in to snap points (long sheets: Add a stop, Import, lists). The sheet rests at these
   * heights, drags and flicks between them, stretches past the top, and the screen behind sinks
   * back as it rises. Leave it out and the sheet behaves exactly as before.
   */
  snapPoints?: SheetSnap[];
  /** Where a snap sheet opens: defaults to "half" (or the lowest point given) */
  initialSnap?: SheetSnap;
  /** Its rows are pinned on the map behind it: on a wide window it stands at the left and leaves the map clear; on a phone the map above it can be moved and tapped */
  besideMap?: boolean;
  /** A form: once something has been typed, closing asks before throwing it away */
  guard?: boolean;
  /** With `guard`: something was changed without typing (a −15 button, a switch), so closing asks too */
  dirty?: boolean;
}

export function Sheet({ open, onClose, title, children, variant = "bottom", headerExtra, footer, label, snapPoints, initialSnap, besideMap, guard, dirty = false }: SheetProps) {
  const titleId = useId();
  const typed = useRef(false);
  const [asking, setAsking] = useState(false);
  /** What had the focus when the question came up */
  const asked = useRef<HTMLElement | null>(null);
  const keepEditing = useCallback(() => {
    setAsking(false);
    const back = asked.current;
    requestAnimationFrame(() => back?.isConnected && back.focus({ preventScroll: true }));
  }, []);
  const backdrop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  /** It has slid out already: nothing is left to show leaving */
  const slid = useRef(false);
  // 768 px and up: a dialog in the middle of the window. No snap heights, no drag; it fades out where it stands.
  const wide = useMinWidth(WIDE_MIN);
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
    const fade = variant !== "drawer" && isMinWidth(WIDE_MIN);
    if (fade) {
      box.style.transition = "opacity 0.16s ease-out";
      box.style.opacity = "0";
    } else {
      box.style.transition = "translate 0.2s cubic-bezier(0.4, 0, 1, 1)";
      box.style.translate = variant === "drawer" ? "100% 0" : "0 100%";
    }
    bg.style.transition = "background-color 0.2s ease-out";
    bg.style.backgroundColor = "transparent";
    window.setTimeout(() => {
      leaving.current = false;
      slid.current = true;
      latestClose.current();
      // The owner may keep the sheet open (unsaved changes): bring it back
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!box.isConnected) return;
          slid.current = false;
          box.style.translate = "";
          box.style.opacity = "";
          bg.style.backgroundColor = "";
        }),
      );
    }, 200);
  }, [variant]);
  /** The X, a tap outside, a drag down, Escape and Android's back button all come through here. */
  const askClose = useCallback(() => {
    if (asking) keepEditing(); // a second "close" answers the question with "keep editing"
    else if (guard && (typed.current || dirty)) {
      // Dragged down: the sheet comes back up to ask
      const box = panel.current;
      if (box) {
        box.style.transition = "translate 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)";
        box.style.translate = "";
      }
      asked.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setAsking(true);
    }
    else close();
  }, [asking, guard, dirty, close, keepEditing]);
  useEscape(open, askClose);
  useDialog(open, backdrop, panel);
  useSwallowSecondTap(panel, open);
  const closeDrag = useDragToClose(panel, askClose);
  const snap = useSnapSheet(variant === "bottom" && !wide ? snapPoints : undefined, initialSnap, open, backdrop, panel, askClose);
  const dragProps = snap.on ? snap.dragProps : closeDrag;
  useLayoutEffect(() => {
    if (!open || variant === "drawer") return;
    const [wrap, box] = [backdrop.current, panel.current];
    slid.current = false;
    return () => {
      if (wrap && box && !slid.current) slideAway(wrap, box);
    };
  }, [open, variant]);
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
      <div ref={backdrop} data-beside-map={besideMap || undefined} className={cn("absolute inset-0 bg-stone-950/60 flex items-end", besideMap && "max-md:bg-transparent max-md:pointer-events-none md:bg-stone-950/15 md:!justify-start md:pl-6")} onClick={(e) => e.target === e.currentTarget && askClose()}>
        <div
          ref={panel}
          role="dialog"
          aria-modal={besideMap ? undefined : "true"}
          aria-labelledby={title != null ? titleId : undefined}
          aria-label={title == null ? label : undefined}
          onFocus={snap.on ? snap.onFocusIn : undefined}
          // React hands over what is typed in a sheet opened from this one too: a search for a stop there changes nothing here
          onInputCapture={guard ? (e) => void (panel.current?.contains(e.target as Node) && (typed.current = true)) : undefined}
          className={cn(
            "sheet-panel relative w-full bg-warmbg text-ink border-t border-line rounded-t-3xl shadow-2xl animate-sheet flex flex-col outline-none",
            besideMap && "pointer-events-auto",
            snap.on ? "max-h-[98%] will-change-[height]" : "max-h-[92%]",
            // A long sheet (one that snaps between heights on a phone) keeps one height on a wide window, so a list doesn't resize the dialog as it filters
            !!snapPoints?.length && "md:h-[44rem]",
          )}
        >
          {/* While the question below is up, the form under it can't be reached by a keyboard or a screen reader either */}
          <div inert={asking} className={cn("shrink-0 px-5 pt-3 touch-none", headerExtra ? "pb-3 border-b border-line space-y-3" : "pb-2")} {...dragProps}>
            {snap.handle ? <div className={cn(title != null && "mb-1.5")}>{snap.handle}</div> : <div className={cn("mx-auto h-1 w-9 rounded-full bg-control/70 md:hidden", title != null && "mb-2.5")} aria-hidden />}
            {title != null && (
              <div className="flex items-center justify-between gap-3">
                <h2 id={titleId} tabIndex={-1} className="t-headline text-ink min-w-0 outline-none">
                  {title}
                </h2>
                <CloseButton onClick={askClose} />
              </div>
            )}
            {headerExtra}
          </div>
          <div inert={asking} className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-2 space-y-4", footer ? "pb-4" : "pb-[max(1.25rem,var(--safe-b))]")}>{children}</div>
          {footer && <div inert={asking} className="shrink-0 px-5 pt-3 pb-[max(1.25rem,var(--safe-b))] border-t border-line/70 bg-warmbg rounded-b-none">{footer}</div>}
          {asking && (
            <div role="alertdialog" aria-labelledby={`${titleId}-ask`} aria-describedby={`${titleId}-why`} className="absolute inset-0 z-10 flex items-end rounded-t-3xl md:rounded-3xl bg-stone-950/40 animate-fade-up [animation-duration:0.15s]">
              <div className="w-full max-h-full overflow-y-auto bg-card border-t border-line rounded-t-3xl md:rounded-b-3xl px-5 pt-5 pb-[max(1.25rem,var(--safe-b))] space-y-3">
                <div>
                  <p id={`${titleId}-ask`} className="t-title text-ink">
                    {dirty ? "Discard your changes?" : "Discard what you typed?"}
                  </p>
                  <p id={`${titleId}-why`} className="t-label text-muted mt-0.5">It hasn&apos;t been saved yet.</p>
                </div>
                <div className="pp-acts pp-acts-ask">
                  <button type="button" autoFocus onClick={keepEditing} className="pp-btn pp-btn-line">
                    Keep editing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      typed.current = false;
                      setAsking(false);
                      close();
                    }}
                    className="pp-btn pp-btn-red"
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

export function CenterModal({ open, onClose, children, label, labelledBy, describedBy, alert }: { open: boolean; onClose: () => void; children: ReactNode; label?: string; labelledBy?: string; describedBy?: string; /** A question that has to be answered first */ alert?: boolean }) {
  useEscape(open, onClose);
  const backdrop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useDialog(open, backdrop, panel);
  if (!open) return null;
  return (
    <Overlay>
      <div ref={backdrop} className="absolute inset-0 bg-stone-950/70 flex items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div ref={panel} role={alert ? "alertdialog" : "dialog"} aria-modal="true" aria-label={label} aria-labelledby={labelledBy} aria-describedby={describedBy} className="w-full max-w-[350px] max-h-full flex flex-col bg-card text-ink border border-line rounded-3xl overflow-hidden shadow-2xl animate-fade-up outline-none">
          {children}
        </div>
      </div>
    </Overlay>
  );
}
