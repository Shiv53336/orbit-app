"use client";

import { useEffect, useState } from "react";
import { canEditPlan } from "@/lib/agency";
import { fmtTripRange, tripPhase } from "@/lib/dates";
import { useMyTrips } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import { holdShared, readPendingShare, shareKind, watchShares, type SharedIn } from "@/lib/shareIn";
import { patchTripUI } from "@/lib/ui-state";
import type { AppUser, Trip } from "@/lib/types";
import { Icon } from "./ui/Icon";
import { Sheet } from "./ui/Sheet";
import { TripBadgeTile } from "./ui/TripBadge";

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
    holdShared(item);
    patchTripUI(t.id, kind === "track" ? { trackOpen: true } : { importOpen: true, day: null });
    navigate({ name: "trip", tripId: t.id, tab: "itinerary" });
    setItem(null);
  }

  return (
    <Sheet open onClose={() => setItem(null)} title={kind === "track" ? "Add the track to which trip?" : kind === "other" ? "Orbit can't read this file" : "Import into which trip?"}>
      <p className="t-body text-muted -mt-1 flex items-center gap-2 min-w-0">
        <Icon name={kind === "track" ? "map" : item.file?.type.startsWith("image/") ? "image" : "file"} className="w-4 h-4 shrink-0" />
        <span className="truncate">{item.label}</span>
      </p>
      {kind === "other" ? (
        <p className="t-body text-ink">Share a PDF, a photo, a plan&apos;s text, or a GPX or KML track.</p>
      ) : list.length ? (
        <ul className="rounded-2xl border border-line bg-warmbg divide-y divide-line overflow-hidden">
          {list.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => pick(t)} className="w-full min-h-16 px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-well transition">
                <TripBadgeTile trip={t} className="w-11 h-11 rounded-xl" />
                <span className="min-w-0 flex-1">
                  <span className="block t-label font-semibold text-ink truncate">{t.name}</span>
                  <span className="block t-label text-muted">{fmtTripRange(t)}</span>
                </span>
                <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="t-body text-ink">{kind === "track" ? "Make a trip first, then share the track to Orbit again." : "Make a trip first, then share this to Orbit again. Orbit will read it into the trip's plan."}</p>
      )}
    </Sheet>
  );
}
