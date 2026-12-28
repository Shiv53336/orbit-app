"use client";

import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { activityFor } from "@/lib/activity";
import { withFaces, type FacedItem } from "@/lib/activityFaces";
import { addDays, toISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import type { Trip } from "@/lib/types";
import { ActivityFeeds, NotificationsScreen } from "../../screens/Notifications";

/**
 * Notifications for the agency, on the phone's Home and on the desk: what others did on the trips that matter now,
 * and everyone waiting to be let in on any trip, since an agency approves who joins. `page` has to be on the
 * screen: it follows the trips, and holds the notifications themselves while they are open.
 */
export function useNews(trips: Trip[], uid: string, now: Date): { unread: number; open: () => void; page: ReactNode } {
  const [activity, setActivity] = useState<FacedItem[]>([]);
  const [shown, setShown] = useState<{ seenAt: number } | null>(null);
  const seenAt = useSyncExternalStore(subscribePrefs, () => getPrefs().notifSeenAt ?? 0, () => 0);
  const feed = useMemo(() => {
    const since = toISODate(addDays(now, -30));
    const [live, upcoming, past] = (["live", "upcoming", "done"] as const).map((phase) => trips.filter((t) => tripPhase(t, now).phase === phase));
    return [...live.slice(0, 3), ...upcoming.slice(0, 2), ...past.filter((t) => tripEndISO(t) >= since).slice(0, 1)].slice(0, 5);
  }, [trips, now]);
  const items = useMemo(() => {
    const followed = new Set(feed.map((t) => t.id));
    const asking = trips.filter((t) => !followed.has(t.id) && t.joinRequests?.length).flatMap((t) => {
      const none = { expenses: [], docs: [], photos: [], bookings: [] };
      return withFaces(activityFor(t, uid, none, now.getTime()), t, none).filter((a) => a.request);
    });
    return [...activity, ...asking].sort((a, b) => b.at - a.at);
  }, [activity, feed, trips, uid, now]);
  return {
    unread: items.filter((a) => a.at > seenAt).length,
    open: () => {
      // What was new when the page opened stays marked while it's open
      setShown({ seenAt });
      setPrefs({ notifSeenAt: Date.now() });
    },
    page: (
      <>
        <ActivityFeeds trips={feed} userId={uid} onChange={setActivity} />
        {shown && <NotificationsScreen items={items} trips={trips} now={now} userId={uid} seenAt={shown.seenAt} onSeen={(at) => setShown({ seenAt: at })} onClose={() => setShown(null)} />}
      </>
    ),
  };
}
