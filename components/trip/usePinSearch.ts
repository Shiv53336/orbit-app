"use client";

import { useEffect, useRef, useState } from "react";
import { nearestKnownCoords } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { pendingPins, waitingPins, withPins } from "@/lib/import/latePins";
import { matchPins, type FoundPin } from "@/lib/import/pins";
import { repo } from "@/lib/repo";
import type { Trip } from "@/lib/types";

/** After a run that got no answer at all: a minute, then longer each time */
const PAUSES_MIN = [1, 2, 5, 10];
/** One run (at most 12 stops, one search after another) is given this long; what it did not reach comes next */
const RUN_MS = 120_000;
/** This many days in a row without one answer: the service or the signal is down, not one day's names */
const MISSES = 2;
/** A stop whose own search keeps breaking off is left for the next time the trip is opened */
const MAX_TRIES = 3;

export interface PinSearch {
  /** Stops Orbit is still looking for */
  left: number;
  /** looking: at work now. paused: the map service or the signal let us down, and Orbit tries again by itself. offline: no signal. */
  state: "looking" | "paused" | "offline";
}

/**
 * Looks again for the pins an import could not place (lib/import/latePins.ts): one day per run, while the
 * trip is open and online, until every stop has been tried. Saving a day's pins changes the trip, which starts the
 * next day. When nothing answers, it waits a little and goes on.
 * Pass the trip only for someone who can edit the plan. Null when there is nothing to look for.
 */
export function usePinSearch(trip: Trip | null | undefined): PinSearch | null {
  const online = useOnline();
  const tries = useRef(new Map<string, number>());
  const pauses = useRef(0);
  /** Stops of the days that got no answer, left for after the other days */
  const held = useRef(new Set<string>());
  const misses = useRef(0);
  const [paused, setPaused] = useState(false);
  const [round, setRound] = useState(0);
  const latest = useRef(trip);
  latest.current = trip;

  const open = (id: string) => (tries.current.get(id) ?? 0) < MAX_TRIES;
  const next = trip ? (pendingPins(trip.days, (id) => open(id) && !held.current.has(id)) ?? pendingPins(trip.days, open)) : null;
  const sig = next ? `${next.dayIdx}:${next.stops.map((s) => s.id).join("|")}` : "";

  // Signal again, or another trip: no reason to wait any longer
  useEffect(() => {
    pauses.current = 0;
    setPaused(false);
  }, [online, trip?.id]);

  useEffect(() => {
    if (!online || !next || !latest.current) return;
    if (paused) {
      const wait = setTimeout(() => setPaused(false), PAUSES_MIN[Math.min(pauses.current, PAUSES_MIN.length) - 1] * 60_000);
      return () => clearTimeout(wait);
    }
    const ctrl = new AbortController();
    let gone = false;
    const timer = setTimeout(async () => {
      const results = new Map<string, FoundPin | null>();
      const cap = setTimeout(() => ctrl.abort(), RUN_MS);
      try {
        await matchPins(
          next.stops.map((s) => ({ key: s.id, query: s.query, place: s.place, around: next.around })),
          nearestKnownCoords(latest.current!.days, next.dayIdx),
          // "Not found" counts only when every search could be made
          (key, coords, unsure, town) => {
            if (coords) results.set(key, { coords, ...(town ? { town } : {}) });
            else if (!unsure) results.set(key, null);
          },
          ctrl.signal,
        );
      } catch {
        /* nothing found this time */
      }
      clearTimeout(cap);
      if (gone) return;
      if (!results.size) {
        // The other days still get their turn: one search that breaks off must not hold up the whole trip
        for (const s of next.stops) held.current.add(s.id);
        const more = latest.current && pendingPins(latest.current.days, (id) => open(id) && !held.current.has(id));
        if (!more) held.current.clear();
        if (more && ++misses.current < MISSES) return setRound((n) => n + 1);
        misses.current = 0;
        pauses.current++;
        setPaused(true);
        return;
      }
      misses.current = 0;
      pauses.current = 0;
      for (const s of next.stops) if (!results.has(s.id)) tries.current.set(s.id, (tries.current.get(s.id) ?? 0) + 1);
      const t = latest.current;
      if (t) await repo().updateTrip(t.id, { days: withPins(t.days, results) }, t).catch(() => undefined);
      // The stops left may be the same ones as before
      if (!gone) setRound((n) => n + 1);
    }, 1500);
    return () => {
      gone = true;
      ctrl.abort();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, sig, paused, round]);

  const left = next && trip ? waitingPins(trip.days) : 0;
  const state = !online ? "offline" : paused ? "paused" : "looking";
  const seen = useRef<PinSearch | null>(null);
  if (!left) seen.current = null;
  else if (seen.current?.left !== left || seen.current.state !== state) seen.current = { left, state };
  return seen.current;
}
