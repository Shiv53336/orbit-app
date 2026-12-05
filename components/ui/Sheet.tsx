"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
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
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close"
      className={cn(
        "w-11 h-11 -my-1.5 -mr-1.5 rounded-full flex items-center justify-center shrink-0 transition",
        dark ? "bg-white/15 hover:bg-white/25 text-white" : "bg-well hover:bg-line text-ink",
      )}
    >
      <Icon name="x" className="w-5 h-5" strokeWidth={2.2} />
    </button>
  );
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
}

export function Sheet({ open, onClose, title, children, variant = "bottom", headerExtra, footer }: SheetProps) {
  useEscape(open, onClose);
  if (!open) return null;

  if (variant === "drawer") {
    return (
      <Overlay>
        <div
          className="absolute inset-0 bg-stone-950/55 backdrop-blur-xs flex justify-end animate-fade-up [animation-duration:0.15s]"
          onClick={(e) => e.target === e.currentTarget && onClose()}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-[86%] max-w-[340px] h-full bg-warmbg text-ink shadow-2xl p-5 safe-top flex flex-col overflow-y-auto animate-drawer"
          >
            {children}
          </div>
        </div>
      </Overlay>
    );
  }

  return (
    <Overlay>
      <div
        className="absolute inset-0 bg-stone-950/55 backdrop-blur-xs flex items-end"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div role="dialog" aria-modal="true" className="w-full bg-card text-ink border-t border-line rounded-t-[28px] shadow-2xl animate-sheet max-h-[92%] flex flex-col">
          <div className={cn("shrink-0 px-5 pt-3", headerExtra ? "pb-3 border-b border-line space-y-3" : "pb-2")}>
            <div className={cn("mx-auto h-1 w-10 rounded-full bg-line", title != null && "mb-3")} aria-hidden />
            {title != null && (
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg leading-snug font-extrabold tracking-tight text-ink min-w-0">{title}</h3>
                <CloseButton onClick={onClose} />
              </div>
            )}
            {headerExtra}
          </div>
          <div className={cn("flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-2 space-y-4", footer ? "pb-4" : "pb-[max(1.25rem,env(safe-area-inset-bottom))]")}>{children}</div>
          {footer && <div className="shrink-0 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-line bg-card rounded-b-none">{footer}</div>}
        </div>
      </div>
    </Overlay>
  );
}

export function CenterModal({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <Overlay>
      <div
        className="absolute inset-0 bg-stone-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div role="dialog" aria-modal="true" className="w-full max-w-[350px] bg-card text-ink border border-line rounded-3xl overflow-hidden shadow-2xl animate-fade-up">
          {children}
        </div>
      </div>
    </Overlay>
  );
}
