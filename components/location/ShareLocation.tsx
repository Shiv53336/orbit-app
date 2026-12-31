"use client";

import { useState } from "react";
import { consentText, viewerNames } from "@/lib/location/consent";
import type { SharePause, StartResult } from "@/lib/location/sharing";
import type { Audience } from "@/lib/location/types";
import { useSharing, type Sharing } from "@/lib/location/useLocation";
import { isNative } from "@/lib/native";
import type { Trip, UserId } from "@/lib/types";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";

/**
 * Location sharing, as the person sharing sees it (docs/LOCATION.md):
 *  - ShareLocationCard: the way in. Off until they say yes on the screen below.
 *  - ShareConsentSheet: what is shared, who sees it, when it stops. Shown BEFORE the phone's own question.
 *  - SharingMarker: "Sharing your location with the leader", with one tap to stop. Sharing runs only
 *    while a marker (or the card) is on screen.
 */

type Runs = Pick<Trip, "ownerId" | "agency" | "members">;
/** Who sees it: the tour leader on an agency's trip, else the friend who runs it, by name (MAP-86) */
const seesIt = (trip: Runs): string => (trip.agency ? "the leader" : viewerNames(trip));
const onText = (audience: Audience, trip: Runs): string => (audience === "leader" ? `Sharing your location with ${seesIt(trip)}` : "Showing your position to the group");

/** Why sharing could not start, in words the person can act on. Said once, under the button: no pop-ups, no repeats. */
export function startProblem(result: StartResult, native = isNative()): string | null {
  switch (result) {
    case "on":
      return null;
    case "denied":
      return native ? "Location is turned off for Orbit. To share, allow it in your phone's Settings, under Apps, Orbit, Permissions, Location." : "Location is blocked for this site. To share, allow it in your browser's site settings.";
    case "off":
      return "Your phone's location is switched off. Turn it on, then try again.";
    case "none":
      return "This device can't tell Orbit where it is.";
    case "no-position":
      return "Couldn't find where you are. Try again outdoors or near a window.";
    case "no-signal":
      return "No signal right now. Try again when you're online.";
    default:
      return "You can share your location on the days of the trip.";
  }
}

const PAUSE_TEXT: Partial<Record<SharePause, string>> = {
  permission: "Orbit isn't allowed to use your location any more.",
  "location-off": "Your phone's location is switched off.",
  "no-position": "Sharing is on, but your phone can't find where you are right now.",
  "no-signal": "Sharing is on, waiting for signal.",
};

/** The screen before the phone's permission question. Saying no closes it and nothing else happens. */
export function ShareConsentSheet({ trip, audience, busy, onYes, onClose }: { trip: Pick<Trip, "ownerId" | "agency" | "members">; audience: Audience; busy?: boolean; onYes: () => void; onClose: () => void }) {
  const t = consentText(audience, trip);
  return (
    <Sheet
      open
      onClose={onClose}
      title={t.title}
      footer={
        <div className="flex gap-2.5">
          <Button variant="secondary" size="lg" className="flex-1" onClick={onClose} disabled={busy}>
            {t.no}
          </Button>
          <Button variant="primary" size="lg" className="flex-[1.4]" onClick={onYes} loading={busy}>
            {t.yes}
          </Button>
        </div>
      }
    >
      <p className="t-body text-muted">{t.lead}</p>
      <ul className="space-y-3.5">
        {t.points.map((p) => (
          <li key={p.title} className="flex gap-3">
            <span aria-hidden className="w-9 h-9 rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center shrink-0">
              <Icon name={p.icon} className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </span>
            <span className="min-w-0">
              <span className="block t-body font-semibold text-ink">{p.title}</span>
              <span className="block t-label text-muted mt-0.5">{p.text}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="t-label text-muted">{t.next}</p>
    </Sheet>
  );
}

/** Paused, and the phone won't show its question again: where to allow it. Orbit looks again by itself on the way back. */
export function pausedForGood(native = isNative()): string {
  return native ? "To go on sharing, allow location in your phone's Settings, under Apps, Orbit, Permissions, Location." : "Location is blocked for this site. To go on sharing, allow it in your browser's site settings, then tap Try again.";
}

function MarkerBar({ trip, sharing, audience, className }: { trip: Runs; sharing: Sharing; audience: Audience; className?: string }) {
  const [stopping, setStopping] = useState(false);
  const { state } = sharing;
  const blocked = state.paused === "permission" && !!state.blocked;
  const paused = blocked ? pausedForGood() : state.paused && state.paused !== "hidden" ? PAUSE_TEXT[state.paused] : null;
  const waiting = state.paused === "permission" || state.paused === "location-off";
  // Large text: the words have the card's width, and the buttons go under them
  return (
    <div role="status" className={cn("rounded-card border px-3.5 py-2.5 flex items-center gap-3 in-data-big:flex-wrap", waiting ? "bg-gold-50 border-gold-200" : "bg-success-tint border-success-line", className)}>
      <span aria-hidden className={cn("relative w-9 h-9 rounded-full flex items-center justify-center shrink-0", waiting ? "bg-gold-400 text-ongold" : "bg-success text-white dark:text-obsidian")}>
        <Icon name="navigate" className="w-[18px] h-[18px]" strokeWidth={2.4} />
      </span>
      <span className="flex-1 min-w-0 in-data-big:basis-[calc(100%-3rem)]">
        <span className="block t-body font-semibold text-ink">{paused && waiting ? "Location sharing is paused" : onText(audience, trip)}</span>
        <span className="block t-label text-muted mt-0.5">{paused ?? (state.rough ? "Approximate only: your phone gives Orbit an area, not a point. Stops at midnight." : "Only while Orbit is open. Stops at midnight.")}</span>
      </span>
      {state.paused === "permission" && (
        <Button variant="primary" size="sm" className="min-h-12 shrink-0 in-data-big:grow" onClick={() => void sharing.allow()}>
          {blocked ? "Try again" : "Allow"}
        </Button>
      )}
      <Button
        variant="secondary"
        size="sm"
        className="min-h-12 shrink-0 in-data-big:grow"
        loading={stopping}
        aria-label={audience === "leader" ? "Stop sharing your location" : "Stop showing your position"}
        onClick={async () => {
          setStopping(true);
          await sharing.stop().finally(() => setStopping(false));
        }}
      >
        Stop
      </Button>
    </div>
  );
}

/**
 * The visible sign that sharing is on, with one tap to stop. Put it where it shows on every tab of the
 * trip. Renders nothing while sharing is off.
 */
export function SharingMarker({ trip, uid, audience = "leader", className }: { trip: Pick<Trip, "id" | "startDate" | "days" | "ownerId" | "agency" | "members">; uid: UserId; audience?: Audience; className?: string }) {
  const sharing = useSharing(trip, uid, audience);
  if (!sharing.state.on) return null;
  return <MarkerBar trip={trip} sharing={sharing} audience={audience} className={className} />;
}

const END_TEXT = { "day-over": "Location sharing ended at midnight.", "ended-by-leader": "Your leader ended location sharing for today.", refused: "Location sharing has ended." } as const;

/**
 * The way in: a card that offers sharing, opens the consent screen the first time, and turns into the
 * marker while sharing is on. `audience` "leader" is for a traveller; "group" is for someone who runs
 * the trip showing their own position (pass `kind` "bus" for a phone that stays on the bus).
 */
export function ShareLocationCard({ trip, uid, audience = "leader", kind, quiet = false, className }: { trip: Pick<Trip, "id" | "startDate" | "days" | "ownerId" | "agency" | "members">; uid: UserId; audience?: Audience; kind?: "leader" | "bus"; /** Where the trip's own marker is on screen too: show nothing while sharing is on */ quiet?: boolean; className?: string }) {
  const sharing = useSharing(trip, uid, audience);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { state } = sharing;

  async function turnOn() {
    setBusy(true);
    setProblem(null);
    try {
      const result = await sharing.start(kind);
      setProblem(startProblem(result));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }

  if (state.on) return quiet ? null : <MarkerBar trip={trip} sharing={sharing} audience={audience} className={className} />;
  const title = audience === "leader" ? `Share your location with ${seesIt(trip)}` : kind === "bus" ? "Show the group where the bus is" : "Show the group where you are";
  const text = !sharing.window ? "You can turn this on during the trip." : audience === "leader" ? "Off. You choose, and you can stop at any time." : kind === "bus" ? "Off. When it's on, everyone on this trip sees where the bus is." : "Off. When it's on, everyone on this trip sees where you are.";
  return (
    <section aria-label={title} className={cn("bg-card rounded-card border border-line shadow-xs px-3.5 py-3 space-y-2", className)}>
      <div className="flex items-center gap-3 in-data-big:flex-wrap">
        <span aria-hidden className="w-9 h-9 rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center shrink-0">
          <Icon name="navigate" className="w-[18px] h-[18px]" strokeWidth={2.2} />
        </span>
        <span className="flex-1 min-w-0 in-data-big:basis-[calc(100%-3rem)]">
          <span className="block t-body font-semibold text-ink">{title}</span>
          <span className="block t-label text-muted mt-0.5">{state.ended ? `${END_TEXT[state.ended]} You can turn it on again.` : text}</span>
        </span>
        <Button variant="secondary" size="sm" className="min-h-12 shrink-0 in-data-big:grow" disabled={!sharing.window} loading={busy && !asking} onClick={() => (sharing.agreed ? void turnOn() : setAsking(true))}>
          Turn on
        </Button>
      </div>
      {problem && (
        <p role="status" className="t-label text-muted">
          {problem}
        </p>
      )}
      {asking && (
        <ShareConsentSheet
          trip={trip}
          audience={audience}
          busy={busy}
          onClose={() => setAsking(false)}
          onYes={() => {
            sharing.agree();
            void turnOn();
          }}
        />
      )}
    </section>
  );
}
