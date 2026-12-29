"use client";

import { useEffect, useMemo, useState } from "react";
import { isLeftover } from "@/lib/leftoverImport";
import { repo } from "@/lib/repo";
import { COLLECTIONS, type CollectionName, type Trip, type UserId } from "@/lib/types";
import { getTripUI, interruptedImports, patchTripUI } from "@/lib/ui-state";

/** Whether anything was ever added to a trip: an expense, a photo, a to-do. No answer in time counts as yes. */
function hasAnything(tripId: string): Promise<boolean> {
  const one = (name: CollectionName) =>
    new Promise<boolean>((resolve) => {
      let stop = () => {};
      let over = false;
      const say = (v: boolean) => {
        over = true;
        clearTimeout(timer);
        stop();
        resolve(v);
      };
      const timer = setTimeout(() => say(true), 8000);
      stop = repo().listen(tripId, name, (items) => !over && say(items.length > 0));
      if (over) stop();
    });
  return Promise.all(COLLECTIONS.map(one)).then((all) => all.some(Boolean));
}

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
      void hasAnything(id).then(async (used) => {
        // Kept: a plan imported into it later still gives it its name
        if (used) return void (here && setKeep((k) => [...k, id]));
        interruptedImports.delete(id);
        patchTripUI(id, { nameFromPlan: false, importOpen: false });
        await repo()
          .deleteTrip(id)
          .catch(() => undefined);
      });
    return () => {
      here = false;
    };
  }, [ids]);
  return useMemo(() => (trips && left.length ? trips.filter((t) => !left.includes(t)) : trips), [trips, left]);
}
