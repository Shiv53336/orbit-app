"use client";

import { useEffect, useRef, useState } from "react";
import { useOnline } from "@/lib/hooks";
import { repo } from "@/lib/repo";
import { applyRoads, fetchChain, missingChains } from "@/lib/roads";
import type { Trip } from "@/lib/types";

const RETRY_MS = 10 * 60_000;

/**
 * Fetches road routes in the background while the trip is open and online:
 * one day-chain per request, ≥ 1.2 s apart (the public router asks for ≤ 1/s).
 * Saving a chain changes the trip, which re-runs this for the next one.
 */
export function useRoadRoutes(trip: Trip | null | undefined): boolean {
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const failed = useRef(new Map<string, number>());
  const latest = useRef(trip);
  latest.current = trip;

  const chains = trip ? missingChains(trip.days).filter((c) => Date.now() - (failed.current.get(c.key) ?? 0) > RETRY_MS) : [];
  const next = chains[0];
  const sig = next?.key ?? "";

  useEffect(() => {
    if (!online || !next || !latest.current) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const roads = await fetchChain(next.stops, ctrl.signal);
        const t = latest.current;
        if (!ctrl.signal.aborted && t) await repo().updateTrip(t.id, { days: applyRoads(t.days, roads) }, t);
      } catch {
        if (!ctrl.signal.aborted) failed.current.set(next.key, Date.now());
      } finally {
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }, 1200);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
      setBusy(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, sig]);

  return busy && !!next;
}
