"use client";

import { useSyncExternalStore } from "react";
import { pushCardHidden, pushCardNotNow } from "@/lib/pushAsk";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { PaperButton } from "../paper";
import { useAlerts } from "../screens/PhoneAlertsRow";
import { Icon } from "../ui/Icon";
import { useTripData } from "./TripContext";

/**
 * On the Plan once someone else is on the trip, for whoever said no when Orbit asked on opening: why phone alerts help.
 * "Turn on" brings Android's question up again; "Not now" hides this for a week (three times at most, lib/pushAsk.ts),
 * and the bell on Home keeps the choice.
 */
export function NotifyCard() {
  const { trip, user } = useTripData();
  const { state, turnOn } = useAlerts(user.id);
  const dismissed = useSyncExternalStore(
    subscribePrefs,
    () => pushCardHidden(getPrefs(), Date.now()),
    () => true,
  );
  const other = trip.members.find((m) => m.userId && m.userId !== user.id);
  if ((state !== "ask" && state !== "busy") || dismissed || !other) return null;
  return (
    <section aria-label="Phone alerts" className="pp-card p-4 space-y-3.5">
      <div className="flex items-center gap-3.5">
        <span className="pl-pic pl-pic-tile" aria-hidden>
          <Icon name="bell" strokeWidth={1.8} />
        </span>
        <p className="t-body font-semibold text-ink min-w-0">Know when {other.name.split(" ")[0]} runs late, adds an expense or shares photos?</p>
      </div>
      <div className="pp-acts">
        <PaperButton onClick={() => setPrefs(pushCardNotNow(getPrefs(), Date.now()))}>
          Not now
        </PaperButton>
        <PaperButton
          tone="navy"
          loading={state === "busy"}
          onClick={() => void turnOn()}
        >
          Turn on
        </PaperButton>
      </div>
    </section>
  );
}
