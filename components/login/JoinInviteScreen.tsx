"use client";

import { useEffect, useRef, useState } from "react";
import { useInviteTrip } from "@/lib/hooks";
import { setOutcome } from "@/lib/onboarding";
import { navigate } from "@/lib/router";
import type { AppUser } from "@/lib/types";
import { OrbitLogo } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { actOnInvite } from "./LoginFlow";
import { InviteCard, isApprovalOnly, page, primaryCta, secondaryCta } from "./parts";

/** A signed-in user opened an invite link (#join-ORB-XXXX). */
export function JoinInviteScreen({ code, user }: { code: string; user: AppUser }) {
  const invite = useInviteTrip(code, user.id);
  const [busy, setBusy] = useState(false);
  /** Set once Join is pressed here: the trip then lists this person, which isn't "already in" */
  const acted = useRef(false);
  const trip = invite.status === "found" ? invite.trip : null;
  const member = !!trip?.memberUserIds.includes(user.id);
  const pending = !!trip && !member && (trip.joinRequests ?? []).some((r) => r.userId === user.id);

  useEffect(() => {
    if (!trip || acted.current) return;
    if (member) {
      navigate({ name: "trip", tripId: trip.id, tab: "itinerary" }, { replace: true });
      toast(`You're already in ${trip.name}`);
    } else if (pending) {
      setOutcome({ kind: "requested", tripId: trip.id });
    }
  }, [trip, member, pending]);

  async function go() {
    if (!trip) return;
    acted.current = true;
    setBusy(true);
    try {
      setOutcome(await actOnInvite(trip, user));
    } catch (err) {
      acted.current = false;
      toastError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={page}>
      <div className="flex-1 flex flex-col justify-between gap-5 animate-fade-up">
        <div className="space-y-5">
          <div className="flex items-center gap-2.5 pt-2">
            <OrbitLogo size="sm" />
            <div>
              <h1 className="t-title text-ink">You&apos;re invited</h1>
              <p className="t-label font-semibold text-muted">Signed in as {user.name}</p>
            </div>
          </div>
          <InviteCard invite={invite} />
          {trip && isApprovalOnly(trip) && (
            <p className="t-label text-muted px-1">
              The admin approves each new member. You&apos;ll see this trip on Home once they do.
            </p>
          )}
        </div>
        <div className="space-y-2.5">
          {trip && !member && (
            <button type="button" disabled={busy} onClick={go} className={primaryCta}>
              {/* The trip's name is on the card above; a long one made this a two-line button */}
              {isApprovalOnly(trip) ? "Request to join" : "Join trip"}
            </button>
          )}
          <button type="button" onClick={() => navigate({ name: "hub" }, { replace: true })} className={trip ? secondaryCta : primaryCta}>
            {trip ? "Not now" : "Go to Home"}
          </button>
        </div>
      </div>
    </section>
  );
}
