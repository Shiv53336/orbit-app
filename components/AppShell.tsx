"use client";

import type { ReactNode } from "react";
import { useMounted, useNow } from "@/lib/hooks";
import { ConfirmHost } from "./ui/Confirm";
import { OVERLAY_ROOT_ID } from "./ui/Sheet";
import { ToastHost } from "./ui/Toast";

function Clock() {
  const now = useNow(20_000);
  return <span>{now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: false })}</span>;
}

/** Full-screen on phones; a phone frame on desktop (same as the prototype). */
export function AppShell({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  return (
    <div className="min-h-[100dvh] bg-slate-200 md:bg-linear-to-br md:from-slate-900 md:via-indigo-950 md:to-slate-900 flex items-center justify-center md:p-6 overflow-hidden">
      <div
        id="app-shell"
        className="relative w-full h-[100dvh] md:w-[412px] md:h-[852px] md:max-h-[92vh] bg-[#F8FAFC] md:rounded-[44px] md:border-[10px] md:border-slate-950 md:shadow-2xl md:shadow-indigo-950/60 overflow-hidden flex flex-col"
      >
        <div className="hidden md:flex items-center justify-between px-6 pt-2.5 pb-1 bg-[#F8FAFC] text-[11px] font-semibold text-slate-700 select-none z-30 shrink-0">
          {mounted ? <Clock /> : <span>9:41</span>}
          <div className="w-24 h-5 bg-slate-950 rounded-full" />
          <div className="flex items-center gap-1.5">
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
              <path d="M5 12.55a11 11 0 0 1 14.08 0" />
              <path d="M1.42 9a16 16 0 0 1 21.16 0" />
              <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
              <line x1="12" y1="20" x2="12.01" y2="20" />
            </svg>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
              <rect x="2" y="7" width="18" height="10" rx="2" />
              <line x1="22" y1="11" x2="22" y2="13" />
              <rect x="4" y="9" width="12" height="6" rx="1" fill="currentColor" />
            </svg>
          </div>
        </div>

        <div className="relative flex-1 min-h-0 flex flex-col">
          {children}
          <div id={OVERLAY_ROOT_ID} className="absolute inset-0 z-50 pointer-events-none *:pointer-events-auto" />
          <ToastHost />
          <ConfirmHost />
        </div>
      </div>
    </div>
  );
}
