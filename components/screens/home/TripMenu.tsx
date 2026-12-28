"use client";

import type { ReactNode } from "react";
import { canEditPlan, travellers } from "@/lib/agency";
import { fmtSpan, fmtTime, tripEndISO, tripPhase } from "@/lib/dates";
import { liveStop } from "@/lib/liveStop";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { shareLabel } from "@/lib/share";
import type { AppUser, Trip } from "@/lib/types";
import { TripThumb, useTripPicture } from "../../paper";
import { copyInvite, shareInvite } from "../../trip/actions";
import { Icon, type IconName } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { CreditRow, creditFor } from "./Credits";
import { HomeIcon } from "./icons";
import { openTrip } from "./open";

function Row({ icon, label, sub, onClick }: { icon: IconName | ReactNode; label: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" className="hm-o" onClick={onClick}>
      {typeof icon === "string" ? <Icon name={icon as IconName} className="w-5 h-5 shrink-0" strokeWidth={1.9} /> : icon}
      <span>
        <b>{label}</b>
        <small>{sub}</small>
      </span>
      <Icon name="chevronRight" className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
    </button>
  );
}

function Tile({ icon, label, say, onClick }: { icon: ReactNode; label: string; say?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={say}>
      {icon}
      {label}
    </button>
  );
}

/** ⋯ on the picture: the quick things to do with a trip without opening it, and who made its photo. */
export function TripMenu({ trip, now, user, onClose, onBadge, onDates }: { trip: Trip; now: Date; user: AppUser; onClose: () => void; onBadge: () => void; onDates: () => void }) {
  const [en] = usePlanEnglish(trip);
  const owner = trip.ownerId === user.id;
  const phase = tripPhase(trip, now);
  const picture = useTripPicture(trip, phase.phase === "live" ? phase.day : undefined);
  const credit = creditFor(trip, picture);
  const tomorrow = phase.phase === "live" ? liveStop(trip, now)?.tomorrow : null;
  const days = trip.days.length;
  const planned = trip.days.filter((d) => d.stops.length).length;
  const people = travellers(trip).length;
  const span = fmtSpan(trip.startDate, tripEndISO(trip));
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="hm-head">
          <TripThumb trip={trip} />
          <span className="min-w-0">
            <b>{trip.name}</b>
            <small>
              {span}, {people === 1 ? "just you" : `${people} people`}
            </small>
          </span>
        </span>
      }
    >
      <div className="hm-tiles">
        <Tile icon={<HomeIcon name="invite" />} label={shareLabel("Invite", "Copy invite")} onClick={run(() => void shareInvite(trip))} />
        <Tile icon={<Icon name="copy" strokeWidth={1.9} />} label={trip.code} say={`Copy invite code ${trip.code}`} onClick={() => void copyInvite(trip)} />
        <Tile icon={<Icon name="video" strokeWidth={1.9} />} label="Trip video" onClick={run(() => openTrip(trip, { videoOpen: true, planView: "plan" }))} />
      </div>
      <div className="hm-rows pb-1">
        <Row icon="calendar" label="Open the plan" sub={`${planned} of ${days} ${days === 1 ? "day" : "days"} planned`} onClick={run(() => openTrip(trip))} />
        {tomorrow && phase.phase === "live" && <Row icon="clock" label="Tomorrow" sub={`${fmtTime(tomorrow.time)}, ${stopPlace(tomorrow, en)}`} onClick={run(() => openTrip(trip, { planView: "plan", day: phase.day + 1 }))} />}
        <Row icon="pencil" label="Trip info" sub={owner ? "Name, dates, people and sharing" : "Dates, places and people"} onClick={run(() => openTrip(trip, { infoOpen: true }))} />
        {owner && <Row icon="calendar" label="Change dates" sub={`${span}, ${days} ${days === 1 ? "day" : "days"}`} onClick={run(onDates)} />}
        {owner && <Row icon="image" label="Change cover" sub="Icon, colour or a photo" onClick={run(onBadge)} />}
        {canEditPlan(trip, user.id) && <Row icon={<HomeIcon name="page" />} label="Import a plan" sub="From a PDF, photo or message" onClick={run(() => openTrip(trip, { importOpen: true }))} />}
        {credit && <CreditRow credit={credit} title="Photo credit" />}
      </div>
    </Sheet>
  );
}
