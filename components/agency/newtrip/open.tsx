"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { agencyTrips } from "@/lib/agency";
import { sortTripsByPhase } from "@/lib/dates";
import { useMyTrips } from "@/lib/hooks";
import { useRoute } from "@/lib/router";
import type { AppUser, Trip, TripAgency } from "@/lib/types";
import { OVERLAY_ROOT_ID } from "../../ui/Sheet";
import { agencyPart, Late } from "../../late";
import type { NewTripStart } from "./NewClientTrip";

/**
 * New client trip is opened from the phone's Home, the desk, the agency's own page and a trip's Manage. It used to
 * be drawn by whichever of them opened it, so turning a tablet, which swaps Home for the desk, threw a half-filled
 * trip away. Now it stands by itself, beside the screens (components/OrbitApp.tsx), and stays until it is closed.
 */
interface Opened {
  /** Another one each time, so the page begins anew: with what was kept of a half-made trip (kept.ts), or empty */
  key: number;
  uid: string;
  stamp: TripAgency;
  /** The agency's trips as the opener had them, until they are read here */
  trips: Trip[];
  start: NewTripStart;
}

let opened: Opened | null = null;
let count = 0;
const subs = new Set<() => void>();
function set(next: Opened | null) {
  opened = next;
  subs.forEach((f) => f());
}
const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
};

export const openNewTrip = (o: Omit<Opened, "key">): void => set({ ...o, key: ++count });
const close = () => set(null);

/** Screens that appear behind the open page (the desk, when the window gets wide) take no taps and no focus either */
function useStillBehind() {
  useEffect(() => {
    const root = document.getElementById(OVERLAY_ROOT_ID);
    if (!root?.parentElement) return;
    const mine = new Set<Element>();
    const watch = new MutationObserver(() => {
      for (let el = root.previousElementSibling; el; el = el.previousElementSibling) {
        if (el.hasAttribute("inert")) continue;
        el.setAttribute("inert", "");
        mine.add(el);
      }
    });
    watch.observe(root.parentElement, { childList: true });
    return () => {
      watch.disconnect();
      mine.forEach((el) => el.removeAttribute("inert"));
    };
  }, []);
}

function Open({ user, at }: { user: AppUser; at: Opened }) {
  const all = useMyTrips(user.id);
  const trips = useMemo(() => {
    if (!all) return at.trips;
    const mine = sortTripsByPhase(agencyTrips(all, user.id), new Date());
    const from = at.trips.find((t) => t.id === at.start.copy);
    return from && !mine.some((t) => t.id === from.id) ? [from, ...mine] : mine;
  }, [all, at, user.id]);
  useStillBehind();
  return (
    <Late part={agencyPart} wait={() => null}>
      {({ NewClientTrip }) => <NewClientTrip user={user} stamp={at.stamp} trips={trips} start={at.start} onAgain={() => openNewTrip({ uid: at.uid, stamp: at.stamp, trips, start: {} })} onClose={close} />}
    </Late>
  );
}

export function NewClientTripHost({ user }: { user: AppUser }) {
  const at = useSyncExternalStore(subscribe, () => opened, () => null);
  const joining = useRoute().name === "join";
  // An invite link opened meanwhile has the screen; and nothing half-filled is on it for whoever signs in next
  useEffect(() => {
    if (joining) close();
  }, [joining]);
  useEffect(() => close, []);
  if (!at || at.uid !== user.id) return null;
  return <Open key={at.key} user={user} at={at} />;
}
