"use client";

import { useEffect, useState } from "react";
import { canEditPlan } from "@/lib/agency";
import { PaymentRequired } from "@/lib/billing";
import { tripPhase, tripSpan } from "@/lib/dates";
import { useMyTrips } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import { holdShared, readPendingShare, shareKind, watchShares, type SharedIn } from "@/lib/shareIn";
import { patchTripUI } from "@/lib/ui-state";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton, TripThumb } from "./paper";
import { startImportTrip } from "./screens/startImport";
import { toastError } from "./ui/Toast";
import { Icon } from "./ui/Icon";
import { Sheet } from "./ui/Sheet";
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
  const [busy, setBusy] = useState(false);

  useEffect(
    () =>
      watchShares(() => {
        void readPendingShare().then((s) => s && setItem(s));
      }),
    [],
  );

  if (!item) return null;
  const kind = shareKind(item);
  // Both a plan and a track go on the trip's days, so only on a trip whose plan this person can change
  const list = order((trips ?? []).filter((t) => canEditPlan(t, user.id)), new Date());

  function pick(t: Trip) {
    if (!item) return;
    holdShared(t.id, item);
    patchTripUI(t.id, kind === "track" ? { trackOpen: true } : { importOpen: true, day: null });
    navigate({ name: "trip", tripId: t.id, tab: "itinerary" });
    setItem(null);
  }

  /** No trip to put it in: one is made for it, as "Import a plan" on Home does */
  async function startTrip() {
    if (!item || busy) return;
    setBusy(true);
    try {
      await startImportTrip(user, (id) => holdShared(id, item));
      setItem(null);
    } catch (e) {
      toastError(e instanceof PaymentRequired ? "A new trip needs a Trip Pass or Orbit Pro. Start one on Home, then share this again." : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const title = kind === "big" ? "That file is too big" : kind === "track" ? "Add the track to which trip?" : kind === "other" ? "Orbit can't read this file" : "Import into which trip?";
  return (
    <Sheet open onClose={() => setItem(null)} title={<span className="t-headline">{title}</span>}>
      <p className="t-body text-muted -mt-1 px-1 flex items-center gap-2 min-w-0">
        <Icon name={kind === "track" ? "map" : item.file?.type.startsWith("image/") ? "image" : "file"} className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
        <span className="truncate">{item.label}</span>
      </p>
      {kind === "big" ? (
        <p className="t-body text-ink px-1">Orbit takes files up to 25 MB. Share the plan in parts, or as photos of its pages.</p>
      ) : kind !== "other" && trips === null ? (
        <p className="t-body text-muted px-1" role="status">
          Loading your trips
        </p>
      ) : kind === "other" ? (
        <p className="t-body text-ink px-1">Share a PDF, a photo, a plan&apos;s text, or a GPX or KML track.</p>
      ) : list.length ? (
        <ul className="nt-box">
          {list.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => pick(t)} className="nt-hit">
                <TripThumb trip={t} />
                <span className="nt-grow">
                  <b>{t.name}</b>
                  <small>{tripSpan(t)}</small>
                </span>
                <Icon name="chevronRight" className="w-[18px] h-[18px] text-muted shrink-0" strokeWidth={1.9} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        kind === "track" && <p className="t-body text-ink px-1">Make a trip first, then share the track to Orbit again.</p>
      )}
      {kind === "plan" && trips !== null && (
        <PaperButton tone={list.length ? undefined : "navy"} className="w-full" loading={busy} onClick={() => void startTrip()}>
          Start a new trip from it
        </PaperButton>
      )}
    </Sheet>
  );
}
