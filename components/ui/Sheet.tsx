"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

export const OVERLAY_ROOT_ID = "orbit-overlay-root";

/** Renders into the phone frame (not <body>) so overlays stay inside the device on desktop. */
export function Overlay({ children }: { children: ReactNode }) {
  const root = typeof document === "undefined" ? null : document.getElementById(OVERLAY_ROOT_ID);
  return root ? createPortal(children, root) : <>{children}</>;
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
}

export function CloseButton({ onClick, dark = false }: { onClick: () => void; dark?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close"
      className={cn(
        "w-8 h-8 rounded-full flex items-center justify-center text-sm shrink-0 transition",
        dark ? "bg-white/15 hover:bg-white/25 text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-500",
      )}
    >
      ✕
    </button>
  );
}

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  variant?: "bottom" | "drawer";
}

export function Sheet({ open, onClose, title, children, variant = "bottom" }: SheetProps) {
  useEscape(open, onClose);
  if (!open) return null;

  if (variant === "drawer") {
    return (
      <Overlay>
        <div
          className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs flex justify-end animate-fade-up [animation-duration:0.15s]"
          onClick={(e) => e.target === e.currentTarget && onClose()}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-[86%] max-w-[340px] h-full bg-[#F8FAFC] shadow-2xl p-5 safe-top flex flex-col overflow-y-auto animate-drawer"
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
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs flex items-end"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div
          role="dialog"
          aria-modal="true"
          className="w-full bg-white rounded-t-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 animate-sheet max-h-[90%] overflow-y-auto overscroll-contain"
        >
          <div className="mx-auto -mt-2 mb-1 h-1 w-10 rounded-full bg-slate-200" aria-hidden />
          {title != null && (
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-extrabold text-slate-900">{title}</h3>
              <CloseButton onClick={onClose} />
            </div>
          )}
          {children}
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
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div role="dialog" aria-modal="true" className="w-full max-w-[350px] bg-white rounded-3xl overflow-hidden shadow-2xl animate-fade-up">
          {children}
        </div>
      </div>
    </Overlay>
  );
}
