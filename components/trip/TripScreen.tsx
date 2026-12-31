"use client";

import { asTravellerView, canEditPlan, canManage, canSeeDoc } from "@/lib/agency";
import { linesFor } from "@/lib/checklist";
import { blockedMemberIds, syncBlocked, useBlocked } from "@/lib/safety";
import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import { useFit } from "../ui/useFit";
import { tripPhase } from "@/lib/dates";
import { useCollection, useLoadedCollection, useStuck, useTrip } from "@/lib/hooks";
import { navigate, switchTab } from "@/lib/router";
import { patchTripUI, useTripUI } from "@/lib/ui-state";
import { photosNow } from "@/lib/album";
import { noteTrip, resumeAdding } from "@/lib/photos";
import { tabBadges } from "@/lib/tabBadges";
import type { AppUser, TabKey } from "@/lib/types";
import { Unreachable } from "../ui/Unreachable";
import { PaperButton, RoundButton, Ticket } from "../paper";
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
import { hintLanguage } from "../ui/languages";
import { resetTripStatusIcons } from "./parts";
import { TabSign } from "./TabSign";
import { Tips } from "./Tips";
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
const MANAGE: { key: TabKey; label: string } = { key: "manage", label: "Manage" };

const TABS: { key: TabKey; label: string }[] = [
  { key: "itinerary", label: "Plan" },
  { key: "todo", label: "To-do" },
  { key: "photos", label: "Photos" },
  { key: "expenses", label: "Expenses" },
  { key: "vault", label: "Vault" },
];

function Unavailable() {
  return (
    <div className={cn("flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 bg-warmbg", WIDE_COLUMN)}>
      <Ticket flat className="w-full max-w-sm !mx-0 !mt-0 text-left" label="This trip isn't available" stub={<PaperButton tone="gold" className="w-full" onClick={() => navigate({ name: "hub" }, { replace: true })}>Back to Home</PaperButton>}>
        <h2 className="pp-tk-title !mt-0">This trip isn&apos;t available</h2>
        <p className="pp-note">It was deleted, or you&apos;re not a member. Trips are private: join with the invite code to see one.</p>
      </Ticket>
    </div>
  );
}

/** Shown while the trip loads (first open after install, or a slow network), so the screen never looks frozen. */
function TripLoading({ stuck, onRetry }: { stuck: boolean; onRetry: () => void }) {
  return (
    <div className={cn("flex-1 flex flex-col bg-warmbg", WIDE_COLUMN)} role="status" aria-label="Loading the trip">
      {/* The page as it will be: the picture, the ticket over it, the days */}
      <div className="pp-hero pp-hero-sm">
        <div className="px-3 pt-2">
          <RoundButton label="Back to Home" icon="chevronLeft" onClick={() => navigate({ name: "hub" }, { replace: true })} />
        </div>
        <div className="pp-hero-text space-y-2.5 !pt-0">
          <div className="h-7 w-52 rounded-lg bg-white/15 animate-pulse" />
          <div className="h-4 w-32 rounded-lg bg-white/15 animate-pulse" />
        </div>
      </div>
      {stuck ? (
        <div className="relative z-[2] -mt-10 mx-4">
          <Unreachable title="Can't reach this trip" onRetry={onRetry} />
        </div>
      ) : (
        <Ticket>
          <div className="h-[76px] flex items-center gap-3.5">
            <span className="w-[76px] h-[76px] rounded-2xl bg-well animate-pulse" />
            <p className="t-body text-muted">Loading your trip…</p>
          </div>
        </Ticket>
      )}
      {!stuck && (
        <div className="px-4 pt-6 space-y-2.5" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="pp-card h-[94px] animate-pulse" />
          ))}
        </div>
      )}
    </div>
  );
}

export function TripScreen({ tripId, tab, user }: { tripId: string; tab: TabKey; user: AppUser }) {
  const [attempt, setAttempt] = useState(0);
  const trip = useTrip(tripId, attempt);
  const stuck = useStuck(trip === undefined, attempt);
  const planLanguage = trip?.planLanguage;
  useEffect(() => {
    hintLanguage(planLanguage);
    return () => hintLanguage(undefined);
  }, [planLanguage]);
  const allPhotos = useCollection(tripId, "photos");
  // null until the first answer: an empty list and one still on its way say different things in Expenses
  const loaded = useLoadedCollection(tripId, "expenses");
  const expenses = useMemo(() => loaded ?? [], [loaded]);
  const payments = useCollection(tripId, "payments");
  const allDocs = useCollection(tripId, "docs");
  const allBookings = useCollection(tripId, "bookings");
  const allLines = useCollection(tripId, "checklist");
  const roadsBusy = useRoadRoutes(trip && canEditPlan(trip, user.id) ? trip : null);
  // Pins an import could not place are looked for again (usePinSearch.ts)
  const pinSearch = usePinSearch(trip && canEditPlan(trip, user.id) ? trip : null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // People this person has blocked: their photos and shared files never reach a screen.
  const blocked = useBlocked(user.id);
  useEffect(() => {
    void syncBlocked(user.id);
  }, [user.id]);
  const hiddenMembers = useMemo(() => blockedMemberIds(trip?.members ?? [], blocked), [trip?.members, blocked]);
  const photos = useMemo(() => {
    const now = photosNow(allPhotos, trip?.members ?? []);
    return hiddenMembers.size ? now.filter((p) => !hiddenMembers.has(p.uploaderMemberId)) : now;
  }, [allPhotos, hiddenMembers, trip?.members]);
  // Photos waiting on this phone go up once there's room (a pass, or someone deleted some)
  useEffect(() => {
    if (trip) noteTrip(trip, allPhotos.length);
  }, [trip, allPhotos.length]);
  const me = trip?.members.find((m) => m.userId === user.id);
  /** The tab tapped last, and which tap it was: its sign draws itself once for each */
  const [tapped, setTapped] = useState<{ key: TabKey | null; n: number }>({ key: null, n: 0 });
  // The names in the bar at the foot: all five of one size, clear of each other at any text size
  const tabRow = useFit<HTMLDivElement>(!!trip && !!me, me && trip ? canManage(trip, user.id) : 0);
  // Photos that were still being added when Orbit was closed: go on with them
  const resumed = useRef("");
  useEffect(() => {
    if (!trip || !me || resumed.current === tripId) return;
    resumed.current = tripId;
    void resumeAdding(trip);
  }, [trip, me, tripId]);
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

  // On an agency trip each traveller has ticks of their own, and the agency's own jobs stay with it (lib/checklist.ts)
  const checklist = useMemo(() => (trip ? linesFor(trip, allLines, user.id, runsIt) : allLines), [trip, allLines, user.id, runsIt]);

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
      photoCount: allPhotos.length,
      expenses,
      expensesLoading: !loaded,
      payments,
      docs,
      bookings,
      checklist,
      roadsBusy,
      pinSearch,
      pendingRequests: isOwner ? (trip.joinRequests ?? []).length : 0,
      openSettings,
    };
  }, [trip, user, me, photos, allPhotos.length, expenses, loaded, payments, docs, bookings, checklist, roadsBusy, pinSearch, openSettings, view.canEdit]);

  if (trip === undefined) return <TripLoading stuck={stuck} onRetry={() => setAttempt((n) => n + 1)} />;
  // Isolation boundary: only members ever render a trip.
  if (!trip || !me || !data || !trip.memberUserIds.includes(user.id)) return <Unavailable />;
  // One "needs you" signal per tab: a number on To-do, a dot on Photos, nothing on Vault. Nothing is left to book once the trip is over.
  const badges = tabBadges({ meMemberId: me.id, members: trip.members, photos, ...(tripPhase(trip, new Date()).phase === "done" ? { bookings: [] } : { bookings, checklist }) });
  // The agency and its tour leaders get Manage and leave the group's own cost-splitting to the group
  const tabs = runsIt ? [MANAGE, ...TABS.filter((t) => t.key !== "expenses")] : TABS;
  const shown: TabKey = tabs.some((t) => t.key === tab) ? tab : "itinerary";

  return (
    <TripProvider value={data}>
      <div data-trip-frame className="flex-1 flex flex-col overflow-hidden relative min-h-0 bg-warmbg md:bg-well md:@container/trip has-[[data-share-dock]>*]:[--share-bar:7.5rem]">
        {view.preview && (
          <div role="status" className="shrink-0 bg-navy text-white px-4 pt-[max(0.5rem,var(--safe-t))] pb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* The button goes under the words when they have no room beside it */}
            <p className="flex-[1_1_12em] min-w-0 t-label font-semibold">You are seeing this trip as your travellers do. Nothing can be changed here.</p>
            <button
              type="button"
              className="shrink-0 ml-auto min-h-11 px-3 rounded-xl bg-white/15 t-label font-bold"
              onClick={() => {
                setUI({ asTraveller: false });
                switchTab(trip.id, "manage");
              }}
            >
              Back to Manage
            </button>
          </div>
        )}
        {/* What comes in with a tab is everything under its picture, never the picture (paper.css) */}
        {/* Wide: a column; on Plan, when the map sits beside the days (desk/PlanAside), the two share a wider frame */}
        <div
          key={shown}
          data-trip-page
          className={cn(
            "flex-1 flex flex-col min-h-0",
            WIDE_COLUMN,
            // The navy line above already leaves room for the phone's clock: once is enough
            view.preview && "[--safe-t:0px]",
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

        <nav data-trip-tabs aria-label="Trip sections" className="absolute bottom-0 inset-x-0 z-30 bg-card border-t border-line pb-[var(--safe-b)] md:static md:order-first md:shrink-0 md:border-t-0 md:border-b md:pb-0">
          <div ref={tabRow} className={cn("relative flex items-stretch px-1", WIDE_COLUMN, "@2xl/trip:px-2 @2xl/trip:gap-1")}>
            {tabs.map((t) => {
              const active = t.key === shown;
              // One nudge per thing: a missing ticket is listed in the Vault, without a second number on the bar
              const badge = t.key === "todo" ? badges.todo : t.key === "photos" ? badges.photos : null;
              return (
                <button
                  key={t.key}
                  type="button"
                  data-tab={t.key}
                  onClick={() => {
                    setTapped((was) => ({ key: t.key, n: was.n + 1 }));
                    switchTab(trip.id, t.key);
                  }}
                  aria-current={active ? "page" : undefined}
                  // Room for a row of labelled tabs on a wide window: icon beside the word, the open tab filled, a hover for the rest
                  className={cn("pp-tb @2xl/trip:min-h-12 @2xl/trip:my-1.5 @2xl/trip:flex-row @2xl/trip:gap-2 @2xl/trip:rounded-xl", active ? "@2xl/trip:bg-orbit-50" : "hover:text-ink @2xl/trip:hover:bg-well")}
                >
                  {/* The open tab is told by its colour, its weight and a touch of gold: no pill behind it */}
                  <span className="relative w-full h-6 flex items-center justify-center @2xl/trip:w-auto @2xl/trip:h-auto">
                    <TabSign key={tapped.key === t.key ? tapped.n : 0} tab={t.key} open={active} draw={tapped.key === t.key} className="w-6 h-6 @2xl/trip:w-5 @2xl/trip:h-5" />
                    {badge?.count ? (
                      <span className="pp-tb-n" aria-hidden>
                        {badge.count}
                      </span>
                    ) : badge?.dot ? (
                      <span className="absolute -top-0.5 left-[calc(50%+10px)] w-2.5 h-2.5 rounded-full bg-gold-400 ring-2 ring-card" aria-hidden />
                    ) : null}
                  </span>
                  <span className="pp-tb-l">
                    <span data-fit>{t.label}</span>
                  </span>
                  {badge && <span className="sr-only">, {badge.say}</span>}
                </button>
              );
            })}
          </div>
        </nav>

        {/* A first trip: a friend points at one thing at a time. Not while the agency looks at it as a traveller */}
        {!view.preview && <Tips key={trip.id} tab={shown} />}

        <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <PaywallHost user={user} />
      </div>
    </TripProvider>
  );
}
