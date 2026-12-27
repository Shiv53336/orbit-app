"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { canManage } from "@/lib/agency";
import { newId } from "@/lib/ids";
import { ROLL_FRESH_MS } from "@/lib/people";
import { safetyStore } from "@/lib/safetyFile/cloud";
import { keepRoll } from "@/lib/safetyFile/rolls";
import { ownersOf } from "@/lib/safetyFile/signed";
import { EMPTY_SAFETY, type RollEntry, type SafetyData } from "@/lib/safetyFile/types";
import { useTripData } from "../../trip/TripContext";

/**
 * The trip's safety file as this person may see it. Every screen that asks shares one listener per trip,
 * which stops a moment after the last screen lets go (so moving between screens doesn't restart it).
 */
interface Shared {
  data: SafetyData;
  listeners: Set<() => void>;
  stop: (() => void) | null;
  closing: ReturnType<typeof setTimeout> | null;
}
const shared = new Map<string, Shared>();

function follow(key: string, tripId: string, who: { uid: string; runs: boolean }, cb: () => void): () => void {
  let s = shared.get(key);
  if (!s) {
    const made: Shared = { data: EMPTY_SAFETY, listeners: new Set(), stop: null, closing: null };
    shared.set(key, made);
    made.stop = safetyStore().watch(tripId, who, (data) => {
      made.data = data;
      made.listeners.forEach((l) => l());
    });
    s = made;
  }
  if (s.closing) clearTimeout(s.closing);
  s.closing = null;
  s.listeners.add(cb);
  const mine = s;
  return () => {
    mine.listeners.delete(cb);
    if (mine.listeners.size) return;
    mine.closing = setTimeout(() => {
      mine.stop?.();
      if (shared.get(key) === mine) shared.delete(key);
    }, 2000);
  };
}

export function useSafety(): SafetyData {
  const { trip, user } = useTripData();
  const runs = canManage(trip, user.id);
  const key = `${trip.id}|${user.id}|${runs ? 1 : 0}`;
  const subscribe = useCallback((cb: () => void) => follow(key, trip.id, { uid: user.id, runs }, cb), [key, trip.id, user.id, runs]);
  const get = useCallback(() => shared.get(key)?.data ?? EMPTY_SAFETY, [key]);
  const data = useSyncExternalStore(subscribe, get, () => EMPTY_SAFETY);
  return useMemo(() => ({ ...data, signed: ownersOf(trip.members, data.signed) }), [data, trip.members]);
}

/**
 * Keeps every roll call. The roll call screens go on saving the count being taken on the trip, as before;
 * this watches that count and, each time this phone changes it, writes it into the safety file as its own
 * entry (lib/safetyFile/rolls.ts decides whether it carries on the last entry or starts a new one).
 *
 * The one place the roll call's history is recorded. It does not change how a roll call is taken.
 */
export function useKeepRolls(data: SafetyData): void {
  const { trip, user } = useTripData();
  /** Entries this phone wrote that the store may not have handed back yet */
  const written = useRef(new Map<string, RollEntry>());
  useEffect(() => {
    const roll = trip.rollCall;
    if (!roll || roll.by !== user.id || !data.loaded || !canManage(trip, user.id)) return;
    // Only a count just taken on this phone: an old one would be written with today's list of names
    if (Date.now() - roll.at > ROLL_FRESH_MS) return;
    const known = new Map(data.rolls.map((e) => [e.id, e]));
    for (const [id, e] of written.current) if (!known.has(id) || known.get(id)!.at < e.at) known.set(id, e);
    const entry = keepRoll([...known.values()], roll, trip, newId);
    if (!entry) return;
    written.current.set(entry.id, entry);
    void safetyStore()
      .saveRoll(trip.id, entry)
      .catch(() => {
        // Not kept: forget it, so the next tap tries again
        written.current.delete(entry.id);
      });
  }, [trip, user.id, data.loaded, data.rolls]);
}
