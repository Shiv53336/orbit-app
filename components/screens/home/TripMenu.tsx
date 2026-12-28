"use client";

import { useState } from "react";
import { canEditPlan, travellers } from "@/lib/agency";
import { fmtSpan, fmtTime, tripEndISO, tripPhase } from "@/lib/dates";
import { liveStop } from "@/lib/liveStop";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { initialPack, packLine } from "@/lib/tripPack/machine";
import { loadPack } from "@/lib/tripPack/records";
import type { AppUser, Trip } from "@/lib/types";
import { TripThumb, useTripPicture } from "../../paper";
import { InviteScreen } from "../../trip/InviteScreen";
import { useShareLink } from "../../trip/ShareLinkCard";
import { OptRow, PersonPlus, SheetTitle } from "../../trip/info/rows";
import { ViewLink } from "../../trip/info/ViewLink";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { CreditRow, creditFor } from "./Credits";
import { openTrip } from "./open";

/**
 * ⋯ on a trip on Home: the menu the trip itself has on every tab (trip/info/TripMenu.tsx), made of the same parts.
 * Inviting and the view-only link work right here; what needs the trip's own screens opens the trip with it open.
 * Below them, what Home had before: tomorrow's start, the dates, the cover, and who made the photo.
 */
export function TripMenu({ trip, now, user, onClose, onCover, onDates }: { trip: Trip; now: Date; user: AppUser; onClose: () => void; onCover: () => void; onDates: () => void }) {
  const [view, setView] = useState<"menu" | "invite" | "share">("menu");
  const [en] = usePlanEnglish(trip);
  const link = useShareLink(trip);
  const owner = trip.ownerId === user.id;
  const canEdit = canEditPlan(trip, user.id);
  const asks = owner ? (trip.joinRequests ?? []).length : 0;
  const phase = tripPhase(trip, now);
  const picture = useTripPicture(trip, phase.phase === "live" ? phase.day : undefined);
  const credit = creditFor(trip, picture);
  const tomorrow = phase.phase === "live" ? liveStop(trip, now)?.tomorrow : null;
  const n = travellers(trip).length;
  const span = fmtSpan(trip.startDate, tripEndISO(trip));
  const pack = loadPack(trip.id)?.state ?? initialPack();
  const saved = pack.phase === "ready";
  const track = trip.days.some((d) => d.track);
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  if (view === "invite") return <InviteScreen trip={trip} onClose={onClose} />;
  if (view === "share")
    return (
      <Sheet open onClose={onClose} title={<SheetTitle>Share the plan</SheetTitle>}>
        <p className="in-p mb-3">Anyone with this link sees the plan, with no sign-in. They can&apos;t join or change anything.</p>
        <div className="pp-card in-sheet-box">
          <ViewLink trip={trip} />
        </div>
      </Sheet>
    );
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="in-menu-t">
          <TripThumb trip={trip} className="in-menu-pic" />
          <span>
            <b>{trip.name}</b>
            <small>
              {span}, {n} {n === 1 ? "person" : "people"}
            </small>
          </span>
        </span>
      }
    >
      <div className="in-quick">
        <button type="button" onClick={() => setView("invite")}>
          <PersonPlus />
          Invite
        </button>
        {/* The view-only link: only the people who run the trip have one to share */}
        {link.allowed && (
          <button type="button" onClick={() => setView("share")}>
            <Icon name="share" strokeWidth={1.9} />
            Share plan
          </button>
        )}
        <button type="button" onClick={run(() => openTrip(trip, { videoOpen: true }))}>
          <Icon name="video" strokeWidth={1.9} />
          Trip video
        </button>
        <button type="button" onClick={run(() => openTrip(trip, { packOpen: true }))} className={saved ? "in-quick-on" : undefined}>
          <Icon name={saved ? "check" : "download"} strokeWidth={1.9} />
          {saved ? "Saved offline" : "Save offline"}
        </button>
      </div>
      <div className="in-opts">
        <OptRow icon="pencil" title="Trip info" sub={asks ? `${asks} ${asks === 1 ? "person wants" : "people want"} to join` : owner ? "Name, dates, people and sharing" : "Dates, places and people"} tag={asks || undefined} chevron onClick={run(() => openTrip(trip, { infoOpen: true }))} />
        {canEdit && <OptRow icon="file" title="Import a plan" sub="From a PDF, photo or message" chevron onClick={run(() => openTrip(trip, { importOpen: true }))} />}
        {(canEdit || track) && <OptRow icon="map" title={track ? "Trek track" : "Add a trek track"} sub={track ? "The line your group follows, with heights" : "A route you recorded on a trek"} chevron onClick={run(() => openTrip(trip, { trackOpen: true }))} />}
        {!saved && pack.phase !== "idle" && <OptRow icon="wifiOff" title="Trip pack" sub={packLine(pack)} chevron onClick={run(() => openTrip(trip, { packOpen: true }))} />}
        {tomorrow && phase.phase === "live" && <OptRow icon="clock" title="Tomorrow" sub={`${fmtTime(tomorrow.time)}, ${stopPlace(tomorrow, en)}`} chevron onClick={run(() => openTrip(trip, { day: phase.day + 1 }))} />}
        {owner && <OptRow icon="calendar" title="Change dates" sub={`${span}, ${trip.days.length} ${trip.days.length === 1 ? "day" : "days"}`} chevron onClick={run(onDates)} />}
        {owner && <OptRow icon="image" title="Change cover" sub="The place, a photo or a drawing" chevron onClick={run(onCover)} />}
        {credit && <CreditRow credit={credit} title="Photo credit" />}
      </div>
    </Sheet>
  );
}
