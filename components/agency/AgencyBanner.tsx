"use client";

import { fmtAgo, isAgencyOwner, latestUpdate, UPDATE_LABEL } from "@/lib/agency";
import { useNow } from "@/lib/hooks";
import { useTripData } from "../trip/TripContext";
import { Icon } from "../ui/Icon";
import { AgencyLogo } from "./AgencyLogo";

/**
 * On a trip an agency runs: who runs it (with a Call button for travellers) and the
 * agency's latest update. Sits at the top of the Plan, the first thing a traveller opens.
 */
export function AgencyBanner() {
  const { trip, user } = useTripData();
  const now = useNow(60_000);
  const agency = trip.agency;
  if (!agency) return null;
  const mine = isAgencyOwner(trip, user.id);
  const update = latestUpdate(trip);
  const tel = agency.phone?.replace(/[^\d+]/g, "");

  return (
    <>
      <section aria-label={`Trip by ${agency.name}`} className="bg-card rounded-2xl border border-line shadow-xs p-3 flex items-center gap-3">
        <AgencyLogo name={agency.name} logo={agency.logo} className="w-10 h-10 t-label font-semibold" />
        <div className="flex-1 min-w-0">
          <p className="t-label text-muted">{mine ? "Your clients see" : "Trip by"}</p>
          <p className="t-body font-semibold text-ink truncate">{agency.name}</p>
        </div>
        {!mine && tel && (
          <a href={`tel:${tel}`} aria-label={`Call ${agency.name}`} className="min-h-9 px-3.5 rounded-full border border-orbit-200 bg-card text-orbit-700 t-label font-semibold inline-flex items-center gap-1.5 shrink-0">
            <Icon name="phone" className="w-4 h-4" strokeWidth={2} />
            Call
          </a>
        )}
      </section>
      {update && (
        <section aria-label="Latest update" className="bg-card rounded-2xl border border-line border-l-[5px] border-l-orbit-600 shadow-xs pl-3 pr-4 py-3 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="t-label font-semibold text-orbit-700 truncate">
              {UPDATE_LABEL[update.kind]} · {agency.name}
            </p>
            <span className="t-label text-muted shrink-0">{fmtAgo(update.at, now.getTime())}</span>
          </div>
          <p className="t-body text-ink whitespace-pre-line break-words">{update.text}</p>
        </section>
      )}
    </>
  );
}
