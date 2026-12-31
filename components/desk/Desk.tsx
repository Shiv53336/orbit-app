"use client";

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { agencyTrips, useAgencyState } from "@/lib/agency";
import { DESK_MIN, WIDE_MIN, shellLayout, type ShellLayout } from "@/lib/desk";
import { useAuthUser } from "@/lib/hooks";
import { useOutcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { useRoute } from "@/lib/router";
import type { Trip } from "@/lib/types";
import { agencyPart, Late } from "../late";
import { useMinWidth } from "./useMinWidth";

/** The person's trips, asked for only while the desk could be on screen (never on a phone, never signed out) */
function useTripsWhen(uid: string | null): Trip[] | null {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  useEffect(() => {
    if (!uid) {
      setTrips(null);
      return;
    }
    return repo().listenMyTrips(uid, setTrips);
  }, [uid]);
  return trips;
}

/**
 * Works out which layout the window gets (lib/desk.ts shellLayout) and tells the shell; for an agency on a
 * window 1024 px or wider it also draws the desk: the rail and the departures table. It stays mounted while
 * trips open and close beside the table, so the table keeps its place, its search and its keyboard focus.
 */
export function Desk({ onLayout }: { onLayout: (layout: ShellLayout) => void }) {
  const user = useAuthUser();
  const outcome = useOutcome();
  const route = useRoute();
  const wide = useMinWidth(WIDE_MIN);
  const deskWide = useMinWidth(DESK_MIN);
  const { agency, mode, setup } = useAgencyState(user?.id ?? "");
  // The same test the app's own router makes before it shows Home or a trip
  const inApp = !!user && !!user.profileCompletedAt && !outcome;
  const agencyHome = inApp && !!agency && mode === "agency" && !setup;
  const uid = deskWide && agencyHome && route.name !== "join" ? user.id : null;
  const all = useTripsWhen(uid);
  const trips = useMemo(() => (all && uid ? agencyTrips(all, uid) : null), [all, uid]);
  const openId = route.name === "trip" ? route.tripId : null;
  const layout = shellLayout({ wide, deskWide, inApp, route: route.name, agencyHome, agencyTrip: openId && trips ? trips.some((t) => t.id === openId) : null });
  // Before the browser paints, so the screen never shows in the wrong place first
  useLayoutEffect(() => onLayout(layout), [layout, onLayout]);

  if (!user || !agency || (layout !== "desk" && layout !== "desk-trip")) return null;
  return (
    <Late part={agencyPart} wait={() => null}>
      {({ DeskChrome }) => <DeskChrome user={user} agency={agency} trips={trips} openId={layout === "desk-trip" ? openId : null} />}
    </Late>
  );
}
