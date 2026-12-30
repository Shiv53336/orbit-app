"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ALERTS_CHANGED, alertsOffHere, alertState, askPush, type AlertState } from "@/lib/push";
import type { UserId } from "@/lib/types";
import { SwitchLine } from "../trip/info/rows";
import { toast } from "../ui/Toast";

type Shown = AlertState | "busy" | null;

/* One state for every place that shows it: the card at the top of Notifications, the switch below, Profile */
let state: Shown = null;
const listeners = new Set<() => void>();
function put(s: Shown) {
  state = s;
  listeners.forEach((l) => l());
}
const look = () => void alertState().then((s) => state !== "busy" && s !== state && put(s));

/** What Orbit says when an answer came, the same words everywhere */
const SAID: Record<"on" | "off" | "failed", string> = {
  on: "Phone alerts are on",
  off: "Phone alerts stay off. You can turn them on in your phone's settings",
  failed: "This phone couldn't be set up for alerts. Check your connection and try again",
};

/**
 * Whether this phone gets alerts, and the way to turn them on or off. null in a browser, and until the phone has
 * answered: Orbit can't know, so nothing is said. Looked at again when Orbit comes back to the front, since the
 * phone's own settings may have been changed meanwhile.
 */
export function useAlerts(userId: UserId): { state: Shown; turnOn: () => Promise<void>; turnOff: () => Promise<void> } {
  const s = useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    () => state,
    () => null,
  );
  useEffect(() => {
    look();
    const onFront = () => document.visibilityState === "visible" && look();
    document.addEventListener("visibilitychange", onFront);
    // The question that comes when Orbit opens was answered, over this screen
    window.addEventListener(ALERTS_CHANGED, look);
    return () => {
      document.removeEventListener("visibilitychange", onFront);
      window.removeEventListener(ALERTS_CHANGED, look);
    };
  }, []);
  return {
    state: s,
    async turnOn() {
      if (state === "busy") return;
      put("busy");
      const answer = await askPush(userId);
      put(answer);
      toast(SAID[answer]);
    },
    async turnOff() {
      put("paused");
      await alertsOffHere(userId);
      toast("Phone alerts are off on this phone");
    },
  };
}

/**
 * "Phone alerts" as a row in a white card (Profile, and the end of Notifications), in the look of Trip info's rows.
 * It draws nothing where there are no alerts. `card`: brings its own card, for a page where it stands alone.
 */
export function PhoneAlertsRow({ userId, card }: { userId: UserId; card?: boolean }) {
  const { state: s, turnOn, turnOff } = useAlerts(userId);
  if (!s) return null;
  // "off" too can be tapped: Android may still ask (its question was only swiped away), and if not, a note says where to go
  const row = (
    <SwitchLine
      title="Phone alerts"
      sub={
        s === "on" ? "On for this phone"
        : s === "busy" ? "Turning on…"
        : s === "failed" ? "This phone couldn't be set up. Tap to try again"
        : s === "off" ? "Off. If tapping doesn't ask, turn them on in your phone's settings, under Apps, Orbit, Notifications"
        : "Off for this phone"
      }
      checked={s === "on" || s === "busy"}
      disabled={s === "busy"}
      onChange={(on) => void (on ? turnOn() : turnOff())}
    />
  );
  return card ? <div className="in-box pp-card">{row}</div> : row;
}
