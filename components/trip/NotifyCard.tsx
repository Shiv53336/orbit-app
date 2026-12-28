"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { askPush, pushState } from "@/lib/push";
import { pushCardHidden, pushCardNotNow } from "@/lib/pushAsk";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { useTripData } from "./TripContext";

/** True while the phone hasn't been asked about notifications yet (the Android app only). */
export function useCanAskPush(): [boolean, () => void] {
  const [can, setCan] = useState(false);
  useEffect(() => {
    let alive = true;
    void pushState().then((s) => alive && setCan(s === "ask"));
    return () => {
      alive = false;
    };
  }, []);
  return [can, () => setCan(false)];
}

/**
 * On the Plan once someone else is on the trip: why notifications help, before Android's own question.
 * Only "Turn on" brings that question up; "Not now" hides this for a week (three times at most, lib/pushAsk.ts),
 * and the bell on Home keeps the choice.
 */
export function NotifyCard() {
  const { trip, user } = useTripData();
  const [can, answered] = useCanAskPush();
  const dismissed = useSyncExternalStore(
    subscribePrefs,
    () => pushCardHidden(getPrefs(), Date.now()),
    () => true,
  );
  const other = trip.members.find((m) => m.userId && m.userId !== user.id);
  if (!can || dismissed || !other) return null;
  return (
    <section aria-label="Notifications" className="bg-card rounded-2xl border border-line shadow-xs p-4 space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0" aria-hidden>
          <Icon name="bell" className="w-5 h-5" strokeWidth={1.9} />
        </span>
        <p className="t-body text-ink min-w-0">Know when {other.name.split(" ")[0]} changes the plan or adds an expense?</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => setPrefs(pushCardNotNow(getPrefs(), Date.now()))}>
          Not now
        </Button>
        <Button
          onClick={async () => {
            const on = await askPush(user.id);
            answered();
            toast(on ? "Notifications are on" : "Notifications stay off. You can turn them on in your phone's settings");
          }}
        >
          Turn on
        </Button>
      </div>
    </section>
  );
}
