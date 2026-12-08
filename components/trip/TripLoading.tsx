"use client";

import { navigate } from "@/lib/router";
import { Icon } from "../ui/Icon";

/** The trip screen's shape while the trip (or its code) loads */
export function TripLoading() {
  return (
    <div className="flex-1 flex flex-col bg-warmbg" role="status" aria-label="Loading the trip">
      <div className="px-4 pt-2.5 pb-3 safe-top border-b border-line space-y-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate({ name: "hub" }, { replace: true })} aria-label="Back to Home" className="w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0">
            <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
          </button>
          <div className="flex-1 flex flex-col items-center gap-1.5">
            <div className="h-4 w-36 rounded-full bg-well animate-pulse" />
            <div className="h-3 w-24 rounded-full bg-well animate-pulse" />
          </div>
          <div className="w-11 h-11 shrink-0" />
        </div>
        <div className="h-7 w-24 rounded-lg bg-well animate-pulse" />
      </div>
      <div className="p-3.5 space-y-3.5">
        <div className="h-12 rounded-full bg-card border border-line animate-pulse" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[88px] rounded-2xl bg-card border border-line animate-pulse" />
        ))}
        <p className="text-center t-caption font-medium text-muted pt-1">Loading your trip…</p>
      </div>
    </div>
  );
}
