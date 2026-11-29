"use client";

import { fmtTripRange } from "@/lib/dates";
import type { InviteState } from "@/lib/hooks";
import { TRIP_THEME } from "@/lib/theme";
import type { Trip } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";

export const card = "bg-white dark:bg-surface rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm";
export const page = "flex-1 flex flex-col overflow-y-auto no-scrollbar bg-warmbg dark:bg-obsidian px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]";
export const primaryCta =
  "w-full py-3.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60 disabled:pointer-events-none text-white text-sm font-extrabold shadow-lg shadow-indigo-600/25 transition";
export const secondaryCta =
  "w-full py-3 rounded-2xl bg-white dark:bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition";

export function adminName(trip: Trip): string {
  return trip.members.find((m) => m.role === "owner")?.name ?? "the trip admin";
}

export function isApprovalOnly(trip: Trip): boolean {
  return (trip.joinPolicy ?? "open") === "approval";
}

/** 48×48 trip badge in the trip's colour */
export function TripBadge({ trip, className }: { trip: Trip; className?: string }) {
  return (
    <div className={cn("w-12 h-12 rounded-2xl shrink-0 flex items-center justify-center border", TRIP_THEME[trip.theme].badge, className)}>
      <Icon name="pin" className="w-6 h-6" strokeWidth={2} />
    </div>
  );
}

/** "Invited via link" banner shown on the login screen and the join screen */
export function InviteCard({ invite }: { invite: InviteState }) {
  if (invite.status === "none") return null;

  if (invite.status === "loading") {
    return <div className={cn(card, "h-[108px] animate-pulse")} />;
  }

  if (invite.status === "missing") {
    return (
      <div className={cn(card, "p-3.5 space-y-2 animate-fade-up")}>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-extrabold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Invite {invite.code}
        </span>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
          This orbit isn&apos;t on this device yet. Invites between phones start working once cloud sync is connected — until then, ask the admin to add you on their phone.
        </p>
      </div>
    );
  }

  const trip = invite.trip;
  const locked = isApprovalOnly(trip);
  return (
    <div className={cn(card, "p-3.5 space-y-3 animate-fade-up")}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-extrabold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Invited via link
        </span>
        {locked && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 text-[10px] font-extrabold">
            🔒 Admin Approval Required
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <TripBadge trip={trip} />
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{trip.name}</h2>
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{fmtTripRange(trip)}</p>
          <div className="flex items-center gap-2 mt-1.5">
            <div className="flex -space-x-1.5">
              {trip.members.slice(0, 4).map((m) => (
                <Avatar key={m.id} member={m} ring className="w-5 h-5 text-[9px]" />
              ))}
            </div>
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
              {trip.members.length} traveler{trip.members.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
