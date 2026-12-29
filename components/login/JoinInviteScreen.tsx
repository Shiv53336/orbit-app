"use client";

import { useEffect, useState } from "react";
import { useInviteTrip, useOnline } from "@/lib/hooks";
import { slotFor } from "@/lib/members";
import { setOutcome } from "@/lib/onboarding";
import { navigate } from "@/lib/router";
import type { AppUser } from "@/lib/types";
import { freeNames, organiserOf, WhichTraveller } from "../join/WhichTraveller";
import { Kick, PaperButton } from "../paper";
import { Face } from "../trip/info/rows";
import { Icon } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { JoinPage } from "./JoinPage";
import { actOnInvite } from "./LoginFlow";
import { isApprovalOnly } from "./parts";

/**
 * A signed-in person opened an invite (link, QR scan, or a pasted code): the trip with who runs it and who is in,
 * which of the names on the list they are, and one button.
 */
export function JoinInviteScreen({ code, user }: { code: string; user: AppUser }) {
  const [attempt, setAttempt] = useState(0);
  const invite = useInviteTrip(code, user.id, attempt);
  const [state, setState] = useState<"idle" | "joining" | "in">("idle");
  const trip = invite.status === "found" ? invite.trip : null;
  const member = !!trip?.memberUserIds.includes(user.id);
  const pending = !!trip && !member && (trip.joinRequests ?? []).some((r) => r.userId === user.id);
  /** The name on the list they picked; null until they do: then the one that looks like theirs */
  const [claim, setClaim] = useState<string | null>(null);

  useEffect(() => {
    if (!trip || state !== "idle") return;
    if (member) {
      navigate({ name: "trip", tripId: trip.id, tab: "itinerary" }, { replace: true });
      toast(`You're already in ${trip.name}`);
    } else if (pending) {
      setOutcome({ kind: "requested", tripId: trip.id });
    }
  }, [trip, member, pending, state]);

  // Back in signal: looked up again without a tap
  const online = useOnline();
  const failed = invite.status === "error";
  useEffect(() => {
    if (online && failed) setAttempt((n) => n + 1);
    // Only when the signal comes back, not each time it fails
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const close = () => navigate({ name: "hub" }, { replace: true });

  if (!trip) {
    const again = failed || invite.status === "loading";
    return (
      <JoinPage
        title={failed ? "We couldn't check this invite" : invite.status === "missing" ? "No trip for this code" : "Finding the trip"}
        onBack={close}
        live
        dock={
          <>
            {again && (
              <PaperButton tone="navy" loading={!failed} onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </PaperButton>
            )}
            <PaperButton tone={again ? "text" : "navy"} onClick={close}>
              Go to Home
            </PaperButton>
          </>
        }
      >
        {[
          <div key="t">
            <Kick>Invite code</Kick>
            <h2 className="pp-tk-title [overflow-wrap:anywhere]">{code}</h2>
            <p className="pp-note">
              {failed ? "Check your connection, then try again. The invite is still here." : invite.status === "missing" ? "Check it with the person who invited you, or ask them to share the invite again. The link may have been reset." : "One moment."}
            </p>
          </div>,
        ]}
      </JoinPage>
    );
  }

  const locked = isApprovalOnly(trip);
  const names = locked ? [] : freeNames(trip);
  const mine = claim ?? slotFor(names, user.name)?.id ?? (names.length ? null : "new");
  const organiser = trip.members.find((m) => m.role === "owner");
  const runs = organiserOf(trip);
  const inTrip = trip.members.filter((m) => m.userId).length;

  async function join() {
    if (!trip || state !== "idle") return;
    if (!mine) return toast("Pick your name first, or \"I'm someone new\"");
    setState("joining");
    try {
      const out = await actOnInvite(trip, user, mine === "new" ? null : mine);
      if (out.kind === "requested") return setOutcome(out);
      setState("in");
      setTimeout(() => {
        navigate({ name: "trip", tripId: trip.id, tab: "itinerary" }, { replace: true });
        toast(`You've joined ${trip.name}`);
      }, 700);
    } catch (err) {
      setState("idle");
      toastError((err as Error).message);
    }
  }

  return (
    <JoinPage
      trip={trip}
      pill="You're invited"
      onBack={state === "idle" ? close : undefined}
      dock={
        <>
          <PaperButton tone="navy" loading={state === "joining"} aria-disabled={state !== "idle"} aria-live="polite" onClick={() => void join()}>
            {state === "in" && <Icon name="check" className="w-5 h-5 shrink-0" strokeWidth={2.6} />}
            {state === "joining" ? (locked ? "Asking" : "Joining") : state === "in" ? "You're in" : locked ? "Ask to join" : "Join trip"}
          </PaperButton>
          <PaperButton tone="text" disabled={state !== "idle"} onClick={close}>
            Not now
          </PaperButton>
        </>
      }
    >
      {[
        <div key="t">
          <Kick>{trip.agency ? "Organised by" : "Organiser"}</Kick>
          <div className="mt-2.5 flex items-center gap-3">
            <Face member={{ name: runs, color: organiser?.color ?? "indigo" }} />
            <span className="min-w-0 flex-1">
              <b className="block t-title [overflow-wrap:anywhere]">{runs}</b>
              <span className="block t-label text-muted">{inTrip === 1 ? "Nobody else has joined yet" : `${inTrip} people have joined`}</span>
            </span>
          </div>
          <p className="pp-note mt-3">{locked ? `${runs} says yes to each new person. You'll see this trip on Home as soon as they do.` : "You'll see the plan, photos, expenses and tickets your group shares."}</p>
        </div>,
        names.length > 0 && <WhichTraveller key="w" trip={trip} userName={user.name} value={mine ?? ""} onChange={setClaim} disabled={state !== "idle"} />,
      ]}
    </JoinPage>
  );
}
