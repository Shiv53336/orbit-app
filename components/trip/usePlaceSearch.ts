"use client";

import { useEffect, useRef, useState } from "react";
import { cachedPlaces, searchPlaces, type PlaceHit } from "@/lib/geo";
import type { LatLng } from "@/lib/types";
import { sameName, wellKnownFirst } from "@/lib/whichPlace";

/** More rows than this are no help on a phone */
const MAX_HITS = 6;
const shown = (text: string, found: PlaceHit[]) => wellKnownFirst(text, found).slice(0, MAX_HITS);

export interface PlaceSearch {
  hits: PlaceHit[];
  /** They are the answer for what is typed now. Until then there may be some of the text before, which say nothing about it */
  answered: boolean;
  searching: boolean;
  /** Taking long (slow network): offer adding the place by name meanwhile */
  slow: boolean;
  /** The search itself broke off: that says nothing about whether the place is on the map */
  failed: boolean;
  retry: () => void;
  /** Offer to add what was typed as it is: offline, slow, or not on the map under exactly that name */
  byName: boolean;
}

/**
 * Finds towns, regions and countries while somebody types (New trip, and the places in Trip info). Nothing is
 * searched offline: there a place is added by its name, and its photo and pin come later.
 */
export function usePlaceSearch(q: string, near: LatLng | null, online: boolean): PlaceSearch {
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searched, setSearched] = useState("");
  const [searching, setSearching] = useState(false);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const text = q.trim();
    setSlow(false);
    setFailed(false);
    if (!online || text.length < 2) {
      setHits([]);
      setSearched("");
      setSearching(false);
      return;
    }
    // Already looked up this session: show it at once
    const known = cachedPlaces(text, near, { towns: true });
    if (known) {
      setHits(shown(text, known));
      setSearched(text);
      setSearching(false);
      return;
    }
    // While the new answer is on its way, keep the earlier ones that still match what's typed
    const lower = text.toLowerCase();
    setHits((prev) => prev.filter((h) => h.label.toLowerCase().includes(lower)));
    setSearching(true);
    const ctrl = new AbortController();
    const slowTimer = setTimeout(() => setSlow(true), 3000);
    const t = setTimeout(() => {
      searchPlaces(text, near, ctrl.signal, { towns: true })
        .then((res) => {
          if (!ctrl.signal.aborted) setHits(shown(text, res));
        })
        .catch(() => {
          if (ctrl.signal.aborted) return;
          setHits([]);
          setFailed(true);
        })
        .finally(() => {
          if (ctrl.signal.aborted) return;
          setSearched(text);
          setSearching(false);
          clearTimeout(slowTimer);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      clearTimeout(slowTimer);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, online, attempt]);

  const typed = q.trim();
  const exact = hits.some((h) => sameName(h.label, typed));
  return { hits, answered: online && typed.length >= 2 && !searching && !failed && searched === typed, searching: searching && typed.length >= 2, slow, failed, retry: () => setAttempt((n) => n + 1), byName: typed.length >= 2 && !exact && (!online || slow || searched === typed) };
}

/** Enter in the search box: at once, or as soon as the list for these words is there (`ready`) if nothing else is typed until then. */
export function useEnter(q: string, ready: boolean, enter: () => void): () => void {
  const pressed = useRef<string | null>(null);
  useEffect(() => {
    if (pressed.current === null || !ready) return;
    const same = pressed.current === q;
    pressed.current = null;
    if (same) enter();
  });
  return () => (ready ? enter() : void (pressed.current = q));
}

/** What the "add it by name" row says under the name, so nobody wonders where the pin is. */
export function byNameHint(online: boolean, searching: boolean, failed = false): string {
  if (!online) return "You're offline. Its photo and pin come later";
  return searching || failed ? "Add it by name now. Its pin comes later" : "Not found on the map. Add it by name";
}
