"use client";

import { tripSpan } from "@/lib/dates";
import type { InviteState } from "@/lib/hooks";
import type { Trip } from "@/lib/types";
import { InvitePreview } from "../join/InvitePreview";
import { organiserOf } from "../join/WhichTraveller";
import { PaperButton, TripThumb } from "../paper";

/** The strip under the phone's own clock (as .hm-cap on Home): paper that stays put, so nothing scrolls through the clock. It takes no room. (`top` counts from inside the page's padding.) */
const underClock =
  "before:content-[''] before:sticky before:top-[calc(-1*max(1rem,var(--safe-t)))] before:z-10 before:shrink-0 before:-mx-5 before:h-[var(--safe-t)] before:-mt-[max(1rem,var(--safe-t))] before:mb-[calc(max(1rem,var(--safe-t))-var(--safe-t))] before:bg-warmbg before:pointer-events-none";
export const page = `flex-1 flex flex-col overflow-y-auto no-scrollbar bg-warmbg px-5 pt-[max(1rem,var(--safe-t))] pb-[max(2rem,var(--safe-b))] ${underClock}`;

export function isApprovalOnly(trip: Trip): boolean {
  return (trip.joinPolicy ?? "open") === "approval";
}

/** The invite someone came with, on the pages before the join screen: sign-in, and the first profile step when there is no trip to show yet. */
export function InviteCard({ invite, onRetry }: { invite: InviteState; onRetry: () => void }) {
  if (invite.status === "none") return null;
  if (invite.status === "loading") return <div className="pp-card h-[92px] animate-pulse" />;
  if (invite.status === "signin" && invite.peek) return <InvitePreview peek={invite.peek} />;

  if (invite.status !== "found") {
    const [title, note] =
      invite.status === "signin"
        ? ["You're invited to a trip", `Sign in to see it and join. Code ${invite.code}`]
        : invite.status === "error"
          ? ["We couldn't check this invite", "Check your connection, then try again. The invite is still here."]
          : [`No trip for code ${invite.code}`, "Check it with the person who invited you, or ask them to share the invite again. The link may have been reset."];
    return (
      <div className="pp-card p-4 animate-fade-up">
        <p className="t-title text-ink [overflow-wrap:anywhere]">{title}</p>
        <p className="t-label text-muted mt-1">{note}</p>
        {invite.status === "error" && (
          <PaperButton className="mt-3" onClick={onRetry}>
            Try again
          </PaperButton>
        )}
      </div>
    );
  }

  const trip = invite.trip;
  return (
    <div className="pp-card p-3 pr-4 flex items-center gap-3 animate-fade-up">
      <TripThumb trip={trip} className="!w-16 !h-16" />
      <div className="flex-1 min-w-0">
        <p className="t-label text-muted">You&apos;re invited</p>
        <h2 className="t-title text-ink [overflow-wrap:anywhere]">{trip.name}</h2>
        <p className="t-label text-muted">{tripSpan(trip)}</p>
        {isApprovalOnly(trip) && <p className="t-label text-muted">{organiserOf(trip)} says yes to each person</p>}
      </div>
    </div>
  );
}
