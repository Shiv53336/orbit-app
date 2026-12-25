"use client";

import { canEditPlan, canManage, canSeeDoc } from "@/lib/agency";
import { blockedMemberIds, syncBlocked, useBlocked } from "@/lib/safety";
import { useCallback, useMemo, useState, useEffect } from "react";
import { tripPhase } from "@/lib/dates";
import { useCollection, useStuck, useTrip } from "@/lib/hooks";
import { navigate, switchTab } from "@/lib/router";
import { noteTrip } from "@/lib/photos";
import { tabBadges } from "@/lib/tabBadges";
import type { AppUser, TabKey } from "@/lib/types";
import { Icon, type IconName } from "../ui/Icon";
import { Unreachable } from "../ui/Unreachable";
import { cn } from "../ui/cn";
import { ManageTab } from "../agency/ManageTab";
import { ExpensesTab } from "./ExpensesTab";
import { ItineraryTab } from "./ItineraryTab";
import { PhotosTab } from "./PhotosTab";
import { SettingsDrawer } from "./SettingsDrawer";
import { TodoTab } from "./TodoTab";
import { PaywallHost } from "./PaywallHost";
import { resetTripStatusIcons } from "./parts";
import { TripProvider, type TripData } from "./TripContext";
import { useRoadRoutes } from "./useRoadRoutes";
import { VaultTab } from "./VaultTab";

/** The agency's own first tab on a trip it runs for clients */
const MANAGE: { key: TabKey; label: string; icon: IconName } = { key: "manage", label: "Manage", icon: "users" };

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: "itinerary", label: "Plan", icon: "calendar" },
  { key: "todo", label: "To-do", icon: "check" },
  { key: "photos", label: "Photos", icon: "image" },
  { key: "expenses", label: "Expenses", icon: "card" },
  { key: "vault", label: "Vault", icon: "vault" },
];

function Unavailable() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 bg-warmbg">
      <div className="w-12 h-12 rounded-2xl bg-well text-muted flex items-center justify-center">
        <Icon name="lock" className="w-5 h-5" />
      </div>
      <h2 className="t-title text-ink">This trip isn&apos;t available</h2>
      <p className="t-label text-muted max-w-[260px]">It was deleted, or you&apos;re not a member. Trips are private — join with the invite code to see one.</p>
      <button type="button" onClick={() => navigate({ name: "hub" }, { replace: true })} className="mt-2 px-4 py-2.5 rounded-2xl bg-orbit-600 text-white t-label">
        Back to Home
      </button>
    </div>
  );
}

/** Shown while the trip loads (first open after install, or a slow network), so the screen never looks frozen. */
function TripLoading({ stuck, onRetry }: { stuck: boolean; onRetry: () => void }) {
  return (
    <div className="flex-1 flex flex-col bg-warmbg" role="status" aria-label="Loading the trip">
      <div className="px-4 pt-[calc(var(--safe-t)+0.625rem)] pb-3 border-b border-line space-y-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate({ name: "hub" }, { replace: true })} aria-label="Back to Home" className="w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0">
            <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
          </button>
          <div className="flex-1 flex flex-col items-center gap-1.5">
            <div className="h-4 w-36 rounded-full bg-well animate-pulse" />
            <div className="h-3 w-24 rounded-full bg-well animate-pulse" />
          </div>
          <div className="w-11 h-11 shrink-0" />
        </div>
        <div className="h-7 w-24 rounded-lg bg-well animate-pulse" />
      </div>
      <div className="p-3.5 space-y-3.5">
        <div className="h-12 rounded-full bg-card border border-line animate-pulse" />
        {stuck ? (
          <Unreachable title="Can't reach this trip" onRetry={onRetry} />
        ) : (
          <>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[88px] rounded-2xl bg-card border border-line animate-pulse" />
            ))}
            <p className="text-center t-label text-muted pt-1">Loading your trip…</p>
          </>
        )}
      </div>
    </div>
  );
}

export function TripScreen({ tripId, tab, user }: { tripId: string; tab: TabKey; user: AppUser }) {
  const [attempt, setAttempt] = useState(0);
  const trip = useTrip(tripId, attempt);
  const stuck = useStuck(trip === undefined, attempt);
  const allPhotos = useCollection(tripId, "photos");
  const expenses = useCollection(tripId, "expenses");
  const payments = useCollection(tripId, "payments");
  const allDocs = useCollection(tripId, "docs");
  const bookings = useCollection(tripId, "bookings");
  const checklist = useCollection(tripId, "checklist");
  const roadsBusy = useRoadRoutes(trip && canEditPlan(trip, user.id) ? trip : null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // People this person has blocked: their photos and shared files never reach a screen.
  const blocked = useBlocked(user.id);
  useEffect(() => {
    void syncBlocked(user.id);
  }, [user.id]);
  const hiddenMembers = useMemo(() => blockedMemberIds(trip?.members ?? [], blocked), [trip?.members, blocked]);
  const photos = useMemo(() => (hiddenMembers.size ? allPhotos.filter((p) => !hiddenMembers.has(p.uploaderMemberId)) : allPhotos), [allPhotos, hiddenMembers]);
  // Photos waiting on this phone go up once there's room (a pass, or someone deleted some)
  useEffect(() => {
    if (trip) noteTrip(trip, allPhotos.length);
  }, [trip, allPhotos.length]);
  const me = trip?.members.find((m) => m.userId === user.id);
  // The agency owner and the tour leaders it names for this trip
  const runsIt = !!trip && canManage(trip, user.id);
  // Private docs belong to whoever added them, and an agency ticket for one traveller is for them alone: filtered here, before any screen sees them.
  const docs = useMemo(
    () => allDocs.filter((d) => (d.visibility !== "private" || d.createdBy === user.id) && !blocked.includes(d.createdBy) && canSeeDoc(d, me?.id ?? "", user.id, runsIt)),
    [allDocs, user.id, blocked, me?.id, runsIt],
  );

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  // The trip's headers set the status-bar icons; leaving the trip puts the app's own back
  useEffect(() => resetTripStatusIcons, []);
  // One value object per change, so screens that read the trip don't re-render for nothing
  const data = useMemo<TripData | null>(() => {
    if (!trip || !me) return null;
    const isOwner = trip.ownerId === user.id;
    return {
      trip,
      user,
      me,
      isOwner,
      canEdit: canEditPlan(trip, user.id),
      photos,
      expenses,
      payments,
      docs,
      bookings,
      checklist,
      roadsBusy,
      pendingRequests: isOwner ? (trip.joinRequests ?? []).length : 0,
      openSettings,
    };
  }, [trip, user, me, photos, expenses, payments, docs, bookings, checklist, roadsBusy, openSettings]);

  if (trip === undefined) return <TripLoading stuck={stuck} onRetry={() => setAttempt((n) => n + 1)} />;
  // Isolation boundary: only members ever render a trip.
  if (!trip || !me || !data || !trip.memberUserIds.includes(user.id)) return <Unavailable />;
  // One "needs you" signal per tab: a number on To-do, a dot on Photos, nothing on Vault. Nothing is left to book once the trip is over.
  const badges = tabBadges({ meMemberId: me.id, members: trip.members, photos, bookings: tripPhase(trip, new Date()).phase === "done" ? [] : bookings });
  // The agency and its tour leaders get Manage and leave the group's own cost-splitting to the group
  const tabs = runsIt ? [MANAGE, ...TABS.filter((t) => t.key !== "expenses")] : TABS;
  const shown: TabKey = tabs.some((t) => t.key === tab) ? tab : "itinerary";

  return (
    <TripProvider value={data}>
      <div className="flex-1 flex flex-col overflow-hidden relative min-h-0 bg-warmbg">
        <div key={shown} className="flex-1 flex flex-col min-h-0 animate-fade-up [animation-duration:0.18s]">
          {shown === "manage" && <ManageTab />}
          {shown === "itinerary" && <ItineraryTab />}
          {shown === "photos" && <PhotosTab />}
          {shown === "todo" && <TodoTab />}
          {shown === "expenses" && <ExpensesTab />}
          {shown === "vault" && <VaultTab />}
        </div>

        <nav className="absolute bottom-0 inset-x-0 z-30 bg-card border-t border-line pb-[var(--safe-b)]">
          <div className="relative flex items-stretch px-1">
            {/* One pill that slides to the open tab */}
            <span
              aria-hidden
              className="absolute top-0 bottom-0 left-1 flex flex-col items-center justify-center gap-1 pointer-events-none transition-transform duration-500 [transition-timing-function:var(--ease-spring)] motion-reduce:transition-none"
              style={{ width: `calc((100% - 0.5rem) / ${tabs.length})`, transform: `translateX(${Math.max(0, tabs.findIndex((t) => t.key === shown)) * 100}%)` }}
            >
              <span className="w-14 h-8 rounded-full bg-orbit-50" />
              <span className="t-label invisible">.</span>
            </span>
            {tabs.map((t) => {
              const active = t.key === shown;
              // One nudge per thing: a missing ticket is listed in the Vault, without a second number on the bar
              const badge = t.key === "todo" ? badges.todo : t.key === "photos" ? badges.photos : null;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => switchTab(trip.id, t.key)}
                  aria-current={active ? "page" : undefined}
                  className={cn("relative flex-1 min-w-0 min-h-16 flex flex-col items-center justify-center gap-1 transition", active ? "text-orbit-700" : "text-muted hover:text-ink")}
                >
                  <span className="relative w-14 h-8 rounded-full flex items-center justify-center">
                    <Icon name={t.icon} className="w-[22px] h-[22px]" strokeWidth={active ? 2.2 : 1.9} />
                    {badge?.count ? (
                      <span className="absolute -top-1 right-1.5 min-w-5 h-5 px-1 rounded-full bg-gold-400 text-ongold t-label font-semibold flex items-center justify-center" aria-hidden>
                        {badge.count}
                      </span>
                    ) : badge?.dot ? (
                      <span className="absolute top-0 right-2.5 w-2.5 h-2.5 rounded-full bg-gold-400 ring-2 ring-card" aria-hidden />
                    ) : null}
                  </span>
                  <span className={cn("t-label", active ? "font-semibold" : "font-medium")}>{t.label}</span>
                  {badge && <span className="sr-only">, {badge.say}</span>}
                </button>
              );
            })}
          </div>
        </nav>

        <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <PaywallHost user={user} />
      </div>
    </TripProvider>
  );
}
