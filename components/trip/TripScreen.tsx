"use client";

import { useEffect, useRef, useState } from "react";
import { useCollection, useTrip } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import { TRIP_THEME } from "@/lib/theme";
import type { AppUser, TabKey } from "@/lib/types";
import { Icon, OrbitMark, type IconName } from "../ui/Icon";
import { cn } from "../ui/cn";
import { copyInvite } from "./actions";
import { DashboardTab } from "./DashboardTab";
import { ExpensesTab } from "./ExpensesTab";
import { PhotosTab } from "./PhotosTab";
import { SettingsDrawer } from "./SettingsDrawer";
import { TripProvider, type TripData } from "./TripContext";
import { VaultTab } from "./VaultTab";

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: "dashboard", label: "Dashboard", icon: "compass" },
  { key: "photos", label: "Photos", icon: "image" },
  { key: "expenses", label: "Expenses", icon: "wallet" },
  { key: "vault", label: "Vault", icon: "file" },
];

function Unavailable() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
      <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center">
        <Icon name="lock" className="w-5 h-5" />
      </div>
      <h2 className="text-base font-extrabold text-slate-900">This orbit isn&apos;t available</h2>
      <p className="text-xs text-slate-500 leading-relaxed max-w-[260px]">It was deleted, or you&apos;re not a member. Orbits are private — join with the invite code to see one.</p>
      <button type="button" onClick={() => navigate({ name: "hub" }, { replace: true })} className="mt-2 px-4 py-2.5 rounded-2xl bg-orbit-600 text-white text-xs font-bold">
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
  const docs = useCollection(tripId, "docs");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  if (trip === undefined) return <div className="flex-1 bg-[#F8FAFC]" />;
  const me = trip?.members.find((m) => m.userId === user.id);
  // Isolation boundary: only members ever render a trip.
  if (!trip || !me || !trip.memberUserIds.includes(user.id)) return <Unavailable />;

  const data: TripData = { trip, user, me, isOwner: trip.ownerId === user.id, photos, expenses, payments, docs };
  const untagged = photos.filter((p) => p.day === null).length;
  const pendingRequests = data.isOwner ? (trip.joinRequests ?? []).length : 0;
  const theme = TRIP_THEME[trip.theme];

  return (
    <TripProvider value={data}>
      <div className="flex-1 flex flex-col overflow-hidden relative min-h-0">
        <header className="px-3.5 pt-3 pb-2.5 safe-top bg-white/95 backdrop-blur-md border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 z-10">
          <button
            type="button"
            onClick={() => navigate({ name: "hub" })}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-2xl bg-orbit-50 hover:bg-orbit-100 border border-orbit-200/70 transition min-w-0"
          >
            <span className={cn("w-6 h-6 rounded-xl bg-linear-to-br text-white flex items-center justify-center shrink-0", theme.gradient)}>
              <OrbitMark className="w-3.5 h-3.5" moon={false} />
            </span>
            <span className="text-left min-w-0">
              <span className="flex items-center gap-1">
                <span className="text-xs font-extrabold text-slate-900 truncate max-w-[150px]">{trip.name}</span>
                <Icon name="chevronDown" className="w-3.5 h-3.5 text-orbit-600 shrink-0" strokeWidth={2.4} />
              </span>
              <span className="block text-[10px] font-semibold text-orbit-700 leading-none mt-0.5">
                {trip.code} • {trip.members.length} traveler{trip.members.length === 1 ? "" : "s"}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => copyInvite(trip.code)}
              title="Copy invite code"
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700 tracking-wider transition"
            >
              {trip.code}
            </button>
            <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Orbit settings" className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition">
              <Icon name="settings" />
              {pendingRequests > 0 && (
                <>
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white" aria-hidden />
                  <span className="sr-only">, {pendingRequests} join request{pendingRequests === 1 ? "" : "s"}</span>
                </>
              )}
            </button>
          </div>
        </header>

        <main ref={mainRef} className="flex-1 overflow-y-auto overscroll-contain pb-[calc(6rem+env(safe-area-inset-bottom))]">
          <div key={tab} className="p-4 space-y-4 animate-fade-up">
            {tab === "dashboard" && <DashboardTab />}
            {tab === "photos" && <PhotosTab />}
            {tab === "expenses" && <ExpensesTab />}
            {tab === "vault" && <VaultTab />}
          </div>
        </main>

        <nav className="absolute bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-2 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center justify-around z-20">
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => navigate({ name: "trip", tripId: trip.id, tab: t.key })}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex flex-col items-center gap-1 px-3 py-1 rounded-xl transition", active ? "text-orbit-600" : "text-slate-400 hover:text-slate-600")}
              >
                <Icon name={t.icon} className="w-5 h-5" strokeWidth={2.1} />
                <span className={cn("text-[10px]", active ? "font-bold" : "font-semibold")}>{t.label}</span>
                {t.key === "photos" && untagged > 0 && (
                  <>
                    <span className="w-2 h-2 rounded-full bg-amber-500 absolute top-1 right-2.5" aria-hidden />
                    <span className="sr-only">, {untagged} need tagging</span>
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
