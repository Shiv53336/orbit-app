"use client";

import { fmtTripRange } from "@/lib/dates";
import type { InviteState } from "@/lib/hooks";
import type { Trip } from "@/lib/types";
import { InvitePreview } from "../join/InvitePreview";
import { Avatar } from "../ui/Avatar";
import { buttonCls } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { TripBadgeTile } from "../ui/TripBadge";
import { cn } from "../ui/cn";

export const card = "bg-card rounded-3xl border border-line shadow-sm";
/** The strip under the phone's own clock (as .hm-cap on Home): paper that stays put, so nothing scrolls through the clock. It takes no room. (`top` counts from inside the page's padding.) */
const underClock =
  "before:content-[''] before:sticky before:top-[calc(-1*max(1rem,var(--safe-t)))] before:z-10 before:shrink-0 before:-mx-5 before:h-[var(--safe-t)] before:-mt-[max(1rem,var(--safe-t))] before:mb-[calc(max(1rem,var(--safe-t))-var(--safe-t))] before:bg-warmbg before:pointer-events-none";
export const page = `flex-1 flex flex-col overflow-y-auto no-scrollbar bg-warmbg px-5 pt-[max(1rem,var(--safe-t))] pb-[max(2rem,var(--safe-b))] ${underClock}`;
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

  if (invite.status === "signin" && invite.peek) return <InvitePreview peek={invite.peek} />;

  if (invite.status === "signin" || invite.status === "error") {
    return (
      <div className={cn(card, "p-3.5 space-y-1 animate-fade-up")}>
        <p className="t-body font-semibold text-ink">{invite.status === "signin" ? "You're invited to a trip" : "We couldn't check this invite"}</p>
        <p className="t-label text-muted">{invite.status === "signin" ? `Sign in to see it and join. Code ${invite.code}` : "Check your connection and open the link again."}</p>
      </div>
    );
  }

  if (invite.status === "missing") {
    return (
      <div className={cn(card, "p-3.5 space-y-2 animate-fade-up")}>
        <p className="t-body font-semibold text-ink">No trip for code {invite.code}</p>
        <p className="t-label text-muted">Check it with the person who invited you, or ask them to share the invite again. The link may have been reset.</p>
      </div>
    );
  }

  const trip = invite.trip;
  const locked = isApprovalOnly(trip);
  return (
    <div className={cn(card, "p-3.5 space-y-3 animate-fade-up")}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-tint text-success border border-success-line/80 t-label font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          Invited via link
        </span>
        {locked && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-50 text-gold-800 border border-gold-200 t-label font-semibold">
            <Icon name="lock" className="w-3.5 h-3.5" />
            Admin approval required
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <TripBadge trip={trip} />
        <div className="flex-1 min-w-0">
          <h2 className="t-body font-semibold text-ink line-clamp-2 break-words">{trip.name}</h2>
          <p className="t-label font-semibold text-muted mt-0.5">{fmtTripRange(trip)}</p>
          <div className="flex items-center gap-2 mt-1.5">
            <div className="flex -space-x-1">
              {trip.members.slice(0, 4).map((m) => (
                <Avatar key={m.id} member={m} ring className="w-6 h-6 t-caption ring-card" />
              ))}
            </div>
            <span className="t-label font-semibold text-muted">
              {trip.members.length} member{trip.members.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
