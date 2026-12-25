"use client";

import { useEffect, useState } from "react";
import { fmtTripRange } from "@/lib/dates";
import { useInviteTrip } from "@/lib/hooks";
import { setOutcome } from "@/lib/onboarding";
import { navigate } from "@/lib/router";
import type { AppUser } from "@/lib/types";
import { Avatar, initialOf } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { actOnInvite } from "./LoginFlow";
import { buttonCls } from "../ui/Button";
import { InviteCard, isApprovalOnly, page, primaryCta } from "./parts";

/**
 * A signed-in user opened an invite (link, QR scan, or a pasted code):
 * "Join the trip" with the admin, your face and who's in. Joining draws a ring
 * round your face, ticks it, and lands you in the trip.
 */
export function JoinInviteScreen({ code, user }: { code: string; user: AppUser }) {
  const invite = useInviteTrip(code, user.id);
  const [state, setState] = useState<"idle" | "joining" | "in">("idle");
  const trip = invite.status === "found" ? invite.trip : null;
  const member = !!trip?.memberUserIds.includes(user.id);
  const pending = !!trip && !member && (trip.joinRequests ?? []).some((r) => r.userId === user.id);

  useEffect(() => {
    if (!trip || state !== "idle") return;
    if (member) {
      navigate({ name: "trip", tripId: trip.id, tab: "itinerary" }, { replace: true });
      toast(`You're already in ${trip.name}`);
    } else if (pending) {
      setOutcome({ kind: "requested", tripId: trip.id });
    }
  }, [trip, member, pending, state]);

  async function join() {
    if (!trip || state !== "idle") return;
    setState("joining");
    const started = Date.now();
    try {
      const out = await actOnInvite(trip, user);
      // Let the ring finish its lap, even on a fast connection
      await new Promise((r) => setTimeout(r, Math.max(0, 1500 - (Date.now() - started))));
      if (out.kind === "requested") return setOutcome(out);
      setState("in");
      setTimeout(() => {
        navigate({ name: "trip", tripId: trip.id, tab: "itinerary" }, { replace: true });
        toast(`You've joined ${trip.name}`);
      }, 900);
    } catch (err) {
      setState("idle");
      toastError((err as Error).message);
    }
  }

  const close = () => navigate({ name: "hub" }, { replace: true });

  if (!trip) {
    return (
      <section className={page}>
        <div className="flex-1 flex flex-col justify-between gap-5 animate-fade-up">
          <InviteCard invite={invite} />
          <button type="button" onClick={close} className={primaryCta}>
            Go to Home
          </button>
        </div>
      </section>
    );
  }

  const locked = isApprovalOnly(trip);
  const admin = trip.members.find((m) => m.role === "owner");
  const inTrip = trip.members.filter((m) => m.userId);

  return (
    <section className={cn("jn-screen", state !== "idle" && "jn-going", state === "in" && "jn-in")}>
      <button type="button" onClick={close} aria-label="Close" className="iv-close" disabled={state !== "idle"}>
        <Icon name="x" className="w-[18px] h-[18px]" strokeWidth={2.4} />
      </button>
      <p className="jn-lead">Join the trip</p>
      <svg className="jn-mark" viewBox="0 0 40 40" aria-hidden>
        <path d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" fill="none" stroke="#E9C46A" strokeWidth="3.84" strokeLinecap="round" />
        <circle cx="20" cy="20" r="10.17" fill="#E9C46A" />
        <circle cx="29.04" cy="4.34" r="3.39" fill="#1F3A68" />
      </svg>
      <h1 className="jn-name">{trip.name}</h1>
      {admin && (
        <p className="jn-admin">
          <Avatar member={admin} className="w-6 h-6 t-caption" />
          {admin.name}
          <em>ADMIN</em>
        </p>
      )}

      <div className="jn-you" aria-hidden>
        <span className="jn-av">{initialOf(user.name)}</span>
        <svg viewBox="0 0 132 132">
          <circle cx="66" cy="66" r="62" />
        </svg>
        <span className="jn-tick">
          <svg viewBox="0 0 24 24">
            <path d="M6 12.5l4 4 8-9" />
          </svg>
        </span>
      </div>

      <div className="jn-stats">
        <div>
          <small>{inTrip.length === 1 ? "1 member" : `${inTrip.length} members`}</small>
          <span className="flex mt-1">
            {inTrip.slice(0, 5).map((m) => (
              <Avatar key={m.id} member={m} className="w-7 h-7 t-caption -ml-1.5 first:ml-0 ring-2 ring-well" />
            ))}
          </span>
        </div>
        <div>
          <small>Dates</small>
          <b>{fmtTripRange(trip)}</b>
        </div>
      </div>
      {locked && state === "idle" && <p className="jn-note">{admin?.name ?? "The admin"} approves each new member. You&apos;ll see this trip on Home once they do.</p>}

      <div className="iv-foot">
        <button type="button" onClick={join} aria-disabled={state !== "idle"} className={primaryCta} aria-live="polite">
          {state === "joining" ? (
            <>
              <span className="w-[18px] h-[18px] rounded-full border-[2.5px] border-white/30 border-t-white animate-spin" />
              {locked ? "Sending request" : "Joining"}
            </>
          ) : state === "in" ? (
            "You're in"
          ) : locked ? (
            "Request to join"
          ) : (
            "Join trip"
          )}
        </button>
        <button type="button" onClick={close} disabled={state !== "idle"} className={buttonCls({ variant: "ghost", size: "md", full: true, className: cn("text-muted", state !== "idle" && "invisible") })}>
          Not now
        </button>
      </div>
    </section>
  );
}
