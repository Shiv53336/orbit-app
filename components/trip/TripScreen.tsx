"use client";

import { useMemo, useState } from "react";
import { useCollection, useNow, useTrip } from "@/lib/hooks";
import { pollState, voterIds } from "@/lib/polls";
import { navigate } from "@/lib/router";
import type { AppUser, TabKey } from "@/lib/types";
import { Icon, type IconName } from "../ui/Icon";
import { cn } from "../ui/cn";
import { ExpensesTab } from "./ExpensesTab";
import { ItineraryTab } from "./ItineraryTab";
import { PhotosTab } from "./PhotosTab";
import { PollsTab } from "./PollsTab";
import { SettingsDrawer } from "./SettingsDrawer";
import { TripProvider, type TripData } from "./TripContext";
import { useRoadRoutes } from "./useRoadRoutes";
import { VaultTab } from "./VaultTab";

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: "itinerary", label: "Itinerary", icon: "compass" },
  { key: "photos", label: "Photos", icon: "image" },
  { key: "polls", label: "Polls", icon: "poll" },
  { key: "expenses", label: "Expenses", icon: "card" },
  { key: "vault", label: "Vault", icon: "vault" },
];

function Unavailable() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 bg-warmbg">
      <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
        <Icon name="lock" className="w-5 h-5" />
      </div>
      <h2 className="text-base font-extrabold text-slate-900">This orbit isn&apos;t available</h2>
      <p className="text-xs text-slate-500 leading-relaxed max-w-[260px]">It was deleted, or you&apos;re not a member. Orbits are private — join with the invite code to see one.</p>
      <button type="button" onClick={() => navigate({ name: "hub" }, { replace: true })} className="mt-2 px-4 py-2.5 rounded-2xl bg-indigo-600 text-white text-xs font-bold">
        Back to My Orbits
      </button>
    </div>
  );
}

export function TripScreen({ tripId, tab, user }: { tripId: string; tab: TabKey; user: AppUser }) {
  const trip = useTrip(tripId);
  const photos = useCollection(tripId, "photos");
  const expenses = useCollection(tripId, "expenses");
  const payments = useCollection(tripId, "payments");
  const allDocs = useCollection(tripId, "docs");
  const bookings = useCollection(tripId, "bookings");
  const checklist = useCollection(tripId, "checklist");
  const polls = useCollection(tripId, "polls");
  const pollNotes = useCollection(tripId, "pollNotes");
  const ideas = useCollection(tripId, "ideas");
  const now = useNow(60_000).getTime();
  const roadsBusy = useRoadRoutes(trip);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Private docs belong to whoever added them — filtered here, before any screen sees them.
  const docs = useMemo(() => allDocs.filter((d) => d.visibility !== "private" || d.createdBy === user.id), [allDocs, user.id]);

  if (trip === undefined) return <div className="flex-1 bg-warmbg" />;
  const me = trip?.members.find((m) => m.userId === user.id);
  // Isolation boundary: only members ever render a trip.
  if (!trip || !me || !trip.memberUserIds.includes(user.id)) return <Unavailable />;

  const isOwner = trip.ownerId === user.id;
  const data: TripData = {
    trip,
    user,
    me,
    isOwner,
    photos,
    expenses,
    payments,
    docs,
    bookings,
    checklist,
    polls,
    pollNotes,
    ideas,
    roadsBusy,
    pendingRequests: isOwner ? (trip.joinRequests ?? []).length : 0,
    openSettings: () => setSettingsOpen(true),
  };
  const untagged = photos.filter((p) => p.day === null).length;
  const needsLink = bookings.filter((b) => !b.docId).length;
  const toVote = polls.filter((p) => pollState(p, now) === "open" && !voterIds(p, trip.members).includes(me.id)).length;

  return (
    <TripProvider value={data}>
      <div className="flex-1 flex flex-col overflow-hidden relative min-h-0 bg-warmbg">
        <div key={tab} className="flex-1 flex flex-col min-h-0 animate-fade-up [animation-duration:0.18s]">
          {tab === "itinerary" && <ItineraryTab />}
          {tab === "photos" && <PhotosTab />}
          {tab === "polls" && <PollsTab />}
          {tab === "expenses" && <ExpensesTab />}
          {tab === "vault" && <VaultTab />}
        </div>

        <nav className="absolute bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-1.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-around z-30">
          {TABS.map((t) => {
            const active = t.key === tab;
            const dot = (t.key === "photos" && untagged > 0) || (t.key === "vault" && needsLink > 0) || (t.key === "polls" && toVote > 0);
            const dotText = t.key === "photos" ? `${untagged} need tagging` : t.key === "polls" ? `${toVote} waiting for your vote` : `${needsLink} need a ticket`;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => navigate({ name: "trip", tripId: trip.id, tab: t.key })}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex flex-col items-center gap-1 px-2.5 py-1 rounded-xl transition", active ? "text-indigo-600" : "text-slate-400 hover:text-slate-600")}
              >
                <Icon name={t.icon} className="w-5 h-5" strokeWidth={active ? 2.2 : 2} />
                <span className={cn("text-[10px]", active ? "font-bold" : "font-semibold")}>{t.label}</span>
                {dot && (
                  <>
                    <span className="w-2 h-2 rounded-full bg-amber-500 absolute top-1 right-2" aria-hidden />
                    <span className="sr-only">, {dotText}</span>
                  </>
                )}
              </button>
            );
          })}
        </nav>

        <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </div>
    </TripProvider>
  );
}
