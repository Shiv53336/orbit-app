"use client";

import { useEffect, useState } from "react";
import { useInviteTrip } from "@/lib/hooks";
import { setOutcome } from "@/lib/onboarding";
import { navigate } from "@/lib/router";
import type { AppUser } from "@/lib/types";
import { OrbitLogo } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { actOnInvite } from "./LoginFlow";
import { InviteCard, isApprovalOnly, page, primaryCta, secondaryCta } from "./parts";

/** A signed-in user opened an invite link (#join-ORB-XXXX). */
export function JoinInviteScreen({ code, user }: { code: string; user: AppUser }) {
  const invite = useInviteTrip(code);
  const [busy, setBusy] = useState(false);
  const trip = invite.status === "found" ? invite.trip : null;
  const member = !!trip?.memberUserIds.includes(user.id);
  const pending = !!trip && !member && (trip.joinRequests ?? []).some((r) => r.userId === user.id);

  useEffect(() => {
    if (!trip) return;
    if (member) {
      navigate({ name: "trip", tripId: trip.id, tab: "itinerary" }, { replace: true });
      toast(`You're already in ${trip.name}`);
    } else if (pending) {
      setOutcome({ kind: "requested", tripId: trip.id });
    }
  }, [trip, member, pending]);

  async function go() {
    if (!trip) return;
    setBusy(true);
    try {
      setOutcome(await actOnInvite(trip, user));
    } catch (err) {
      toast((err as Error).message);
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
              <h1 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">You&apos;re invited</h1>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Signed in as {user.name}</p>
            </div>
          </div>
          <InviteCard invite={invite} />
          {trip && isApprovalOnly(trip) && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-1">
              The admin approves each new traveler. You&apos;ll see this trip in My Orbits once they do.
            </p>
          )}
        </div>
        <div className="space-y-2.5">
          {trip && !member && (
            <button type="button" disabled={busy} onClick={go} className={primaryCta}>
              {isApprovalOnly(trip) ? `Request Access to ${trip.name}` : `Join ${trip.name}`}
            </button>
          )}
          <button type="button" onClick={() => navigate({ name: "hub" }, { replace: true })} className={trip ? secondaryCta : primaryCta}>
            {trip ? "Not now" : "Go to My Orbits Hub"}
          </button>
        </div>
      </div>
    </section>
  );
}
