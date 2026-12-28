"use client";

import { asTravellerView, canEditPlan, canManage, canSeeDoc } from "@/lib/agency";
import { blockedMemberIds, syncBlocked, useBlocked } from "@/lib/safety";
import { useCallback, useMemo, useState, useEffect } from "react";
import { tripPhase } from "@/lib/dates";
import { useCollection, useStuck, useTrip } from "@/lib/hooks";
import { navigate, switchTab } from "@/lib/router";
import { patchTripUI, useTripUI } from "@/lib/ui-state";
import { noteTrip } from "@/lib/photos";
import { tabBadges } from "@/lib/tabBadges";
import type { AppUser, TabKey } from "@/lib/types";
import { Icon, type IconName } from "../ui/Icon";
import { Unreachable } from "../ui/Unreachable";
import { cn } from "../ui/cn";
import { seesPositions } from "@/lib/location/consent";
import { SharingMarker } from "../location/ShareLocation";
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
import { usePinSearch } from "./usePinSearch";
import { VaultTab } from "./VaultTab";

/**
 * Wide windows (768 px and up; a phone gets none of these classes). The trip keeps a comfortable column in the
 * middle of the window, or fills the pane beside an agency's departures table (components/desk), and the tabs
 * move from the bottom edge to a bar across the top, sized for a mouse.
 */
const WIDE_COLUMN = "md:w-full md:max-w-[40rem] md:mx-auto";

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
    <div className={cn("flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 bg-warmbg", WIDE_COLUMN)}>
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
    <div className={cn("flex-1 flex flex-col bg-warmbg", WIDE_COLUMN)} role="status" aria-label="Loading the trip">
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
  const allBookings = useCollection(tripId, "bookings");
  const checklist = useCollection(tripId, "checklist");
  const roadsBusy = useRoadRoutes(trip && canEditPlan(trip, user.id) ? trip : null);
  // Pins an import could not place are looked for again (usePinSearch.ts)
  usePinSearch(trip && canEditPlan(trip, user.id) ? trip : null);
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
  const [ui, setUI] = useTripUI(tripId);
  // "See it as a traveller" (lib/agency.ts asTravellerView): the screens get a client's rights until it is turned off
  const view = asTravellerView(!!trip && canManage(trip, user.id), !!trip && canEditPlan(trip, user.id), ui.asTraveller);
  const runsIt = view.runs;
  // Leaving the trip ends the preview
  useEffect(() => () => patchTripUI(tripId, { asTraveller: false }), [tripId]);
  // Private docs belong to whoever added them, and an agency ticket for one traveller is for them alone: filtered here, before any screen sees them.
  const docs = useMemo(
    () => allDocs.filter((d) => (d.visibility !== "private" || d.createdBy === user.id) && !blocked.includes(d.createdBy) && canSeeDoc(d, me?.id ?? "", user.id, runsIt)),
    [allDocs, user.id, blocked, me?.id, runsIt],
  );

  // On an agency trip the bookings are the agency's own work list (which hotel is still to pay, what is
  // chased): its clients don't see it and can't change it. The security rules refuse their writes too.
  const staff = view.canEdit;
  const bookings = useMemo(() => (staff ? allBookings : []), [staff, allBookings]);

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
      canEdit: view.canEdit,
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
  }, [trip, user, me, photos, expenses, payments, docs, bookings, checklist, roadsBusy, openSettings, view.canEdit]);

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
      <div data-trip-frame className="flex-1 flex flex-col overflow-hidden relative min-h-0 bg-warmbg md:bg-well md:@container/trip has-[[data-share-dock]>*]:[--share-bar:7.5rem]">
        {view.preview && (
          <div role="status" className="shrink-0 bg-navy text-white px-4 pt-[max(0.5rem,var(--safe-t))] pb-2 flex items-center gap-3">
            <p className="flex-1 min-w-0 t-label font-semibold">You are seeing this trip as your travellers do. Nothing can be changed here.</p>
            <button
              type="button"
              className="shrink-0 min-h-11 px-3 rounded-xl bg-white/15 t-label font-bold"
              onClick={() => {
                setUI({ asTraveller: false });
                switchTab(trip.id, "manage");
              }}
            >
              Back to Manage
            </button>
          </div>
        )}
        {/* Wide: a column; on Plan, when the map sits beside the days (desk/PlanAside), the two share a wider frame */}
        <div
          key={shown}
          className={cn(
            "flex-1 flex flex-col min-h-0 animate-fade-up [animation-duration:0.18s]",
            WIDE_COLUMN,
            "md:bg-warmbg @2xl/trip:border-x @2xl/trip:border-line md:has-[[data-plan-aside]]:max-w-[68rem] md:has-[[data-plan-aside]]:flex-row",
          )}
        >
          {shown === "manage" && <ManageTab />}
          {shown === "itinerary" && <ItineraryTab />}
          {shown === "photos" && <PhotosTab />}
          {shown === "todo" && <TodoTab />}
          {shown === "expenses" && <ExpensesTab />}
          {shown === "vault" && <VaultTab />}
        </div>

        {/* While my position is being shared this says so on every tab, with Stop. Sharing runs only while it is here. */}
        <div data-share-dock className="absolute z-20 inset-x-3 bottom-[calc(4.5rem+var(--safe-b))] md:bottom-3 mx-auto max-w-xl">
          <SharingMarker trip={trip} uid={user.id} audience={seesPositions(trip, user.id) ? "group" : "leader"} className="shadow-lift" />
        </div>

        <nav aria-label="Trip sections" className="absolute bottom-0 inset-x-0 z-30 bg-card border-t border-line pb-[var(--safe-b)] md:static md:order-first md:shrink-0 md:border-t-0 md:border-b md:pb-0">
          <div className={cn("relative flex items-stretch px-1", WIDE_COLUMN, "@2xl/trip:px-2 @2xl/trip:gap-1")}>
            {/* One pill that slides to the open tab */}
            <span
              aria-hidden
              className="absolute top-0 bottom-0 left-1 flex flex-col items-center justify-center gap-1 pointer-events-none transition-transform duration-500 [transition-timing-function:var(--ease-spring)] motion-reduce:transition-none @2xl/trip:hidden"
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
                  className={cn(
                    "relative flex-1 min-w-0 min-h-16 flex flex-col items-center justify-center gap-1 transition",
                    // Room for a row of labelled tabs: icon beside the word, the open tab filled, a hover for the rest
                    "@2xl/trip:min-h-12 @2xl/trip:my-1.5 @2xl/trip:flex-row @2xl/trip:gap-2 @2xl/trip:rounded-xl",
                    active ? "text-orbit-700 @2xl/trip:bg-orbit-50" : "text-muted hover:text-ink @2xl/trip:hover:bg-well",
                  )}
                >
                  <span className="relative w-14 h-8 rounded-full flex items-center justify-center @2xl/trip:w-auto @2xl/trip:h-auto">
                    <Icon name={t.icon} className="w-[22px] h-[22px]" strokeWidth={active ? 2.2 : 1.9} />
                    {badge?.count ? (
                      <span className="absolute -top-1 right-1.5 @2xl/trip:-top-2.5 @2xl/trip:-right-3.5 min-w-5 h-5 px-1 rounded-full bg-gold-400 text-ongold t-label font-semibold flex items-center justify-center" aria-hidden>
                        {badge.count}
                      </span>
                    ) : badge?.dot ? (
                      <span className="absolute top-0 right-2.5 @2xl/trip:-top-1 @2xl/trip:-right-1.5 w-2.5 h-2.5 rounded-full bg-gold-400 ring-2 ring-card" aria-hidden />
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
