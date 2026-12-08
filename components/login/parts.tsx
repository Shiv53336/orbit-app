"use client";

import { fmtTripRange } from "@/lib/dates";
import type { InviteState } from "@/lib/hooks";
import type { Trip } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { buttonCls } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { TripBadgeTile } from "../ui/TripBadge";
import { cn } from "../ui/cn";

export const card = "bg-card rounded-3xl border border-line shadow-sm";
export const page = "flex-1 flex flex-col overflow-y-auto no-scrollbar bg-warmbg px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]";
export const primaryCta = buttonCls({ variant: "primary", size: "lg", full: true });
export const secondaryCta = buttonCls({ variant: "secondary", size: "md", full: true });

export function adminName(trip: Trip): string {
  return trip.members.find((m) => m.role === "owner")?.name ?? "the trip admin";
}

export function isApprovalOnly(trip: Trip): boolean {
  return (trip.joinPolicy ?? "open") === "approval";
}

/** 48×48 trip badge: the same one as on Home (its icon or photo) */
export function TripBadge({ trip, className }: { trip: Trip; className?: string }) {
  return <TripBadgeTile trip={trip} className={cn("w-12 h-12 rounded-2xl", className)} />;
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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-tint text-success border border-success-line/80 text-xs font-extrabold">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Invite {invite.code}
        </span>
        <p className="text-xs text-muted leading-snug">
          We couldn&apos;t find a trip for this code. Check it with the person who invited you, or ask them to share the invite again.
        </p>
      </div>
    );
  }

  const trip = invite.trip;
  const locked = isApprovalOnly(trip);
  return (
    <div className={cn(card, "p-3.5 space-y-3 animate-fade-up")}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-tint text-success border border-success-line/80 text-xs font-extrabold">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Invited via link
        </span>
        {locked && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-50 text-gold-800 border border-gold-200 text-xs font-extrabold">
            <Icon name="lock" className="w-3.5 h-3.5" />
            Admin approval required
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <TripBadge trip={trip} />
        <div className="flex-1 min-w-0">
          <h2 className="text-sm font-extrabold text-ink truncate">{trip.name}</h2>
          <p className="text-xs font-semibold text-muted mt-0.5">{fmtTripRange(trip)}</p>
          <div className="flex items-center gap-2 mt-1.5">
            <div className="flex -space-x-1.5">
              {trip.members.slice(0, 4).map((m) => (
                <Avatar key={m.id} member={m} ring className="w-5 h-5 text-xs" />
              ))}
            </div>
            <span className="text-xs font-bold text-muted">
              {trip.members.length} member{trip.members.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
