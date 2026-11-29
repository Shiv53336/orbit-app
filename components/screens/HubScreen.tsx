"use client";

import { useMemo, useState } from "react";
import { auth } from "@/lib/auth";
import { fmtTripRange, phaseLabel, sortTripsByPhase, tripPhase } from "@/lib/dates";
import { useCollection, useMyJoinRequests, useMyTrips, useNow } from "@/lib/hooks";
import { formatINR } from "@/lib/money";
import { setOutcome } from "@/lib/onboarding";
import { navigate } from "@/lib/router";
import { loadDemoTrips } from "@/lib/seed";
import { TRIP_THEME } from "@/lib/theme";
import type { AppUser, Trip } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { Icon, OrbitMark } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { NewOrbitSheet } from "./NewOrbitSheet";
import { ProfileSheet } from "./ProfileSheet";

const TONE_CLASS = {
  live: "bg-emerald-50 text-emerald-700 border-emerald-200",
  soon: "bg-white text-slate-600 border-slate-200",
  done: "bg-slate-100 text-slate-500 border-slate-200",
} as const;

function TripCard({ trip, now, userId }: { trip: Trip; now: Date; userId: string }) {
  const requests = trip.ownerId === userId ? (trip.joinRequests ?? []).length : 0;
  const photos = useCollection(trip.id, "photos");
  const expenses = useCollection(trip.id, "expenses");
  const docs = useCollection(trip.id, "docs");
  const total = expenses.reduce((s, e) => s + e.amountPaise, 0);
  const theme = TRIP_THEME[trip.theme];
  const phase = phaseLabel(tripPhase(trip, now));

  return (
    <button
      type="button"
      onClick={() => navigate({ name: "trip", tripId: trip.id, tab: "dashboard" })}
      className="w-full text-left bg-white rounded-3xl p-4 border border-slate-200/80 shadow-sm hover:border-orbit-400 transition space-y-3.5 group"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full border", theme.badge)}>Private Circle</span>
            {requests > 0 && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-700 border-amber-200">
                {requests} join request{requests === 1 ? "" : "s"}
              </span>
            )}
            <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full border", TONE_CLASS[phase.tone])}>
              {phase.tone === "live" && "● "}
              {phase.label}
            </span>
          </div>
          <h3 className="text-base font-extrabold text-slate-900 mt-1.5 group-hover:text-orbit-700 transition truncate">{trip.name}</h3>
          <p className="text-xs text-slate-500">
            {fmtTripRange(trip)} <span className="text-slate-300">•</span> <span className="font-bold tracking-wider text-slate-400">{trip.code}</span>
          </p>
        </div>
        <div className={cn("w-10 h-10 rounded-2xl bg-linear-to-br text-white flex items-center justify-center shrink-0 shadow-sm font-extrabold text-xs", theme.gradient)}>
          {trip.days.length}D
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex -space-x-2 shrink-0">
            {trip.members.slice(0, 5).map((m) => (
              <Avatar key={m.id} member={m} ring />
            ))}
          </div>
          <span className="text-[11px] font-medium text-slate-500 truncate">{trip.members.map((m) => m.name).join(", ")}</span>
        </div>
        <span className="text-xs font-bold text-orbit-600 shrink-0">Open →</span>
      </div>

      <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-2xl p-2.5 text-center">
        <div>
          <p className="text-[10px] text-slate-400 font-semibold">Photos</p>
          <p className="text-xs font-extrabold text-slate-800">{photos.length}</p>
        </div>
        <div className="border-x border-slate-200">
          <p className="text-[10px] text-slate-400 font-semibold">Total Spend</p>
          <p className="text-xs font-extrabold text-slate-800">{formatINR(total)}</p>
        </div>
        <div>
          <p className="text-[10px] text-slate-400 font-semibold">Vault Docs</p>
          <p className="text-xs font-extrabold text-slate-800">{docs.length}</p>
        </div>
      </div>
    </button>
  );
}

export function HubScreen({ user }: { user: AppUser }) {
  const trips = useMyTrips(user.id);
  const now = useNow(60_000);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [demoProgress, setDemoProgress] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const waiting = useMyJoinRequests(user.id);
  const sorted = useMemo(() => sortTripsByPhase(trips ?? [], now), [trips, now]);

  async function loadDemo() {
    setDemoProgress("Creating demo orbits…");
    try {
      await loadDemoTrips(user, setDemoProgress);
      toast("Loaded Himachal & Ladakh and Varanasi Getaway");
    } catch (err) {
      toast(`Couldn't load demo: ${(err as Error).message}`);
    } finally {
      setDemoProgress(null);
    }
  }

  async function signOut() {
    await auth().signOut();
    toast("Signed out");
  }

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-[#F8FAFC]">
      <header className="px-5 pt-4 pb-3 safe-top bg-white/90 backdrop-blur-md border-b border-slate-100 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-linear-to-br from-orbit-600 to-violetacc-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <OrbitMark className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900 leading-tight">My Orbits</h2>
            <button type="button" onClick={() => setProfileOpen(true)} className="block text-[11px] text-slate-500 hover:text-orbit-700 truncate max-w-full text-left">
              Signed in as {user.name}
              {user.upiId ? " • UPI ✓" : ""} <span className="text-orbit-600 font-semibold">· Edit</span>
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="px-3.5 py-2 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition shrink-0"
        >
          <Icon name="plus" className="w-3.5 h-3.5" strokeWidth={2.6} />
          <span>New / Join</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="bg-orbit-50 border border-orbit-100 rounded-2xl p-3.5 flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-orbit-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <Icon name="lock" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-orbit-900">Strictly Isolated Private Circles</h3>
            <p className="text-[11px] text-orbit-700/90 leading-relaxed mt-0.5">
              Each orbit keeps its own photos, expenses, and tickets sealed.
              {sorted.length >= 2
                ? ` Your ${sorted[1].name} group never sees ${sorted[0].name}, and vice versa.`
                : " Members of one trip never see another trip's data."}
            </p>
          </div>
        </div>

        {waiting.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Waiting for approval</h3>
            {waiting.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOutcome({ kind: "requested", tripId: t.id })}
                className="w-full text-left bg-white rounded-2xl p-3.5 border border-amber-200 shadow-sm flex items-center justify-between gap-2"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold text-slate-900 truncate">{t.name}</span>
                  <span className="block text-[11px] text-slate-500">
                    {fmtTripRange(t)} • Admin: {t.members.find((m) => m.role === "owner")?.name ?? "—"}
                  </span>
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 shrink-0">🔒 Pending</span>
              </button>
            ))}
          </div>
        )}

        {trips === null ? (
          <div className="space-y-3.5">
            {[0, 1].map((i) => (
              <div key={i} className="h-48 rounded-3xl bg-white border border-slate-100 animate-pulse" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <div className="bg-white rounded-3xl p-6 border border-slate-200/80 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-3xl bg-orbit-50 text-orbit-600 flex items-center justify-center">
              <OrbitMark className="w-8 h-8" moon={false} />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">No orbits yet</h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">Create a private circle for your next trip, join one with an invite code, or explore with the demo trips.</p>
            </div>
            <div className="space-y-2">
              <button type="button" onClick={() => setSheetOpen(true)} className="w-full py-3 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white text-sm font-bold transition">
                Create or Join an Orbit
              </button>
              <button
                type="button"
                onClick={loadDemo}
                disabled={!!demoProgress}
                className="w-full py-3 rounded-2xl bg-orbit-50 hover:bg-orbit-100 disabled:opacity-70 text-orbit-700 text-sm font-bold border border-orbit-100 transition"
              >
                {demoProgress ?? "Load demo orbits (Himachal & Varanasi)"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {sorted.map((t) => (
              <TripCard key={t.id} trip={t} now={now} userId={user.id} />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={signOut}
          className="w-full py-3 rounded-2xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 text-xs font-semibold transition"
        >
          Sign Out
        </button>
      </div>

      <NewOrbitSheet open={sheetOpen} onClose={() => setSheetOpen(false)} user={user} />
      {profileOpen && <ProfileSheet user={user} onClose={() => setProfileOpen(false)} />}
    </section>
  );
}
