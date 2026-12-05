"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { fmtTime, fmtTripRange, phaseLabel, sortStops, sortTripsByPhase, tripPhase } from "@/lib/dates";
import { useCollection, useMyJoinRequests, useMyTrips, useNow } from "@/lib/hooks";
import { setOutcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { localTripsForMigration, migrateLocalTripsToCloud } from "@/lib/repo/firebase";
import { navigate } from "@/lib/router";
import { loadDemoTrips } from "@/lib/seed";
import { getPrefs, setPrefs, subscribePrefs, type ThemeMode } from "@/lib/storage";
import type { AppUser, Trip } from "@/lib/types";
import { Avatar, initialOf } from "../ui/Avatar";
import { Icon, OrbitMark } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { TripBadgeTile } from "../ui/TripBadge";
import { cn } from "../ui/cn";
import { JoinOrbitSheet, OrbitEditorSheet } from "./NewOrbitSheet";
import { ProfileSheet } from "./ProfileSheet";

function PendingBanner({ trip }: { trip: Trip }) {
  const [open, setOpen] = useState(true);
  const requests = trip.joinRequests ?? [];
  if (!requests.length) return null;
  return (
    <div className="bg-amber-50 dark:bg-amber-500/10 border-t border-amber-200/80 dark:border-amber-500/30 px-3.5 py-1.5 space-y-2">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full min-h-10 flex items-center justify-between text-left">
        <span className="t-label font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-500" />
          {requests.length} join request{requests.length === 1 ? "" : "s"}
        </span>
        <Icon name="chevronDown" className={cn("w-4 h-4 text-amber-700 dark:text-amber-300 transition-transform", open && "rotate-180")} strokeWidth={2.5} />
      </button>
      {open &&
        requests.map((r) => (
          <div key={r.userId} className="flex items-center justify-between gap-2 pb-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-full bg-pink-600 text-white text-xs font-bold flex items-center justify-center shrink-0">{initialOf(r.name)}</span>
              <p className="t-label font-semibold text-amber-950 dark:text-amber-100 truncate">{r.name} wants to join</p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await repo().removeJoinRequest(trip.id, r.userId);
                  toast(`Declined ${r.name}'s request`);
                }}
                className="min-h-10 px-3.5 rounded-xl bg-card border border-amber-200 dark:border-amber-500/30 t-label font-bold text-ink"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={async () => {
                  await repo().approveJoinRequest(trip.id, r.userId);
                  toast(`${r.name} approved for ${trip.name}`);
                }}
                className="min-h-10 px-3.5 rounded-xl bg-orbit-600 text-white t-label font-bold"
              >
                Approve
              </button>
            </div>
          </div>
        ))}
    </div>
  );
}

function TripCard({ trip, now, user, onEditBadge }: { trip: Trip; now: Date; user: AppUser; onEditBadge: (t: Trip) => void }) {
  const isOwner = trip.ownerId === user.id;
  const phase = tripPhase(trip, now);
  const label = phaseLabel(phase);
  const stops = trip.days.reduce((s, d) => s + d.stops.length, 0);
  const open = () => navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
  const nextStop =
    phase.phase === "live"
      ? sortStops(trip.days[phase.day - 1]?.stops ?? []).find((s) => !s.done)
      : undefined;

  if (phase.phase === "live") {
    return (
      <div className="bg-card rounded-3xl border border-line shadow-sm overflow-hidden transition hover:border-orbit-500">
        <div role="button" tabIndex={0} onClick={open} onKeyDown={(e) => e.key === "Enter" && open()} className="cursor-pointer group" aria-label={`Open ${trip.name}`}>
          <div className="p-4 text-white bg-hero">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  <TripBadgeTile trip={trip} />
                  {isOwner && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditBadge(trip);
                      }}
                      aria-label={`Edit ${trip.name} badge`}
                      className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-card border border-line text-ink hover:text-orbit-600 flex items-center justify-center shadow-xs"
                    >
                      <Icon name="pencil" className="w-3.5 h-3.5" strokeWidth={2.2} />
                    </button>
                  )}
                </div>
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-white t-caption font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Live · Day {phase.day} of {trip.days.length}
                  </span>
                  <h3 className="t-title text-white truncate mt-1">{trip.name}</h3>
                </div>
              </div>
              <span className="shrink-0 inline-flex items-center gap-1 text-hero-muted t-caption" title="Everything in this orbit is saved on this device">
                <Icon name="cloudCheck" className="w-4 h-4" strokeWidth={1.9} />
                Saved offline
              </span>
            </div>
            <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between gap-3">
              <span className="min-w-0">
                {nextStop ? (
                  <>
                    <span className="block t-eyebrow text-hero-muted">Next up · {fmtTime(nextStop.time)}</span>
                    <span className="block t-label text-white line-clamp-2">{nextStop.place}</span>
                  </>
                ) : (
                  <span className="block t-label text-white/90">
                    {stops} stops · {trip.days.length} days
                  </span>
                )}
              </span>
              <span className="shrink-0 min-h-11 px-3.5 rounded-xl bg-white text-hero t-label font-bold inline-flex items-center gap-1">
                Open
                <Icon name="chevronRight" className="w-4 h-4" />
              </span>
            </div>
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between gap-2">
            <p className="t-label font-medium text-muted truncate">
              {fmtTripRange(trip)} · {stops} stop{stops === 1 ? "" : "s"}
            </p>
            <div className="flex -space-x-1.5 shrink-0">
              {trip.members.slice(0, 5).map((m) => (
                <Avatar key={m.id} member={m} ring className="w-7 h-7 text-xs" />
              ))}
            </div>
          </div>
        </div>
        {isOwner && <PendingBanner trip={trip} />}
      </div>
    );
  }

  return (
    <div className="bg-card rounded-3xl border border-line shadow-sm overflow-hidden transition hover:border-orbit-500">
      <div role="button" tabIndex={0} onClick={open} onKeyDown={(e) => e.key === "Enter" && open()} className="p-3.5 cursor-pointer flex items-center gap-3.5 group" aria-label={`Open ${trip.name}`}>
        <div className="relative shrink-0">
          <TripBadgeTile trip={trip} />
          {isOwner && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditBadge(trip);
              }}
              aria-label={`Edit ${trip.name} badge`}
              className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-card border border-line text-ink hover:text-orbit-600 flex items-center justify-center shadow-xs"
            >
              <Icon name="pencil" className="w-3.5 h-3.5" strokeWidth={2.2} />
            </button>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="t-title text-ink truncate group-hover:text-orbit-600 transition">{trip.name}</h3>
            <span
              className={cn(
                "shrink-0 px-2.5 py-0.5 rounded-full t-caption",
                phase.phase === "upcoming" ? "bg-orbit-50 text-orbit-700" : "bg-well text-muted",
              )}
            >
              {label.label}
            </span>
          </div>
          <p className="t-label font-medium text-muted mt-0.5 truncate">
            {fmtTripRange(trip)} · {stops} stop{stops === 1 ? "" : "s"}
          </p>
          <div className="flex items-center justify-between mt-2">
            <div className="flex -space-x-1.5">
              {trip.members.slice(0, 6).map((m) => (
                <Avatar key={m.id} member={m} ring className="w-6 h-6 text-xs" />
              ))}
            </div>
            <span className="inline-flex items-center gap-1 t-caption font-medium text-muted" title="Everything in this orbit is saved on this device">
              <Icon name="cloudCheck" className="w-4 h-4" strokeWidth={1.9} />
              Saved offline
            </span>
          </div>
        </div>
      </div>
      {isOwner && <PendingBanner trip={trip} />}
    </div>
  );
}

function BadgeEditor({ trip, user, onClose }: { trip: Trip; user: AppUser; onClose: () => void }) {
  const photos = useCollection(trip.id, "photos");
  return <OrbitEditorSheet user={user} trip={trip} photos={photos.filter((p) => p.day !== null)} onClose={onClose} />;
}

export function HubScreen({ user }: { user: AppUser }) {
  const trips = useMyTrips(user.id);
  const now = useNow(60_000);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [badgeFor, setBadgeFor] = useState<Trip | null>(null);
  const [demoProgress, setDemoProgress] = useState<string | null>(null);
  const [migrateProgress, setMigrateProgress] = useState<string | null>(null);
  const [migratedOnce, setMigratedOnce] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const waiting = useMyJoinRequests(user.id);
  const sorted = useMemo(() => sortTripsByPhase(trips ?? [], now), [trips, now]);
  const localPending = useMemo(
    () => (!migratedOnce && repo().kind === "firebase" ? localTripsForMigration(user.id) : []),
    [user.id, migratedOnce],
  );

  async function moveToCloud() {
    setMigrateProgress("Preparing local trips…");
    try {
      const count = await migrateLocalTripsToCloud(user, setMigrateProgress);
      setMigratedOnce(true);
      toast(count ? `Moved ${count} trip${count === 1 ? "" : "s"} to the cloud` : "All trips are already in the cloud");
    } catch (err) {
      toast(`Cloud move failed: ${(err as Error).message}`);
    } finally {
      setMigrateProgress(null);
    }
  }
  const themeMode = useSyncExternalStore(
    subscribePrefs,
    () => getPrefs().theme,
    () => "light" as ThemeMode,
  );

  async function loadDemo() {
    setDemoProgress("Creating demo orbits…");
    try {
      await loadDemoTrips(user, setDemoProgress);
      toast("Loaded South India Circuit and Varanasi Getaway");
    } catch (err) {
      toast(`Couldn't load demo: ${(err as Error).message}`);
    } finally {
      setDemoProgress(null);
    }
  }

  const initials =
    user.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-warmbg">
      <header className="px-5 pt-3 pb-3 safe-top bg-warmbg/95 backdrop-blur-md border-b border-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-linear-to-br from-orbit-600 to-orbit-800 text-white flex items-center justify-center shadow-sm shadow-orbit-600/25 shrink-0">
            <OrbitMark className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="t-display text-ink">My Orbits</h1>
            <p className="t-label font-medium text-muted">{trips === null ? "Loading…" : `${sorted.length} private circle${sorted.length === 1 ? "" : "s"}`}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPrefs({ theme: themeMode === "dark" ? "light" : "dark" })}
            aria-label={themeMode === "dark" ? "Switch to Sage Light mode" : "Switch to Starlight Dark mode"}
            title={themeMode === "dark" ? "Sage Light" : "Starlight Dark"}
            className="w-11 h-11 rounded-full bg-card border border-line text-ink hover:border-orbit-500 flex items-center justify-center transition"
          >
            <Icon name={themeMode === "dark" ? "sun" : "moon"} className="w-5 h-5" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            aria-label={`Your profile (${user.name})${user.upiId ? ", UPI added" : ""}`}
            title={user.name}
            className="w-11 h-11 rounded-full bg-orbit-600 text-white t-label font-bold flex items-center justify-center shadow-xs shrink-0"
          >
            {initials}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pt-3.5 pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="min-h-12 px-3 rounded-2xl bg-orbit-600 hover:bg-orbit-700 active:scale-[0.98] text-white t-body font-bold shadow-md shadow-orbit-600/20 transition flex items-center justify-center gap-2"
          >
            <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2.6} />
            <span>New Orbit</span>
          </button>
          <button
            type="button"
            onClick={() => setJoining(true)}
            className="min-h-12 px-3 rounded-2xl bg-card hover:bg-well active:scale-[0.98] text-ink border border-line t-body font-semibold shadow-xs transition flex items-center justify-center gap-2"
          >
            <Icon name="scan" className="w-[18px] h-[18px] text-orbit-600" />
            <span>Join with code</span>
          </button>
        </div>

        {localPending.length > 0 && (
          <div className="bg-card rounded-3xl p-4 border border-orbit-200 shadow-sm space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="t-title text-ink">Move my trips to the cloud</h3>
                <p className="t-label font-medium text-muted mt-0.5">
                  {localPending.length} local trip{localPending.length === 1 ? "" : "s"} found on this phone — upload once so they sync across your devices.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={moveToCloud}
              disabled={!!migrateProgress}
              className="w-full py-2.5 px-4 rounded-2xl bg-orbit-600 hover:bg-orbit-700 disabled:opacity-60 text-white t-label transition"
            >
              {migrateProgress ?? `Move ${localPending.length} trip${localPending.length === 1 ? "" : "s"} to the cloud`}
            </button>
          </div>
        )}

        {waiting.length > 0 && (
          <div className="space-y-2">
            <h3 className="t-eyebrow text-muted px-1">Waiting for approval</h3>
            {waiting.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOutcome({ kind: "requested", tripId: t.id })}
                className="w-full text-left bg-card rounded-2xl p-3.5 border border-amber-200 dark:border-amber-500/30 shadow-sm flex items-center justify-between gap-2"
              >
                <span className="min-w-0">
                  <span className="block t-title text-ink truncate">{t.name}</span>
                  <span className="block t-label font-medium text-muted">
                    {fmtTripRange(t)} · Admin: {t.members.find((m) => m.role === "owner")?.name ?? "—"}
                  </span>
                </span>
                <span className="t-caption px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 shrink-0 inline-flex items-center gap-1">
                  <Icon name="lock" className="w-3.5 h-3.5" />
                  Pending
                </span>
              </button>
            ))}
          </div>
        )}

        {trips === null ? (
          <div className="space-y-3.5">
            {[0, 1].map((i) => (
              <div key={i} className="h-28 rounded-3xl bg-card border border-line animate-pulse" />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <div className="bg-card rounded-3xl p-6 border border-line text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-3xl bg-orbit-50 text-orbit-600 flex items-center justify-center">
              <OrbitMark className="w-8 h-8" moon={false} />
            </div>
            <div>
              <h3 className="t-title text-ink">No orbits yet</h3>
              <p className="t-label font-medium text-muted mt-1 leading-relaxed">Each orbit is a private, isolated space for one trip — its route, photos, expenses and tickets never mix with another.</p>
            </div>
            <button
              type="button"
              onClick={loadDemo}
              disabled={!!demoProgress}
              className="w-full py-3 rounded-2xl bg-orbit-50 hover:bg-orbit-100 disabled:opacity-70 text-orbit-700 t-body font-semibold border border-orbit-200 transition"
            >
              {demoProgress ?? "Load demo orbits (South India & Varanasi)"}
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {sorted.map((t) => (
              <TripCard key={t.id} trip={t} now={now} user={user} onEditBadge={setBadgeFor} />
            ))}
          </div>
        )}
      </div>

      {creating && <OrbitEditorSheet user={user} onClose={() => setCreating(false)} />}
      {joining && <JoinOrbitSheet user={user} onClose={() => setJoining(false)} />}
      {badgeFor && <BadgeEditor trip={badgeFor} user={user} onClose={() => setBadgeFor(null)} />}
      {profileOpen && <ProfileSheet user={user} onClose={() => setProfileOpen(false)} />}
    </section>
  );
}
