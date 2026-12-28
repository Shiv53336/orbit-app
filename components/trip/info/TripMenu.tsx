"use client";

import { useState } from "react";
import { guests } from "@/lib/agency";
import { fmtSpan, tripEndISO } from "@/lib/dates";
import { initialPack, packLine } from "@/lib/tripPack/machine";
import { loadPack } from "@/lib/tripPack/records";
import { TripThumb } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { useShareLink } from "../ShareLinkCard";
import { useTripData } from "../TripContext";
import { OptRow, PersonPlus, SheetTitle } from "./rows";
import { ViewLink } from "./ViewLink";

/**
 * The menu behind the three dots on every tab of a trip: which trip this is, the four things people come for, and
 * below them Trip info, the import and the trek track. Each `on...` runs once the menu has gone.
 */
export function TripMenu({ open, onClose, onInvite, onVideo, onPack, onInfo, onImport, onTrack }: { open: boolean; onClose: () => void; onInvite: () => void; onVideo: () => void; /** Saving the trip on the phone (TripPackSheet) */ onPack: () => void; onInfo: () => void; onImport: () => void; onTrack: () => void }) {
  const { trip, canEdit, pendingRequests } = useTripData();
  const link = useShareLink(trip);
  const [sharing, setSharing] = useState(false);
  // The same count as the header and Trip info: on an agency trip, its clients
  const n = trip.agency ? guests(trip).length : trip.members.length;
  const who = trip.agency ? (n === 1 ? "traveller" : "travellers") : n === 1 ? "person" : "people";
  const pack = loadPack(trip.id)?.state ?? initialPack();
  const saved = pack.phase === "ready";
  const track = trip.days.some((d) => d.track);
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={
          <span className="in-menu-t">
            <TripThumb trip={trip} className="in-menu-pic" />
            <span>
              <b>{trip.name}</b>
              <small>
                {fmtSpan(trip.startDate, tripEndISO(trip))}, {n} {who}
              </small>
            </span>
          </span>
        }
      >
        <div className="in-quick">
          <button type="button" onClick={run(onInvite)}>
            <PersonPlus />
            Invite
          </button>
          {/* The view-only link: only the people who run the trip have one to share */}
          {link.allowed && (
            <button type="button" onClick={run(() => setSharing(true))}>
              <Icon name="share" strokeWidth={1.9} />
              Share plan
            </button>
          )}
          <button type="button" onClick={run(onVideo)}>
            <Icon name="video" strokeWidth={1.9} />
            Trip video
          </button>
          <button type="button" onClick={run(onPack)} className={saved ? "in-quick-on" : undefined}>
            <Icon name={saved ? "check" : "download"} strokeWidth={1.9} />
            {saved ? "Saved offline" : "Save offline"}
          </button>
        </div>
        <div className="in-opts">
          <OptRow
            icon="pencil"
            title="Trip info"
            sub={pendingRequests > 0 ? `${pendingRequests} ${pendingRequests === 1 ? "person wants" : "people want"} to join` : "Name, dates, people and sharing"}
            tag={pendingRequests || undefined}
            chevron
            onClick={run(onInfo)}
          />
          {canEdit && <OptRow icon="file" title="Import a plan" sub="From a PDF, photo or message" chevron onClick={run(onImport)} />}
          {(canEdit || track) && <OptRow icon="map" title={track ? "Trek track" : "Add a trek track"} sub={track ? "The line your group follows, with heights" : "A route you recorded on a trek"} chevron onClick={run(onTrack)} />}
          {/* Only while the pack is not simply off or on: paused, saving, or a part missing */}
          {!saved && pack.phase !== "idle" && <OptRow icon="wifiOff" title="Trip pack" sub={packLine(pack)} chevron onClick={run(onPack)} />}
        </div>
      </Sheet>
      <Sheet open={sharing} onClose={() => setSharing(false)} title={<SheetTitle>Share the plan</SheetTitle>}>
        <p className="in-p">Anyone with this link sees the plan, with no sign-in. They can&apos;t join or change anything.</p>
        <div className="pp-card in-sheet-box">
          <ViewLink trip={trip} />
        </div>
      </Sheet>
    </>
  );
}
