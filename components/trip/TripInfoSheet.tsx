"use client";

import { useState } from "react";
import { tripPhase, tripSpanYear } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { clearShared, stopSharingOn } from "@/lib/location/leaving";
import { greetName } from "@/lib/names";
import { openUnlock } from "@/lib/paywall";
import { tripHasPro } from "@/lib/plans";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import { PageAction, PaperButton, PaperPage, People, Ticket, useTripPicture } from "../paper";
import { ReportSheet } from "../safety/ReportSheet";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { resetInvite, useCopyCode } from "./actions";
import { CoverSheet } from "./info/Cover";
import { Details } from "./info/Details";
import { JoinRequests, Travellers } from "./info/People";
import { InfoRow, InviteCode, PersonPlus, SheetTitle, SwitchLine } from "./info/rows";
import { ViewLink } from "./info/ViewLink";
import { InviteScreen } from "./InviteScreen";
import { useShareLink } from "./ShareLinkCard";
import { useTripData } from "./TripContext";

/**
 * Trip info, opened from the trip's name, its people or the menu: everything about the trip that isn't the plan. The
 * invite code on a ticket, who wants to join, who is going, the name, dates and places, sharing, and leaving or
 * deleting at the end. Whoever runs the trip changes things here; everyone else sees them.
 */
export function TripInfoSheet({ onClose }: { onClose: () => void }) {
  const { trip, user, isOwner, photos, expenses, docs } = useTripData();
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const picture = useTripPicture(trip, phase.phase === "live" ? phase.day : undefined);
  const { allowed: mayShare } = useShareLink(trip);
  const [cover, setCover] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [ending, setEnding] = useState(false);
  const online = useOnline();
  const [gone, setGone] = useState<{ busy: boolean; why: string }>({ busy: false, why: "" });
  const [copying, copy] = useCopyCode(trip);
  const [reporting, setReporting] = useState(false);

  const owner = trip.members.find((m) => m.role === "owner");
  const runs = trip.agency?.name || (owner ? greetName(owner.name) : "The organiser");
  const asks = (trip.joinPolicy ?? "open") === "approval";

  async function setAsks(on: boolean) {
    try {
      await repo().updateTrip(trip.id, { joinPolicy: on ? "approval" : "open" }, trip);
      toast(on ? "You say yes to each new person now" : "The code lets anyone in now");
    } catch (e) {
      toastError(`Couldn't change that: ${(e as Error).message}`);
    }
  }

  /** Deleting and leaving need the server. Nothing happens, now or later, unless it answers; the page stays until it has. */
  async function end() {
    if (!online) return setGone({ busy: false, why: `Connect to the internet to ${isOwner ? "delete a trip" : "leave a trip"}. Nothing has changed.` });
    setGone({ busy: true, why: "" });
    try {
      if (isOwner) {
        await clearShared(trip.id, user.id);
        await repo().deleteTrip(trip.id);
      } else {
        await stopSharingOn(trip.id, user.id);
        await repo().leaveTrip(trip.id, user);
      }
      onClose();
      navigate({ name: "hub" }, { replace: true });
      toast(isOwner ? `Deleted ${trip.name}` : `You left ${trip.name}`);
    } catch (e) {
      setGone({ busy: false, why: `Couldn't ${isOwner ? "delete" : "leave"} the trip: ${(e as Error).message}` });
    }
  }
  const stay = () => {
    if (gone.busy) return;
    setEnding(false);
    setGone({ busy: false, why: "" });
  };
  // Only what is there goes away
  const goes = [photos.length && count(photos.length, "photo"), expenses.length && count(expenses.length, "expense"), docs.length && count(docs.length, "Vault paper")].filter((x): x is string => !!x);
  const all = ["The plan", ...goes];

  return (
    <>
      <PaperPage
        title={trip.name}
        onClose={onClose}
        picture={picture}
        pill={isOwner ? "You run this trip" : `${runs} runs this trip`}
        heading={trip.name}
        sub={tripSpanYear(trip, now)}
        side={<People trip={trip} />}
        action={
          isOwner ? (
            <PageAction icon="image" label="Change the cover" onClick={() => setCover(true)}>
              Cover
            </PageAction>
          ) : undefined
        }
        className="in-page"
      >
        <Ticket
          label="Invite code"
          className="in-code-top"
          stub={
            <div className="pp-acts">
              <PaperButton tone="gold" onClick={() => setInviting(true)}>
                <PersonPlus />
                Invite
              </PaperButton>
              <PaperButton icon="copy" loading={copying} onClick={copy}>
                Copy code
              </PaperButton>
            </div>
          }
        >
          <div className="pp-kick">
            <span>Invite code</span>
          </div>
          <InviteCode code={trip.code} />
          <p className="pp-note">{asks ? `${isOwner ? "You say" : `${runs} says`} yes before anyone gets in` : "Anyone with this code joins right away"}</p>
        </Ticket>

        <JoinRequests />
        <Travellers onInvite={() => setInviting(true)} />
        <Details />

        {(isOwner || mayShare) && (
          <section aria-labelledby="in-sharing">
            <h2 id="in-sharing" className="in-head">
              Sharing
            </h2>
            <div className="in-box pp-card">
              {isOwner && <SwitchLine title="I approve new people" sub={asks ? "You say yes or no each time" : "The code lets anyone in"} checked={asks} onChange={(on) => void setAsks(on)} />}
              <ViewLink trip={trip} />
              {isOwner && <InfoRow title="Get a new code" sub="The old code and link stop working" onClick={() => void resetInvite(trip)} />}
            </div>
          </section>
        )}

        {!tripHasPro(trip) && (
          <div className="in-box in-own pp-card">
            <InfoRow label={trip.plan === "pro" ? "Pro has ended" : "Free trip"} title="Unlock it for the whole group" sub="More photos, AI import, HD video" onClick={() => openUnlock(trip.id, "menu")} />
          </div>
        )}

        <button type="button" onClick={() => setEnding(true)} className="in-end pp-card">
          {isOwner ? "Delete trip" : "Leave trip"}
        </button>
        {!isOwner && (
          <div className="in-foot">
            <button type="button" onClick={() => setReporting(true)}>
              Report this trip
            </button>
          </div>
        )}
      </PaperPage>

      {cover && <CoverSheet onClose={() => setCover(false)} />}
      {inviting && <InviteScreen trip={trip} onClose={() => setInviting(false)} />}
      {reporting && <ReportSheet target={{ kind: "trip", tripId: trip.id, targetId: "", targetUserId: owner?.userId ?? null, targetName: owner?.name, summary: trip.name, title: "Report this trip" }} onClose={() => setReporting(false)} />}
      <Sheet open={ending} onClose={stay} title={<SheetTitle>{isOwner ? "Delete this trip?" : "Leave this trip?"}</SheetTitle>}>
        <p className="in-ask-p">
          {isOwner
            ? `${all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]} go` : `${all[0]} goes`} away${trip.memberUserIds.length > 1 ? " for everyone on the trip" : ""}. It can't be undone.`
            : "You won't see the plan or photos any more, until someone shares the invite code with you again. What you paid stays in the trip's expenses."}
        </p>
        {gone.why && (
          <p role="alert" className="in-err mb-3.5">
            {gone.why}
          </p>
        )}
        <div className="pp-acts">
          <PaperButton disabled={gone.busy} onClick={stay}>
            {isOwner ? "Keep it" : "Stay"}
          </PaperButton>
          <PaperButton loading={gone.busy} onClick={() => void end()} className="in-btn-red">
            {isOwner ? "Delete trip" : "Leave trip"}
          </PaperButton>
        </div>
      </Sheet>
    </>
  );
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
