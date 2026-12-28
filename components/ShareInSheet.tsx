"use client";

import { useEffect, useState } from "react";
import { canEditPlan } from "@/lib/agency";
import { fmtSpan, tripEndISO, tripPhase } from "@/lib/dates";
import { useMyTrips } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import { holdShared, readPendingShare, shareKind, watchShares, type SharedIn } from "@/lib/shareIn";
import { patchTripUI } from "@/lib/ui-state";
import type { AppUser, Trip } from "@/lib/types";
import { Icon } from "./ui/Icon";
import { Sheet } from "./ui/Sheet";
import { CreditedThumb, CreditsButton, useCredits } from "./screens/newtrip/TripCredits";
import "./screens/newtrip/newtrip.css";

/** Live and upcoming trips first (soonest first), then past ones (latest first) */
function order(trips: Trip[], now: Date): Trip[] {
  const rank = (t: Trip) => ({ live: 0, upcoming: 1, done: 2 })[tripPhase(t, now).phase] ?? 1;
  return [...trips].sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.startDate.localeCompare(a.startDate) : a.startDate.localeCompare(b.startDate)));
}

/**
 * Something was shared to Orbit from another app (Android): ask which trip it's for, then open
 * that trip's Plan with the import reading it, or its track sheet for a GPX or KML file.
 */
export function ShareInSheet({ user }: { user: AppUser }) {
  const trips = useMyTrips(user.id);
  const [item, setItem] = useState<SharedIn | null>(null);
  const [credits, onCredit] = useCredits();

  useEffect(
    () =>
      watchShares(() => {
        void readPendingShare().then((s) => s && setItem(s));
      }),
    [],
  );

  if (!item) return null;
  const kind = shareKind(item);
  // A track goes on the plan's days, so only on a trip whose plan this person can change
  const list = order((trips ?? []).filter((t) => kind !== "track" || canEditPlan(t, user.id)), new Date());

  function pick(t: Trip) {
    if (!item) return;
    holdShared(t.id, item);
    patchTripUI(t.id, kind === "track" ? { trackOpen: true } : { importOpen: true, day: null });
    navigate({ name: "trip", tripId: t.id, tab: "itinerary" });
    setItem(null);
  }

  const title = kind === "track" ? "Add the track to which trip?" : kind === "other" ? "Orbit can't read this file" : "Import into which trip?";
  return (
    <Sheet open onClose={() => setItem(null)} title={<span className="t-headline">{title}</span>}>
      <p className="t-body text-muted -mt-1 px-1 flex items-center gap-2 min-w-0">
        <Icon name={kind === "track" ? "map" : item.file?.type.startsWith("image/") ? "image" : "file"} className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
        <span className="truncate">{item.label}</span>
      </p>
      {kind === "other" ? (
        <p className="t-body text-ink px-1">Share a PDF, a photo, a plan&apos;s text, or a GPX or KML track.</p>
      ) : list.length ? (
        <ul className="nt-box">
          {list.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => pick(t)} className="nt-hit">
                <CreditedThumb trip={t} onCredit={onCredit} />
                <span className="nt-grow">
                  <b>{t.name}</b>
                  <small>{fmtSpan(t.startDate, tripEndISO(t))}</small>
                </span>
                <Icon name="chevronRight" className="w-[18px] h-[18px] text-muted shrink-0" strokeWidth={1.9} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t-body text-ink px-1">{kind === "track" ? "Make a trip first, then share the track to Orbit again." : "Make a trip first, then share this to Orbit again. Orbit will read it into the trip's plan."}</p>
      )}
      {kind !== "other" && <CreditsButton credits={credits} className="!mt-0" />}
    </Sheet>
  );
}
