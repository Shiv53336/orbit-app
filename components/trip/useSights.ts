"use client";

import { useEffect, useState } from "react";
import { fetchSights, type Sight } from "@/lib/placePhoto";
import type { LatLng } from "@/lib/types";

/** Lists already fetched this session, so coming back to a place is instant */
const seen = new Map<string, Sight[]>();

export interface Sights {
  /** null while they are on their way */
  list: Sight[] | null;
  failed: boolean;
  retry: () => void;
}

/** Well-known places around a destination, each with a photo and its credit. `at` null: not known yet, so nothing is looked up. */
export function useSights(title: string, at: LatLng | null, online = true): Sights {
  const key = at ? `${title}@${at.lat.toFixed(2)},${at.lng.toFixed(2)}` : "";
  // The answer is kept with the place it is for: another place never shows this one's sights while its own are on the way
  const [got, setGot] = useState<{ key: string; list: Sight[] | null }>({ key: "", list: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!at || !online || seen.has(key)) return;
    const ctrl = new AbortController();
    setGot({ key: "", list: null });
    fetchSights(at, title, ctrl.signal)
      .then((list) => {
        seen.set(key, list);
        if (!ctrl.signal.aborted) setGot({ key, list });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setGot({ key, list: null });
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt, online]);

  const list = seen.get(key) ?? null;
  return { list, failed: !list && !!key && got.key === key, retry: () => setAttempt((n) => n + 1) };
}
