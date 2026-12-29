"use client";

import { useEffect, useState } from "react";
import type { Agency } from "@/lib/agency";
import { setHomeMode } from "@/lib/agency";
import { greetName } from "@/lib/names";
import { setOutcome } from "@/lib/onboarding";
import type { AppUser, Trip } from "@/lib/types";
import { AgencyLogo } from "../../agency/AgencyLogo";
import { SheetTitle } from "../../trip/info/rows";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { JoinCard } from "./JoinCard";
import { WaitingList } from "./Notices";

/**
 * What must be seen without scrolling, as slim buttons on the picture under the greeting: people who ask to join,
 * trips that wait for their organiser, and the way to the agency's trips. Each is there only while it applies;
 * for most people the picture has none.
 */
export function AtTop({ trips, user, waiting, agency }: { trips: Trip[]; user: AppUser; waiting: Trip[]; agency: Agency | null }) {
  const [sheet, setSheet] = useState<"asks" | "waiting" | null>(null);
  const asks = trips.filter((t) => t.ownerId === user.id).flatMap((t) => (t.joinRequests ?? []).map((request) => ({ trip: t, request })));
  // The last one answered, or let in: the sheet has nothing left to show
  const nothing = (sheet === "asks" && !asks.length) || (sheet === "waiting" && !waiting.length);
  useEffect(() => {
    if (nothing) setSheet(null);
  }, [nothing]);
  if (!asks.length && !waiting.length && !agency) return null;
  const waits = waiting.length === 1 ? `Waiting to join ${waiting[0].name}` : `Waiting to join ${waiting.length} trips`;
  return (
    <>
      <div className="hm-top">
        {asks.length > 0 && (
          <button type="button" className="hm-top-ask" onClick={() => setSheet("asks")}>
            <i aria-hidden />
            {asks.length === 1 ? (
              // A long name is shortened, never what the person wants
              <>
                <span>
                  <bdi>{greetName(asks[0].request.name)}</bdi>
                </span>
                <b>wants to join</b>
              </>
            ) : (
              <b>{asks.length} people want to join</b>
            )}
            <Icon name="chevronRight" strokeWidth={2} />
          </button>
        )}
        {(waiting.length > 0 || agency) && (
          <div>
            {waiting.length > 0 && (
              <button type="button" className={agency ? "shrink-0" : undefined} aria-label={waits} onClick={() => (waiting.length === 1 ? setOutcome({ kind: "requested", tripId: waiting[0].id }) : setSheet("waiting"))}>
                <Icon name="lock" strokeWidth={2} />
                {/* Beside the agency there is no room for the trip's name: what the button is about comes first */}
                <span>{agency ? "Waiting to join" : waits}</span>
                {!agency && <Icon name="chevronRight" strokeWidth={2} />}
              </button>
            )}
            {agency && (
              <button type="button" onClick={() => setHomeMode(user.id, "agency")} aria-label={`${agency.name}: open your agency's trips`}>
                <AgencyLogo name={agency.name} logo={agency.logo} className="w-7 h-7 rounded-lg t-caption" />
                <span>{agency.name}</span>
                <Icon name="chevronRight" strokeWidth={2} />
              </button>
            )}
          </div>
        )}
      </div>
      {sheet === "asks" && !nothing && (
        <Sheet open onClose={() => setSheet(null)} title={<SheetTitle>Who can join?</SheetTitle>}>
          <div className="hm-asks">
            {asks.map(({ trip, request }) => (
              <JoinCard key={`${trip.id}-${request.userId}`} trip={trip} request={request} />
            ))}
          </div>
        </Sheet>
      )}
      {sheet === "waiting" && !nothing && (
        <Sheet open onClose={() => setSheet(null)} title={<SheetTitle>Waiting for approval</SheetTitle>}>
          <WaitingList trips={waiting} />
        </Sheet>
      )}
    </>
  );
}
