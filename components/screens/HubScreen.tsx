"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { isAgencyOwner, useAgencyState } from "@/lib/agency";
import { PaymentRequired, useEntitlement } from "@/lib/billing";
import { addDays, nextLongWeekend, sortTripsByPhase, toISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { leadFirst } from "@/lib/homeTrip";
import { useMyJoinRequests, useMyTrips, useNow, useStuck } from "@/lib/hooks";
import { unreadOf } from "@/lib/activity";
import { asksOn, type FacedItem } from "@/lib/activityFaces";
import { repo } from "@/lib/repo";
import { localTripsForMigration, migrateLocalTripsToCloud } from "@/lib/repo/firebase";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import type { AppUser, Trip } from "@/lib/types";
import { saveScroll, savedScroll } from "@/lib/ui-state";
import { Dock, HeroText, PaperButton, PlaceHero } from "../paper";
import { toast, toastError } from "../ui/Toast";
import { Unreachable } from "../ui/Unreachable";
import { cn } from "../ui/cn";
import { resetTripStatusIcons, setPageIcons } from "../ui/statusIcons";
import { DemoTripsCard } from "./DemoTripsCard";
import { JoinOrbitSheet, OrbitEditorSheet, type TripDraft } from "./NewOrbitSheet";
import { ActivityFeeds, NotificationsScreen } from "./Notifications";
import { PaywallSheet } from "./PaywallSheet";
import { ProfileSheet } from "./ProfileSheet";
import { WrapUpCard } from "./WrapUpCard";
import { AtTop } from "./home/AtTop";
import { CoverSheet } from "./home/CoverSheet";
import { DatesEditor } from "./home/DatesEditor";
import { AlsoLive, LiveTrip } from "./home/LiveTrip";
import { NextTrip } from "./home/NextTrip";
import { CloudCard, Notices } from "./home/Notices";
import { OtherWays, PlaceTicket } from "./home/PlaceTicket";
import { Greeting } from "./home/TripHero";
import { ComingUp, Memories } from "./home/TripLists";
import { SampleTrip } from "./home/SampleTrip";
import { TripMenu } from "./home/TripMenu";
import { useNoLeftovers } from "./home/leftover";
import { startImportTrip } from "./startImport";
import "./home/home.css";

/** What New trip starts from on an empty Home: the place just typed and the next long weekend. Nothing is saved until Create trip. */
function weekendDraft(now: Date, place: string): TripDraft {
  return { name: "", place, ...nextLongWeekend(now), icon: "compass", color: "indigo", datesHint: "Suggested dates: tap to change them." };
}

/** The picture before there is a trip to show on it: plain navy, with the greeting already there */
/** As many trips are followed in full: each listens to its expenses, photos and papers. Someone who asks to join is seen on every trip. */
const FOLLOWED = 12;
const NO_PICTURE = { sources: [], photo: false };

export function HubScreen({ user }: { user: AppUser }) {
  const [attempt, setAttempt] = useState(0);
  const mine = useNoLeftovers(useMyTrips(user.id, attempt), user.id);
  const stuck = useStuck(mine === null, attempt);
  const { agency } = useAgencyState(user.id);
  // Trips this person runs as an agency live on the agency's own Home
  const trips = useMemo(() => (mine ? mine.filter((t) => !isAgencyOwner(t, user.id)) : mine), [mine, user.id]);
  const now = useNow(60_000);
  /** The New trip form: blank, or filled in from a suggestion */
  const [creating, setCreating] = useState<{ draft?: TripDraft } | null>(null);
  const [joining, setJoining] = useState(false);
  const [sample, setSample] = useState(false);
  /** Making the trip that an imported plan goes into */
  const [importing, setImporting] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const entitlement = useEntitlement(paywall ? user.id : null);
  const [coverFor, setCoverFor] = useState<Trip | null>(null);
  const [menuFor, setMenuFor] = useState<Trip | null>(null);
  const [datesFor, setDatesFor] = useState<Trip | null>(null);
  const [migrateProgress, setMigrateProgress] = useState<string | null>(null);
  const [migratedOnce, setMigratedOnce] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activity, setActivity] = useState<FacedItem[]>([]);
  const seenAt = useSyncExternalStore(subscribePrefs, () => getPrefs().notifSeenAt ?? 0, () => 0);
  const keepDemos = useSyncExternalStore(subscribePrefs, () => !!getPrefs().keepDemoTrips, () => true);
  // What was new when Notifications opened stays marked while it is open, or until "Mark all read"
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
      toastError(`Cloud move failed: ${(err as Error).message}`);
    } finally {
      setMigrateProgress(null);
    }
  }

  async function importPlan() {
    setCreating(null);
    setImporting(true);
    try {
      await startImportTrip(user);
    } catch (err) {
      if (err instanceof PaymentRequired) setPaywall(true);
      else toastError((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const live = leadFirst(
    sorted.filter((t) => tripPhase(t, now).phase === "live"),
    now,
  );
  const upcoming = sorted.filter((t) => tripPhase(t, now).phase === "upcoming");
  const past = sorted.filter((t) => tripPhase(t, now).phase === "done");
  const hero = live.length ? null : upcoming[0];
  const later = hero ? upcoming.slice(1) : upcoming;
  // Notifications follow the trips that matter now: live ones, everything that is coming up, and the last two
  const feedTrips = useMemo(() => {
    const cutoff = toISODate(addDays(now, -30));
    const recent = past.filter((t) => tripEndISO(t) >= cutoff).slice(0, 2);
    return [...live, ...upcoming, ...recent].slice(0, FOLLOWED);
  }, [live, upcoming, past, now]);
  const news = useMemo(() => [...activity, ...asksOn(sorted, feedTrips, user.id, now.getTime())].sort((a, b) => b.at - a.at), [activity, sorted, feedTrips, user.id, now]);
  // The trip that has just ended: money, a video, the next one. During another trip it can wait.
  const wrapUp = !live.length ? past.find((t) => tripEndISO(t) >= toISODate(addDays(now, -30))) : undefined;
  const unread = unreadOf(news, seenAt);

  // The status bar: clear, navy as soon as the picture's words move under it, or the page's own colour once the picture has gone
  const [strip, setStrip] = useState<"clear" | "photo" | "page">("clear");
  const page = useRef<HTMLDivElement>(null);
  const cap = useRef<HTMLDivElement>(null);
  const onScroll = () => {
    if (page.current && trips !== null) saveScroll("home", "hub", page.current.scrollTop);
    const picture = page.current?.querySelector<HTMLElement>(".pp-hero");
    if (!picture || !page.current) return;
    const top = page.current.scrollTop;
    setStrip(top > picture.offsetHeight - (cap.current?.offsetHeight ?? 0) - 40 ? "page" : top > 4 ? "photo" : "clear");
  };
  // With no trip ahead the picture is a light morning sky, in the dark theme too
  const sky = trips !== null && !live.length && !hero;
  // White over the picture, dark over the light sky, the theme's own over the page. Set again when Profile closes: the theme may have changed there
  useEffect(() => setPageIcons(strip === "page" ? "page" : sky ? "sky" : "photo"), [strip, sky, profileOpen]);
  const covered = !!creating || joining || sample || importing || paywall || profileOpen || notifOpen;
  useEffect(() => resetTripStatusIcons, []);
  // Back from a trip, Home is where it was left: its card is in view, and its picture can shrink back into it
  const loaded = trips !== null;
  useLayoutEffect(() => {
    if (!loaded || !page.current) return;
    page.current.scrollTop = savedScroll("home", "hub");
    onScroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const greetingFor = (bare: boolean) => (
    <>
    <Greeting
      bare={bare}
      user={user}
      now={now}
      unread={unread}
      // With no trip there is nothing to hear about
      onBell={
        sorted.length
          ? () => {
              setSeenAtOpen(seenAt);
              setNotifOpen(true);
              setPrefs({ notifSeenAt: Date.now() });
            }
          : undefined
      }
      onProfile={() => setProfileOpen(true)}
    />
    <AtTop trips={sorted} user={user} waiting={waiting} agency={agency} />
    </>
  );
  const greeting = greetingFor(false);
  // Rows of buttons that AtTop puts on the picture: the train's picture moves down for them
  const topRows = (sorted.some((t) => t.ownerId === user.id && t.joinRequests?.length) ? 1 : 0) + (waiting.length || agency ? 1 : 0);
  const startAt = (place: string) => setCreating({ draft: weekendDraft(now, place) });
  const first = live[0];
  // Right under the ticket: what only some people have. Nothing of it shows for most.
  const notices = (
    <Notices>
      {localPending.length > 0 && <CloudCard count={localPending.length} progress={migrateProgress} onMove={() => void moveToCloud()} />}
      {!keepDemos && trips && <DemoTripsCard trips={trips} uid={user.id} />}
    </Notices>
  );
  const wrap = wrapUp && (
    <Notices>
      <WrapUpCard key={wrapUp.id} trip={wrapUp} user={user} onNext={(draft) => setCreating({ draft })} />
    </Notices>
  );
  const common = { now, user };
  const cardActions = (t: Trip) => ({ onMenu: () => setMenuFor(t), onDates: () => setDatesFor(t) });

  return (
    <section className="relative flex-1 flex flex-col overflow-hidden bg-warmbg">
      <div ref={cap} className={cn("hm-cap", strip !== "clear" && `hm-cap-${strip === "photo" && sky ? "sky" : strip}`)} aria-hidden />
      <div ref={page} onScroll={onScroll} className="hm-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar">
        {trips === null ? (
          <>
            <PlaceHero picture={NO_PICTURE} className="hm-hero">
              {greeting}
              <HeroText>{null}</HeroText>
            </PlaceHero>
            {stuck ? (
              <div className="hm-still">
                <Unreachable title="Can't reach your trips" onRetry={() => setAttempt((n) => n + 1)} />
              </div>
            ) : (
              <div className="pp-card hm-wait" role="status" aria-label="Loading your trips" data-loading>
                <div className="animate-pulse" aria-hidden>
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            )}
            {notices}
          </>
        ) : first ? (
          <>
            <LiveTrip key={first.id} trip={first} greeting={greeting} {...common} {...cardActions(first)}>
              {notices}
            </LiveTrip>
            {live.slice(1).map((t) => (
              <AlsoLive key={t.id} trip={t} {...common} {...cardActions(t)} />
            ))}
            <ComingUp title="Coming up" trips={upcoming} {...common} onDates={setDatesFor} />
          </>
        ) : hero ? (
          <>
            <NextTrip key={hero.id} trip={hero} greeting={greeting} {...common} {...cardActions(hero)}>
              {notices}
              {wrap}
            </NextTrip>
            <ComingUp title="Later" trips={later} {...common} onDates={setDatesFor} />
          </>
        ) : (
          <>
            <PlaceTicket greeting={greetingFor(true)} rows={topRows} name={user.name} covered={covered} onStart={startAt} />
            {notices}
            {wrap}
            <OtherWays busy={importing} onImport={() => void importPlan()} onJoin={() => setJoining(true)} onSample={past.length ? undefined : () => setSample(true)} />
          </>
        )}
        <Memories trips={past} now={now} />
        <div className="h-7" />
      </div>

      {/* One thing to do here, and one quiet way in for the person who was sent a code. With no trip ahead the ticket and the rows above are those two ways. */}
      {(first || hero || (trips === null && stuck)) && (
        <Dock>
          {/* "Import a plan" from New trip makes its trip first: it says so here, where the finger was */}
          <PaperButton tone="navy" icon={importing ? undefined : "plus"} aria-disabled={importing || undefined} aria-busy={importing || undefined} onClick={() => !importing && setCreating({})}>
            {importing && <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden />}
            <span role="status">{importing ? "Getting ready…" : "New trip"}</span>
          </PaperButton>
          <PaperButton tone="text" onClick={() => setJoining(true)}>
            Join with code
          </PaperButton>
        </Dock>
      )}

      {creating && <OrbitEditorSheet user={user} draft={creating.draft} onImport={creating.draft ? undefined : () => void importPlan()} onClose={() => setCreating(null)} />}
      {paywall && (
        <PaywallSheet
          user={user}
          reason="new-trip"
          entitlement={entitlement}
          onClose={() => setPaywall(false)}
          onDone={() => {
            setPaywall(false);
            void importPlan();
          }}
        />
      )}
      {sample && (
        <SampleTrip
          now={now}
          onClose={() => setSample(false)}
          onStart={() => {
            setSample(false);
            setCreating({});
          }}
        />
      )}
      {joining && <JoinOrbitSheet user={user} onClose={() => setJoining(false)} />}
      {coverFor && <CoverSheet trip={coverFor} onClose={() => setCoverFor(null)} />}
      {menuFor && <TripMenu trip={menuFor} now={now} user={user} onClose={() => setMenuFor(null)} onCover={() => setCoverFor(menuFor)} onDates={() => setDatesFor(menuFor)} />}
      {datesFor && <DatesEditor trip={datesFor} onClose={() => setDatesFor(null)} />}
      {profileOpen && <ProfileSheet user={user} onClose={() => setProfileOpen(false)} />}
      {notifOpen && (
        <NotificationsScreen
          items={news}
          trips={feedTrips}
          now={now}
          userId={user.id}
          seenAt={seenAtOpen}
          onSeen={setSeenAtOpen}
          onClose={() => setNotifOpen(false)}
        />
      )}
      <ActivityFeeds trips={feedTrips} userId={user.id} seenAt={notifOpen ? seenAtOpen : seenAt} onChange={setActivity} />
    </section>
  );
}
