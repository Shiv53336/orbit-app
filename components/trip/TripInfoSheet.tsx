"use client";

import { useState, type CSSProperties } from "react";
import { fmtSpan, tripEndISO, tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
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
import { copyInvite, resetInvite } from "./actions";
import { CoverSheet } from "./info/Cover";
import { Details } from "./info/Details";
import { JoinRequests, Travellers } from "./info/People";
import { InfoRow, PersonPlus, SheetTitle, SwitchLine } from "./info/rows";
import { ViewLink } from "./info/ViewLink";
import { InviteScreen } from "./InviteScreen";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { albumLine } from "./photos/AlbumStatus";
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
  const [credits, setCredits] = useState(false);
  const [reporting, setReporting] = useState(false);

  const owner = trip.members.find((m) => m.role === "owner");
  const runs = trip.agency?.name || (owner ? greetName(owner.name) : "The organiser");
  const asks = (trip.joinPolicy ?? "open") === "approval";
  const own = trip.badge?.kind === "photo" ? trip.badge.credit : undefined;

  async function setAsks(on: boolean) {
    try {
      await repo().updateTrip(trip.id, { joinPolicy: on ? "approval" : "open" }, trip);
      toast(on ? "You say yes to each new person now" : "The code lets anyone in now");
    } catch (e) {
      toastError(`Couldn't change that: ${(e as Error).message}`);
    }
  }

  async function end() {
    onClose();
    navigate({ name: "hub" }, { replace: true });
    try {
      if (isOwner) {
        await clearShared(trip.id, user.id);
        await repo().deleteTrip(trip.id);
        toast(`Deleted ${trip.name}`);
      } else {
        await stopSharingOn(trip.id, user.id);
        await repo().leaveTrip(trip.id, user);
        toast(`You left ${trip.name}`);
      }
    } catch (e) {
      toastError(`Couldn't ${isOwner ? "delete" : "leave"} ${trip.name}: ${(e as Error).message}`);
    }
  }

  return (
    <>
      <PaperPage
        title={trip.name}
        onClose={onClose}
        picture={picture}
        pill={isOwner ? "You run this trip" : `${runs} runs this trip`}
        heading={trip.name}
        sub={fmtSpan(trip.startDate, tripEndISO(trip))}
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
              <PaperButton icon="copy" onClick={() => void copyInvite(trip)}>
                Copy code
              </PaperButton>
            </div>
          }
        >
          <div className="pp-kick">
            <span>Invite code</span>
          </div>
          <p className="in-code" style={{ "--n": trip.code.length } as CSSProperties}>
            {trip.code}
          </p>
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

        <section aria-labelledby="in-files">
          <h2 id="in-files" className="in-head">
            Photos and files
          </h2>
          <div className="in-box pp-card">
            {!tripHasPro(trip) && <InfoRow label={trip.plan === "pro" ? "Pro has ended" : "Free trip"} title="Unlock it for the whole group" sub="More photos, AI import, HD video" onClick={() => openUnlock(trip.id, "menu")} />}
            <InfoRow label="Photos" title={albumLine(trip, photos.length)} />
            <InfoRow label="Vault" title={docs.length ? `${docs.filter((d) => d.file).length} of ${docs.length} have a file` : "Nothing kept yet"} />
          </div>
        </section>

        <button type="button" onClick={() => setEnding(true)} className="in-end pp-card">
          {isOwner ? "Delete trip" : "Leave trip"}
        </button>
        <div className="in-foot">
          {!isOwner && (
            <button type="button" onClick={() => setReporting(true)}>
              Report this trip
            </button>
          )}
          {picture.credit && (
            <button type="button" onClick={() => setCredits(true)}>
              Cover photo credit
            </button>
          )}
          {!picture.credit && own && (
            <a href={own.url} target="_blank" rel="noopener noreferrer">
              Cover photo. {own.text}
            </a>
          )}
        </div>
      </PaperPage>

      {cover && <CoverSheet onClose={() => setCover(false)} />}
      {inviting && <InviteScreen trip={trip} onClose={() => setInviting(false)} />}
      {credits && picture.credit && <PhotoCreditsSheet photos={[picture.credit]} onClose={() => setCredits(false)} />}
      {reporting && <ReportSheet target={{ kind: "trip", tripId: trip.id, targetId: "", targetUserId: owner?.userId ?? null, targetName: owner?.name, summary: trip.name, title: "Report this trip" }} onClose={() => setReporting(false)} />}
      <Sheet open={ending} onClose={() => setEnding(false)} title={<SheetTitle>{isOwner ? "Delete this trip?" : "Leave this trip?"}</SheetTitle>}>
        <p className="in-ask-p">
          {isOwner
            ? `The plan, ${count(photos.length, "photo")}, ${count(expenses.length, "expense")} and ${count(docs.length, "Vault paper")} go away for everyone on the trip. It can't be undone.`
            : "You won't see the plan or photos any more, until someone shares the invite code with you again. What you paid stays in the trip's expenses."}
        </p>
        <div className="pp-acts">
          <PaperButton onClick={() => setEnding(false)}>{isOwner ? "Keep it" : "Stay"}</PaperButton>
          <PaperButton onClick={() => void end()} className="in-btn-red">
            {isOwner ? "Delete trip" : "Leave trip"}
          </PaperButton>
        </div>
      </Sheet>
    </>
  );
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
