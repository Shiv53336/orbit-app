"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useOnline } from "@/lib/hooks";
import { repo } from "@/lib/repo";
import { applyRoads, fetchChain, missingChains } from "@/lib/roads";
import type { Trip } from "@/lib/types";

const RETRY_MS = 10 * 60_000;

/**
 * Fetches road routes in the background while the trip is open and online:
 * one day-chain per request, ≥ 1.2 s apart (the public router asks for ≤ 1/s).
 * Saving a chain changes the trip, which re-runs this for the next one.
 * `coming`: the days whose roads are on their way. Their guessed distances are not shown meanwhile, as they would
 * change under the reader's eyes. With no signal, or when the router has no answer, the guess is what there is.
 */
export function useRoadRoutes(trip: Trip | null | undefined): { busy: boolean; coming: ReadonlySet<number> } {
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const failed = useRef(new Map<string, number>());
  const latest = useRef(trip);
  latest.current = trip;

  const missing = trip ? missingChains(trip.days) : [];
  const chains = missing.filter((c) => Date.now() - (failed.current.get(c.key) ?? 0) > RETRY_MS);
  // One that failed before is tried again quietly
  const days = online ? [...new Set(missing.filter((c) => !failed.current.has(c.key)).map((c) => c.day))].join() : "";
  const coming = useMemo(() => new Set(days ? days.split(",").map(Number) : []), [days]);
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
        if (!ctrl.signal.aborted && t) {
          const routed = applyRoads(t.days, roads);
          await repo().updateTrip(t.id, { days: routed }, t);
          // An answer that fits none of its stops is no answer: nothing waits for it
          if (missingChains(routed).some((c) => c.key === next.key)) failed.current.set(next.key, Date.now());
        }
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

  return { busy: busy && !!next, coming };
}
