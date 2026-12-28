"use client";

import { useEffect, useMemo, useState } from "react";
import { activityFor, type ActivityItem } from "@/lib/activity";
import { fmtDateTime } from "@/lib/dates";
import { useCollection } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import type { Trip, UserId } from "@/lib/types";
import { askPush } from "@/lib/push";
import { useCanAskPush } from "../trip/NotifyCard";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { JoinRequestActions } from "./JoinRequestActions";

/** Watches one trip and reports what others did in it. Renders nothing. */
function TripFeed({ trip, userId, onItems }: { trip: Trip; userId: UserId; onItems: (tripId: string, items: ActivityItem[]) => void }) {
  const expenses = useCollection(trip.id, "expenses");
  const docs = useCollection(trip.id, "docs");
  const photos = useCollection(trip.id, "photos");
  const bookings = useCollection(trip.id, "bookings");
  const moneyLog = useCollection(trip.id, "moneyLog");
  const items = useMemo(() => activityFor(trip, userId, { expenses, docs, photos, bookings, moneyLog }, Date.now()), [trip, userId, expenses, docs, photos, bookings, moneyLog]);
  useEffect(() => onItems(trip.id, items), [trip.id, items, onItems]);
  return null;
}

/** Collects activity across the trips that matter right now (live and coming up). */
export function ActivityFeeds({ trips, userId, onChange }: { trips: Trip[]; userId: UserId; onChange: (items: ActivityItem[]) => void }) {
  const [byTrip, setByTrip] = useState<Record<string, ActivityItem[]>>({});
  const [report] = useState(() => (tripId: string, items: ActivityItem[]) => setByTrip((m) => (m[tripId] === items ? m : { ...m, [tripId]: items })));
  const ids = trips.map((t) => t.id).join(",");
  useEffect(() => {
    const keep = new Set(ids.split(","));
    onChange(
      Object.entries(byTrip)
        .filter(([id]) => keep.has(id))
        .flatMap(([, items]) => items)
        .sort((a, b) => b.at - a.at),
    );
  }, [byTrip, ids, onChange]);
  return (
    <>
      {trips.map((t) => (
        <TripFeed key={t.id} trip={t} userId={userId} onItems={report} />
      ))}
    </>
  );
}

export function NotificationsSheet({ items, seenAt, userId, onClose }: { items: ActivityItem[]; seenAt: number; userId: UserId; onClose: () => void }) {
  const [canAsk, answered] = useCanAskPush();
  return (
    <Sheet open onClose={onClose} title="Notifications" snapPoints={["half", "full"]} initialSnap="half">
      {canAsk && (
        <MenuCard>
          <MenuRow
            icon="bell"
            label="Get these on your phone"
            sub="Plan changes and new expenses, as they happen"
            onClick={async () => {
              const on = await askPush(userId);
              answered();
              toast(on ? "Notifications are on" : "Notifications stay off");
            }}
          />
        </MenuCard>
      )}
      {items.length === 0 ? (
        <div className="text-center py-8 space-y-2">
          <span className="w-14 h-14 mx-auto rounded-2xl bg-orbit-50 text-orbit-600 flex items-center justify-center">
            <Icon name="bell" className="w-6 h-6" />
          </span>
          <p className="t-title text-ink">All caught up</p>
          <p className="t-label text-muted">New expenses, files, photos and join requests from your group show up here.</p>
        </div>
      ) : (
        <div className="-mx-1 pb-1">
          {items.map((it) =>
            it.request ? (
              // Join requests are answered here, without a trip to Home
              <div key={it.id} className="px-2 py-2 space-y-2">
                <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
                  <Icon name={it.icon} className="w-5 h-5" strokeWidth={1.9} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block t-body font-semibold text-ink">{it.title}</span>
                  <span className="block t-label text-muted break-words">
                    {it.sub} · <span className="whitespace-nowrap">{fmtDateTime(it.at)}</span>
                  </span>
                </span>
                {it.at > seenAt && <span className="w-2.5 h-2.5 rounded-full bg-gold-400 shrink-0" aria-label="New" />}
                </div>
                <JoinRequestActions trip={{ id: it.tripId, name: it.request.tripName }} userId={it.request.userId} name={it.request.name} />
              </div>
            ) : (
              <button
                key={it.id}
                type="button"
                onClick={() => {
                  onClose();
                  if (it.tab !== "hub") navigate({ name: "trip", tripId: it.tripId, tab: it.tab });
                }}
                className="w-full min-h-14 px-2 py-2 rounded-2xl flex items-center gap-3 text-left hover:bg-well transition"
              >
              <span className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
                  <Icon name={it.icon} className="w-5 h-5" strokeWidth={1.9} />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block t-body font-semibold text-ink">{it.title}</span>
                  <span className="block t-label text-muted break-words">
                    {it.sub} · <span className="whitespace-nowrap">{fmtDateTime(it.at)}</span>
                  </span>
                </span>
                {it.at > seenAt && <span className="w-2.5 h-2.5 rounded-full bg-gold-400 shrink-0" aria-label="New" />}
              </button>
            ),
          )}
        </div>
      )}
    </Sheet>
  );
}
