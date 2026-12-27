"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { agree as recordYes, hasAgreed, seesPositions, shareWindow, type ShareWindow } from "./consent";
import { cleanFix, pickFix, type Arrival } from "./fixes";
import { locationProvider } from "./provider";
import { beaconView, type BeaconView } from "./rollcall";
import { screen, sharerFor, type ShareState, type StartResult } from "./sharing";
import { locationStore } from "./store";
import type { Audience, Fix, LocationAccess, LocationProblem, SharedPosition } from "./types";
import type { Trip, UserId } from "../types";

/** True while the app is on screen: every hook here stops reading and listening when it isn't. */
function useOnScreen(): boolean {
  const [on, setOn] = useState(() => screen.visible());
  useEffect(() => screen.onChange(() => setOn(screen.visible())), []);
  return on;
}

export interface MyPosition {
  /** My latest reading, or null: not asked yet, not allowed, or none found */
  fix: Fix | null;
  /** Where the phone's permission stands; null until it is known */
  access: LocationAccess | null;
  problem: LocationProblem | null;
  /** From a tap on "Show where I am": the only way the phone's question is shown */
  ask: () => Promise<LocationAccess>;
}

/**
 * Use a: my own position, for a dot on my map and "how far am I". It stays on this phone: this hook
 * has no way to send it. Reads only while `enabled`, mounted and on screen, and never asks for
 * permission by itself: while `access` is "ask", show a button that calls ask().
 */
export function useMyPosition(enabled: boolean): MyPosition {
  const onScreen = useOnScreen();
  const [fix, setFix] = useState<Fix | null>(null);
  const [access, setAccess] = useState<LocationAccess | null>(null);
  const [problem, setProblem] = useState<LocationProblem | null>(null);
  const reading = enabled && onScreen;

  useEffect(() => {
    if (!reading) return;
    let ended = false;
    void locationProvider()
      .access()
      .then((a) => !ended && setAccess(a));
    return () => {
      ended = true;
    };
  }, [reading]);

  const allowed = access === "granted" || access === "rough";
  useEffect(() => {
    if (!reading || !allowed) return;
    let best: Fix | null = null;
    let arrival: Arrival | null = null;
    const stop = locationProvider().watch(
      "map",
      (raw) => {
        const now = Date.now();
        const next = cleanFix(raw, now, arrival);
        arrival = { timestamp: raw.timestamp, receivedAt: now };
        if (!next) return;
        best = pickFix(best, next);
        setFix(best);
        setProblem(null);
      },
      (e) => {
        setProblem(e.kind);
        if (e.kind === "denied") setAccess("denied");
        if (e.kind === "off") setAccess("off");
      },
    );
    return stop;
  }, [reading, allowed]);

  const ask = useCallback(async () => {
    const a = await locationProvider().ask();
    setAccess(a);
    return a;
  }, []);

  return { fix: enabled ? fix : null, access, problem, ask };
}

export interface Sharing {
  state: ShareState;
  /** Whether this person has said yes on this trip (the consent screen) */
  agreed: boolean;
  /** Today, when the trip is running; null otherwise (sharing can't start) */
  window: ShareWindow | null;
  /** Records the yes given on the consent screen */
  agree: () => void;
  /** From a tap, after the yes. May show the phone's question. */
  start: (kind?: "leader" | "bus") => Promise<StartResult>;
  stop: () => Promise<void>;
  /** From a tap on a paused marker */
  allow: () => Promise<void>;
}

/**
 * Uses b and c: sharing my position ("leader": with the people who run the trip; "group": the leader's
 * own, with everyone). Call it ONLY from a component that shows the sharing marker: while such a
 * component is on screen sharing runs, and when none is, nothing is read or sent.
 */
export function useSharing(trip: Pick<Trip, "id" | "startDate" | "days">, uid: UserId, audience: Audience): Sharing {
  const sharer = useMemo(() => sharerFor({ tripId: trip.id, uid, audience }, { provider: locationProvider(), store: locationStore() }), [trip.id, uid, audience]);
  const [state, setState] = useState<ShareState>(sharer.state);
  const [agreed, setAgreed] = useState(() => hasAgreed(uid, trip.id, audience));
  const today = shareWindow(trip, new Date());
  const window = useMemo(() => today, [today?.date, today?.until]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setState(sharer.state);
    setAgreed(hasAgreed(uid, trip.id, audience));
    const off = sharer.subscribe(setState);
    const release = sharer.hold(window);
    return () => {
      off();
      release();
    };
  }, [sharer, window, uid, trip.id, audience]);

  return {
    state,
    agreed,
    window,
    agree: useCallback(() => {
      recordYes(uid, trip.id, audience, Date.now());
      setAgreed(true);
    }, [uid, trip.id, audience]),
    start: useCallback((kind?: "leader" | "bus") => sharer.start(window, kind), [sharer, window]),
    stop: useCallback(() => sharer.stop(), [sharer]),
    allow: useCallback(() => sharer.allow(), [sharer]),
  };
}

export interface Positions {
  /** Every traveller's latest shared position that is still in its day. Feed it to rollCall(). */
  positions: SharedPosition[];
  /** The server refused the list: this phone's date and time are probably wrong */
  refused: boolean;
  /** Ends sharing for the day: deletes every traveller's stored position */
  endDay: () => Promise<void>;
}

/**
 * Use b, the leader's side. Listens only while `enabled`, on screen, and only for someone who runs the
 * trip (anyone else would be refused by the server anyway).
 */
export function usePositions(trip: Pick<Trip, "id" | "ownerId" | "agency">, uid: UserId, enabled: boolean): Positions {
  const onScreen = useOnScreen();
  const [positions, setPositions] = useState<SharedPosition[]>([]);
  const [refused, setRefused] = useState(false);
  const listening = enabled && onScreen && seesPositions(trip, uid);
  useEffect(() => {
    if (!listening) return;
    let off: (() => void) | null = null;
    let ended = false;
    void locationStore().then((store) => {
      if (ended) return;
      off = store.listenPositions(
        trip.id,
        (list) => {
          setPositions(list);
          setRefused(false);
        },
        () => setRefused(true),
      );
    });
    return () => {
      ended = true;
      off?.();
    };
  }, [listening, trip.id]);
  const endDay = useCallback(async () => (await locationStore()).clearPositions(trip.id), [trip.id]);
  return { positions: listening ? positions : [], refused, endDay };
}

/** Use c, the traveller's side: where the leader or the bus is, with its age, or null. Listens only while `enabled` and on screen. */
export function useBeacon(tripId: string, enabled: boolean, now: number, leaderName?: string): BeaconView | null {
  const onScreen = useOnScreen();
  const [beacons, setBeacons] = useState<SharedPosition[]>([]);
  const listening = enabled && onScreen;
  useEffect(() => {
    if (!listening) return;
    let off: (() => void) | null = null;
    let ended = false;
    void locationStore().then((store) => {
      if (!ended) off = store.listenBeacons(tripId, setBeacons, () => setBeacons([]));
    });
    return () => {
      ended = true;
      off?.();
    };
  }, [listening, tripId]);
  return listening ? beaconView(beacons, now, leaderName) : null;
}
