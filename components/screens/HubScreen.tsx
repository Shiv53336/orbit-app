"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { ActivityItem } from "@/lib/activity";
import { fmtCountdown, fmtTime, fmtTripRange, minutesOf, sortStops, sortTripsByPhase, tripPhase } from "@/lib/dates";
import { mapsPlaceUrl } from "@/lib/geo";
import { useCollection, useMyJoinRequests, useMyTrips, useNow } from "@/lib/hooks";
import { setOutcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { localTripsForMigration, migrateLocalTripsToCloud } from "@/lib/repo/firebase";
import { navigate } from "@/lib/router";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { loadDemoTrips } from "@/lib/seed";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import type { AppUser, Trip } from "@/lib/types";
import { Avatar, initialOf } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { TripBadgeTile } from "../ui/TripBadge";
import { TripCover } from "../ui/TripCover";
import { cn } from "../ui/cn";
import { JoinOrbitSheet, OrbitEditorSheet } from "./NewOrbitSheet";
import { ActivityFeeds, NotificationsSheet } from "./Notifications";
import { ProfileSheet } from "./ProfileSheet";

function PendingBanner({ trip }: { trip: Trip }) {
  const requests = trip.joinRequests ?? [];
  if (!requests.length) return null;
  return (
    <div className="space-y-2">
      {requests.map((r) => (
        <div key={r.userId} className="rounded-2xl bg-gold-50 border border-gold-200 p-2 pl-4 flex items-center gap-2">
          <p className="flex-1 min-w-0 t-body text-ink">
            <span className="font-extrabold">{r.name}</span> wants to join {trip.name}
          </p>
          <button
            type="button"
            onClick={async () => {
              await repo().removeJoinRequest(trip.id, r.userId);
              toast(`Declined ${r.name}'s request`);
            }}
            className="min-h-11 px-3 rounded-xl t-label font-bold text-ink"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={async () => {
              await repo().approveJoinRequest(trip.id, r.userId);
              toast(`${r.name} approved for ${trip.name}`);
            }}
            className="min-h-11 px-4 rounded-xl bg-orbit-600 text-white t-label font-extrabold"
          >
            Approve
          </button>
        </div>
      ))}
    </div>
  );
}

const open = (t: Trip) => navigate({ name: "trip", tripId: t.id, tab: "itinerary" });

function Faces({ trip, dark }: { trip: Trip; dark?: boolean }) {
  return (
    <div className="flex -space-x-2 shrink-0">
      {trip.members.slice(0, 4).map((m) => (
        <Avatar key={m.id} member={m} ring className={cn("w-7 h-7 text-xs", dark && "ring-hero")} />
      ))}
    </div>
  );
}

/** The trip happening today: what's next and one big Navigate. */
function LiveCard({ trip, now, user }: { trip: Trip; now: Date; user: AppUser }) {
  const [en] = usePlanEnglish(trip);
  const phase = tripPhase(trip, now);
  if (phase.phase !== "live") return null;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const next = sortStops(trip.days[phase.day - 1]?.stops ?? []).find((s) => !s.done && minutesOf(s.time) >= nowMin - 30);
  return (
    <div className="space-y-3">
      {trip.ownerId === user.id && <PendingBanner trip={trip} />}
      <div className="rounded-3xl bg-hero text-white overflow-hidden">
        <div className="relative h-28">
          <TripCover trip={trip} className="absolute inset-0" />
          <span className="absolute left-4 top-4 h-7 px-2.5 rounded-full bg-hero/85 t-eyebrow text-gold-400 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-gold-400" />
            Live · Day {phase.day} of {trip.days.length}
          </span>
          <span className="absolute right-4 top-4">
            <Faces trip={trip} dark />
          </span>
        </div>
        <div className="p-5 pt-4 space-y-4">
          <button type="button" onClick={() => open(trip)} className="block w-full text-left min-h-12">
            <span className="block text-2xl font-extrabold tracking-tight">{trip.name}</span>
            <span className="t-label font-bold text-hero-muted inline-flex items-center gap-1 mt-1">
              Open the plan <Icon name="chevronRight" className="w-4 h-4" strokeWidth={2.6} />
            </span>
          </button>
          <div className="rounded-2xl bg-white/[0.08] p-4 space-y-4">
            {next ? (
              <>
                <div>
                  <span className="inline-flex items-center h-[22px] px-2 rounded-md bg-gold-400 text-ongold t-eyebrow">Next · {fmtCountdown(nowMin, minutesOf(next.time))}</span>
                  <p className="t-title font-extrabold mt-2">
                    {fmtTime(next.time)} · {stopPlace(next, en)}
                  </p>
                </div>
                <a
                  href={mapsPlaceUrl(next)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-12 rounded-xl bg-gold-400 text-ongold t-body font-extrabold flex items-center justify-center gap-2"
                >
                  <Icon name="navigate" className="w-[18px] h-[18px]" strokeWidth={2.4} />
                  Navigate
                </a>
              </>
            ) : (
              <p className="t-body font-bold">Today&apos;s plan is done. Rest well.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** No trip today: the next one gets the big card, with how much is planned and a look at Day 1. */
function NextTripCard({ trip, now, user }: { trip: Trip; now: Date; user: AppUser }) {
  const [en] = usePlanEnglish(trip);
  const phase = tripPhase(trip, now);
  const planned = trip.days.filter((d) => d.stops.length).length;
  const day1 = sortStops(trip.days[0]?.stops ?? []).slice(0, 3);
  const inDays = phase.phase === "upcoming" ? phase.inDays : 0;
  return (
    <div className="space-y-3">
      {trip.ownerId === user.id && <PendingBanner trip={trip} />}
      <div className="rounded-3xl bg-hero text-white overflow-hidden">
        <div className="relative h-28">
          <TripCover trip={trip} className="absolute inset-0" />
          <span className="absolute left-4 top-4 h-7 px-2.5 rounded-full bg-hero/85 t-eyebrow text-white flex items-center">
            {inDays === 1 ? "Next trip · tomorrow" : `Next trip · in ${inDays} days`}
          </span>
          <span className="absolute right-4 top-4">
            <Faces trip={trip} dark />
          </span>
        </div>
        <div className="p-5 pt-4 space-y-4">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">{trip.name}</h2>
            <p className="t-label font-semibold text-hero-muted mt-1">
              {fmtTripRange(trip)} · {trip.members.length} {trip.members.length === 1 ? "person" : "people"}
            </p>
          </div>
          <div>
            <div className="flex justify-between t-label font-bold">
              <span>
                {planned} of {trip.days.length} days planned
              </span>
              {planned < trip.days.length && <span className="text-hero-muted">{trip.days.length - planned} to go</span>}
            </div>
            <div className="h-1.5 rounded-full bg-white/15 mt-2 overflow-hidden">
              <div
                className="h-full rounded-full bg-white"
                style={{
                  width: `${trip.days.length ? Math.round((planned / trip.days.length) * 100) : 0}%`,
                }}
              />
            </div>
          </div>
          {day1.length > 0 && (
            <div className="rounded-2xl bg-white/[0.08] p-4 space-y-2">
              <p className="t-eyebrow text-hero-muted">Day 1</p>
              {day1.map((s) => (
                <p key={s.id} className="t-body font-bold flex gap-3">
                  <span className="w-12 shrink-0 text-hero-muted">{fmtTime(s.time)}</span>
                  <span className="min-w-0 truncate">{stopPlace(s, en)}</span>
                </p>
              ))}
            </div>
          )}
          <button type="button" onClick={() => open(trip)} className="w-full min-h-12 rounded-xl bg-white text-hero t-body font-extrabold">
            See full plan
          </button>
        </div>
      </div>
    </div>
  );
}

function TripRow({ trip, now, user, onEditBadge }: { trip: Trip; now: Date; user: AppUser; onEditBadge: (t: Trip) => void }) {
  const phase = tripPhase(trip, now);
  const stops = trip.days.reduce((n, d) => n + d.stops.length, 0);
  return (
    <div className="space-y-2">
      <div className="bg-card rounded-2xl border border-line flex items-center gap-4 p-3 pr-4">
        <div className="relative shrink-0">
          <TripBadgeTile trip={trip} />
          {trip.ownerId === user.id && (
            <button
              type="button"
              onClick={() => onEditBadge(trip)}
              aria-label={`Edit ${trip.name} badge`}
              className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-card border border-line text-ink flex items-center justify-center shadow-xs"
            >
              <Icon name="pencil" className="w-3.5 h-3.5" strokeWidth={2.2} />
            </button>
          )}
        </div>
        <button type="button" onClick={() => open(trip)} className="flex-1 min-w-0 min-h-12 text-left flex items-center gap-3" aria-label={`Open ${trip.name}`}>
          <span className="flex-1 min-w-0">
            <span className="block t-body font-extrabold text-ink truncate">{trip.name}</span>
            <span className="block t-label font-medium text-muted truncate mt-0.5">
              {fmtTripRange(trip)} · {stops} stop{stops === 1 ? "" : "s"}
            </span>
          </span>
          {phase.phase === "upcoming" ? (
            <span className="text-center shrink-0">
              <span className="block text-lg font-extrabold leading-none text-ink">{phase.inDays}</span>
              <span className="t-caption text-muted">{phase.inDays === 1 ? "day" : "days"}</span>
            </span>
          ) : (
            <Icon name="chevronRight" className="w-5 h-5 text-muted shrink-0" />
          )}
        </button>
      </div>
      {trip.ownerId === user.id && phase.phase !== "live" && <PendingBanner trip={trip} />}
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
  const [notifOpen, setNotifOpen] = useState(false);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const seenAt = useSyncExternalStore(subscribePrefs, () => getPrefs().notifSeenAt ?? 0, () => 0);
  // What was new when the sheet opened stays marked while it's open
  const [seenAtOpen, setSeenAtOpen] = useState(0);
  const waiting = useMyJoinRequests(user.id);
  const sorted = useMemo(() => sortTripsByPhase(trips ?? [], now), [trips, now]);
  const localPending = useMemo(() => (!migratedOnce && repo().kind === "firebase" ? localTripsForMigration(user.id) : []), [user.id, migratedOnce]);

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
  const firstName = user.name.split(/\s+/)[0] || "there";
  const live = sorted.filter((t) => tripPhase(t, now).phase === "live");
  const upcoming = sorted.filter((t) => tripPhase(t, now).phase === "upcoming");
  const past = sorted.filter((t) => tripPhase(t, now).phase === "done");
  const hero = live.length ? null : upcoming[0];
  const later = hero ? upcoming.slice(1) : upcoming;
  const empty = trips !== null && sorted.length === 0;
  // Notifications follow the trips that matter now: live ones and the next couple coming up
  const feedTrips = useMemo(() => [...live, ...upcoming.slice(0, 2)].slice(0, 4), [live, upcoming]);
  const unread = activity.filter((a) => a.at > seenAt).length;

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-warmbg">
      <header className="px-6 pt-4 pb-2 safe-top flex items-center gap-3 shrink-0">
        <div className="flex-1 min-w-0">
          <p className="t-label font-semibold text-muted">
            {now.toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "short",
            })}
          </p>
          <h1 className="text-[26px] leading-tight font-extrabold tracking-tight text-ink truncate">Hi {firstName}</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setSeenAtOpen(seenAt);
            setNotifOpen(true);
            setPrefs({ notifSeenAt: Date.now() });
          }}
          aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
          className="relative w-12 h-12 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0"
        >
          <Icon name="bell" className="w-5 h-5" strokeWidth={2} />
          {unread > 0 && <span className="absolute top-2.5 right-3 w-2.5 h-2.5 rounded-full bg-gold-400 ring-2 ring-card" />}
        </button>
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label={`Your profile (${user.name})${user.upiId ? ", UPI added" : ""}`}
          title={user.name}
          className="w-12 h-12 rounded-full bg-orbit-600 text-white t-body font-extrabold flex items-center justify-center shrink-0"
        >
          {initials}
        </button>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar px-6 pt-3 pb-6 space-y-6">
        {localPending.length > 0 && (
          <div className="bg-card rounded-2xl p-4 border border-orbit-200 space-y-3">
            <div>
              <h3 className="t-title text-ink">Move my trips to the cloud</h3>
              <p className="t-label font-medium text-muted mt-0.5">
                {localPending.length} local trip
                {localPending.length === 1 ? "" : "s"} found on this phone. Upload them once so they sync across your devices.
              </p>
            </div>
            <button type="button" onClick={moveToCloud} disabled={!!migrateProgress} className="w-full min-h-12 px-4 rounded-xl bg-orbit-600 disabled:opacity-60 text-white t-body font-bold">
              {migrateProgress ?? `Move ${localPending.length} trip${localPending.length === 1 ? "" : "s"} to the cloud`}
            </button>
          </div>
        )}

        {waiting.length > 0 && (
          <div className="space-y-2">
            <h3 className="t-eyebrow text-muted">Waiting for approval</h3>
            {waiting.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOutcome({ kind: "requested", tripId: t.id })}
                className="w-full text-left bg-gold-50 rounded-2xl p-4 border border-gold-200 flex items-center justify-between gap-2"
              >
                <span className="min-w-0">
                  <span className="block t-body font-extrabold text-ink truncate">{t.name}</span>
                  <span className="block t-label font-medium text-muted">
                    {fmtTripRange(t)} · Admin: {t.members.find((m) => m.role === "owner")?.name ?? "—"}
                  </span>
                </span>
                <span className="t-caption font-bold text-gold-800 shrink-0 inline-flex items-center gap-1">
                  <Icon name="lock" className="w-3.5 h-3.5" />
                  Pending
                </span>
              </button>
            ))}
          </div>
        )}

        {trips === null ? (
          <div className="space-y-4">
            {[0, 1].map((i) => (
              <div key={i} className="h-32 rounded-3xl bg-card border border-line animate-pulse" />
            ))}
          </div>
        ) : empty ? (
          <div className="flex flex-col items-center text-center gap-5 pt-6">
            <svg width="180" height="180" viewBox="0 0 200 200" aria-hidden="true">
              <circle cx="100" cy="100" r="88" fill="none" stroke="#d9dfea" strokeWidth="2" strokeDasharray="4 8" />
              <circle cx="100" cy="100" r="56" fill="none" stroke="#d9dfea" strokeWidth="2" />
              <circle cx="100" cy="100" r="28" fill="#14213d" />
              <circle cx="156" cy="100" r="10" fill="#e9c46a" />
              <circle cx="40" cy="160" r="9" fill="#2c4f86" />
              <circle cx="30" cy="70" r="7" fill="#c9a54a" />
              <circle cx="160" cy="40" r="8" fill="#1f3a68" />
            </svg>
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-ink">Plan your first trip</h2>
              <p className="t-body text-muted mt-2 max-w-[300px]">One place for your group&apos;s plan, money and photos.</p>
            </div>
            <button type="button" onClick={loadDemo} disabled={!!demoProgress} className="min-h-12 px-4 t-label font-bold text-orbit-600 disabled:opacity-60">
              {demoProgress ?? "Or look around with two demo trips"}
            </button>
          </div>
        ) : (
          <>
            {live.map((t) => (
              <LiveCard key={t.id} trip={t} now={now} user={user} />
            ))}
            {hero && <NextTripCard trip={hero} now={now} user={user} />}
            {later.length > 0 && (
              <div className="space-y-2">
                <h3 className="t-title font-extrabold text-ink">{live.length ? "Coming up" : "Later"}</h3>
                {later.map((t) => (
                  <TripRow key={t.id} trip={t} now={now} user={user} onEditBadge={setBadgeFor} />
                ))}
              </div>
            )}
            {past.length > 0 && (
              <div className="space-y-2">
                <h3 className="t-title font-extrabold text-ink">Memories</h3>
                {past.map((t) => (
                  <TripRow key={t.id} trip={t} now={now} user={user} onEditBadge={setBadgeFor} />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className={cn("shrink-0 px-6 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex gap-2", empty && "flex-col")}>
        <button type="button" onClick={() => setCreating(true)} className="flex-1 min-h-14 rounded-2xl bg-orbit-600 text-white t-body font-extrabold flex items-center justify-center gap-2">
          <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2.6} />
          {empty ? "Create a trip" : "New trip"}
        </button>
        <button type="button" onClick={() => setJoining(true)} className="flex-1 min-h-14 rounded-2xl bg-card border-[1.5px] border-orbit-600 text-orbit-600 t-body font-extrabold">
          {empty ? "I have an invite code" : "Join with code"}
        </button>
      </div>

      {creating && <OrbitEditorSheet user={user} onClose={() => setCreating(false)} />}
      {joining && <JoinOrbitSheet user={user} onClose={() => setJoining(false)} />}
      {badgeFor && <BadgeEditor trip={badgeFor} user={user} onClose={() => setBadgeFor(null)} />}
      {profileOpen && <ProfileSheet user={user} onClose={() => setProfileOpen(false)} />}
      {notifOpen && <NotificationsSheet items={activity} seenAt={seenAtOpen} onClose={() => setNotifOpen(false)} />}
      <ActivityFeeds trips={feedTrips} userId={user.id} onChange={setActivity} />
    </section>
  );
}
