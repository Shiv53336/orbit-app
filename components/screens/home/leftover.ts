"use client";

import { useEffect, useMemo, useState } from "react";
import { isLeftover, removeLeftover } from "@/lib/leftoverImport";
import { repo } from "@/lib/repo";
import type { Trip, UserId } from "@/lib/types";
import { getTripUI, interruptedImports, patchTripUI } from "@/lib/ui-state";

/**
 * "Import a plan" makes its trip first and takes it away again when nothing is imported. When Orbit was closed in
 * between, that empty trip stayed on Home: it goes now, unless somebody has put something in it.
 */
export function useNoLeftovers(trips: Trip[] | null, uid: UserId): Trip[] | null {
  const [keep, setKeep] = useState<string[]>([]);
  const left = useMemo(() => (trips ?? []).filter((t) => interruptedImports.has(t.id) && getTripUI(t.id).nameFromPlan && !keep.includes(t.id) && isLeftover(t, uid)), [trips, uid, keep]);
  const ids = left.map((t) => t.id).join();
  useEffect(() => {
    let here = true;
    for (const id of ids ? ids.split(",") : [])
      void removeLeftover(repo(), id, uid).then((end) => {
        // Somebody's trip by now: it is no longer waiting for a plan. No answer (no signal): asked again the next time.
        if (end !== "unknown") {
          interruptedImports.delete(id);
          patchTripUI(id, { nameFromPlan: false, importOpen: false });
        }
        if (end !== "gone" && here) setKeep((k) => [...k, id]);
      });
    return () => {
      here = false;
    };
  }, [ids, uid]);
  return useMemo(() => (trips && left.length ? trips.filter((t) => !left.includes(t)) : trips), [trips, left]);
}
