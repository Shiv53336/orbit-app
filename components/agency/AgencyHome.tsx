"use client";

import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { activityFor } from "@/lib/activity";
import { withFaces, type FacedItem } from "@/lib/activityFaces";

import { agencyTotals, agencyTrips, openAgencySetup, setHomeMode, tripAgency, type Agency } from "@/lib/agency";
import { bookingTrips } from "@/lib/clientTrip";
import { addDays, fmtTime, sortTripsByPhase, toISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { DESK_MIN } from "@/lib/desk";
import { useMyTrips, useNow, useStuck } from "@/lib/hooks";
import { liveStop } from "@/lib/liveStop";
import { formatMoney } from "@/lib/money";
import { doToday } from "@/lib/people";
import { stopPlace } from "@/lib/planText";
import { navigate } from "@/lib/router";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import type { AppUser, Trip } from "@/lib/types";
import { useMinWidth } from "../desk/useMinWidth";
import { Dock, PaperButton, PaperHead, PaperRow, Ticket } from "../paper";
import { ActivityFeeds, NotificationsScreen } from "../screens/Notifications";
import { Icon, type IconName } from "../ui/Icon";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { Unreachable } from "../ui/Unreachable";
import { andList as names } from "@/lib/crew";
import "./home.css";
import { AllTrips } from "./home/AllTrips";
import { LeadersPage } from "./leaders/LeadersPage";
import { PhotoCreditsLine, PictureCredits } from "./home/credits";
import { AgencyBar, PlainHero, TripHero } from "./home/Hero";
import { finishedLine, joinedLine, MiniTicket } from "./home/MiniTicket";
import { Needs, openDoToday } from "./home/Needs";
import { CountdownTicket, LiveTicket } from "./home/TodayTicket";
import { TripMenu } from "./home/TripMenu";
import { NewClientTrip, type NewTripStart } from "./newtrip/NewClientTrip";

export { TODO_ICON, openDoToday } from "./home/Needs";

/**
 * Starting a client trip, in three steps (newtrip/NewClientTrip.tsx). The phone's home and the desk
 * (components/desk) both start trips this way. `trips` are the agency's own, for "copy an earlier trip".
 * `startFrom` opens it with the first question already answered: from an itinerary, or from blank.
 */
export function useNewTrip(user: AppUser, agency: Agency, trips: Trip[]): { start: () => void; copy: (from?: string) => void; startFrom: (how: "import" | "sample" | "blank") => void; sheets: ReactNode } {
  const [open, setOpen] = useState<NewTripStart | null>(null);
  const stamp = useMemo(() => tripAgency(agency, user.id), [agency, user.id]);
  return {
    start: () => setOpen({}),
    copy: (from) => setOpen({ copy: from }),
    startFrom: (how) => setOpen({ how }),
    sheets: open && <NewClientTrip user={user} stamp={stamp} trips={trips} start={open} onClose={() => setOpen(null)} />,
  };
}

const manage = (t: Trip) => navigate({ name: "trip", tripId: t.id, tab: "manage" });
const rollCall = (t: Trip) => openDoToday({ trip: t, kind: "roll" });

/** Trips shown before "See all": enough to see what is next without a page that never ends */
const COMING = 5;
const FINISHED = 3;

/** One way to start a trip, in the list under the first ticket */
function Way({ icon, title, text, onClick }: { icon: IconName; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}>
      <Icon name={icon} strokeWidth={1.9} />
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
      <Icon name="chevronRight" strokeWidth={1.9} />
    </button>
  );
}

/** What another live trip is doing: its next stop, and when */
function liveLine(trip: Trip, now: Date): string {
  const at = liveStop(trip, now);
  if (at?.stop) return at.here ? `Now: ${stopPlace(at.stop, false)}` : `${fmtTime(at.stop.time)}: ${stopPlace(at.stop, false)}`;
  return at?.count ? "Today's plan is done" : "Nothing planned today";
}

/**
 * Notifications for the agency: what others did on the trips that matter now, and everyone waiting to be let in
 * on any trip, since an agency approves who joins.
 */
function useNews(trips: Trip[], live: Trip[], upcoming: Trip[], past: Trip[], uid: string, now: Date) {
  const [activity, setActivity] = useState<FacedItem[]>([]);
  const feed = useMemo(() => {
    const since = toISODate(addDays(now, -30));
    return [...live.slice(0, 3), ...upcoming.slice(0, 2), ...past.filter((t) => tripEndISO(t) >= since).slice(0, 1)].slice(0, 5);
  }, [live, upcoming, past, now]);
  const items = useMemo(() => {
    const followed = new Set(feed.map((t) => t.id));
    const asking = trips.filter((t) => !followed.has(t.id) && t.joinRequests?.length).flatMap((t) => {
      const none = { expenses: [], docs: [], photos: [], bookings: [] };
      return withFaces(activityFor(t, uid, none, now.getTime()), t, none).filter((a) => a.request);
    });
    return [...activity, ...asking].sort((a, b) => b.at - a.at);
  }, [activity, feed, trips, uid, now]);
  return { items, feeds: <ActivityFeeds trips={feed} userId={uid} onChange={setActivity} /> };
}

function AgencyHomePhone({ user, agency }: { user: AppUser; agency: Agency }) {
  const [attempt, setAttempt] = useState(0);
  const all = useMyTrips(user.id, attempt);
  const stuck = useStuck(all === null, attempt);
  const now = useNow(60_000);
  const [menu, setMenu] = useState(false);
  const [tripMenu, setTripMenu] = useState(false);
  const [everyTrip, setEveryTrip] = useState(false);
  const [leaders, setLeaders] = useState(false);
  const [news, setNews] = useState<{ seenAt: number } | null>(null);
  const seenAt = useSyncExternalStore(subscribePrefs, () => getPrefs().notifSeenAt ?? 0, () => 0);

  const trips = useMemo(() => sortTripsByPhase(agencyTrips(all ?? [], user.id), now), [all, user.id, now]);
  const todo = useMemo(() => doToday(trips, now, (n, t) => formatMoney(n, t.pay?.currency ?? "INR")), [trips, now]);
  const [live, upcoming, past] = useMemo(() => (["live", "upcoming", "done"] as const).map((phase) => trips.filter((t) => tripPhase(t, now).phase === phase)), [trips, now]);
  const watched = useMemo(() => bookingTrips(trips, now), [trips, now]);
  const { items, feeds } = useNews(trips, live, upcoming, past, user.id, now);
  const newTrip = useNewTrip(user, agency, trips);
  const totals = useMemo(() => agencyTotals(trips, now), [trips, now]);
  const going = totals.live + totals.upcoming;

  // The one trip on the picture: on today, else the next to leave
  const top = live[0] ?? upcoming[0] ?? null;
  const coming = live.length ? upcoming : upcoming.slice(1);
  const loading = all === null;
  const unread = items.filter((a) => a.at > seenAt).length;

  const bar = (
    <AgencyBar
      agency={agency}
      now={now}
      news={trips.length ? unread : null}
      onNews={() => {
        // What was new when the sheet opened stays marked while it's open
        setNews({ seenAt });
        setPrefs({ notifSeenAt: Date.now() });
      }}
      onAgency={() => setMenu(true)}
    />
  );

  return (
    <section className="ah-page relative flex-1 min-h-0 flex flex-col overflow-hidden bg-warmbg text-ink">
      <div data-agency-home className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar">
        {loading ? (
          <>
            <PlainHero bar={bar} title={stuck ? "Your client trips" : "Opening your trips"} sub={stuck ? "Orbit can't load them now." : "One moment."} />
            {stuck ? (
              <div className="relative z-[2] -mt-10 px-4">
                <Unreachable title="Can't reach your trips" onRetry={() => setAttempt((n) => n + 1)} />
              </div>
            ) : (
              <Ticket label="Loading your trips">
                <div className="ah-wait" aria-hidden>
                  <i className="shimmer w-1/3" />
                  <i className="shimmer w-3/4" />
                  <i className="shimmer w-1/2" />
                </div>
              </Ticket>
            )}
          </>
        ) : top ? (
          <>
            <TripHero trip={top} now={now} bar={bar} onOpen={() => manage(top)} onMenu={() => setTripMenu(true)} />
            {live.length ? (
              <LiveTicket trip={top} now={now} onRollCall={() => rollCall(top)} onOpen={() => manage(top)} />
            ) : (
              <CountdownTicket trip={top} now={now} onRemind={() => openDoToday({ trip: top, kind: "join" })} onOpen={() => manage(top)} />
            )}
            {live.length > 1 && (
              <section aria-labelledby="ah-also" className="pp-blk">
                <PaperHead id="ah-also" title="Also on today" side={`${live.length - 1} trip${live.length === 2 ? "" : "s"}`} />
                {live.slice(1).map((t) => {
                  const p = tripPhase(t, now);
                  return <MiniTicket key={t.id} trip={t} day={p.phase === "live" ? p.day : undefined} live line={liveLine(t, now)} act={{ icon: "flag", label: `Roll call for ${t.name}`, onClick: () => rollCall(t) }} onOpen={() => manage(t)} />;
                })}
              </section>
            )}
            <Needs todo={todo} trips={watched} now={now} />
            {coming.length > 0 && (
              <section aria-labelledby="ah-coming" className="pp-blk">
                <PaperHead id="ah-coming" title="Coming up" side={`${coming.length} trip${coming.length === 1 ? "" : "s"}`} />
                {coming.slice(0, COMING).map((t) => (
                  <MiniTicket key={t.id} trip={t} line={joinedLine(t)} onOpen={() => manage(t)} />
                ))}
              </section>
            )}
          </>
        ) : (
          <>
            <PlainHero bar={bar} title={past.length ? "Plan your next client trip" : "Bring your first client trip"} sub="It takes a few minutes." />
            <Ticket
              label="Start with an itinerary"
              stub={
                <PaperButton tone="gold" className="w-full" onClick={() => newTrip.startFrom("import")}>
                  Import my itinerary
                </PaperButton>
              }
            >
              <h3 className="pp-tk-title ah-alone">Use the itinerary you have</h3>
              <p className="pp-note ah-lead">A PDF, a photo or a WhatsApp message becomes their day-by-day plan.</p>
            </Ticket>
            <section aria-labelledby="ah-ways" className="pp-blk">
              <PaperHead id="ah-ways" title="Or start another way" />
              <div className="ah-ways">
                <Way icon="pencil" title="Start from blank" text="Pick places and build the days" onClick={() => newTrip.startFrom("blank")} />
                <Way icon="map" title="Try a sample itinerary" text="Two days in Varanasi, to see how it works" onClick={() => newTrip.startFrom("sample")} />
              </div>
            </section>
            {/* Money can still be owed on a trip that is over */}
            {todo.length > 0 && <Needs todo={todo} trips={watched} now={now} />}
          </>
        )}
        {past.length > 0 && (
          <section aria-labelledby="ah-past" className="pp-blk">
            <PaperHead id="ah-past" title="Finished" side={`${past.length} trip${past.length === 1 ? "" : "s"}`} />
            {past.slice(0, FINISHED).map((t) => (
              <MiniTicket key={t.id} trip={t} line={finishedLine(t, now)} act={{ icon: "copy", label: `Copy ${t.name} as a new trip`, onClick: () => newTrip.copy(t.id) }} onOpen={() => manage(t)} />
            ))}
          </section>
        )}
        {trips.length > 1 && (
          <div className="px-5 pt-4">
            <PaperRow onClick={() => setEveryTrip(true)}>
              {trips.length > COMING ? `Search all ${trips.length} trips` : `See all ${trips.length} trips`}
            </PaperRow>
          </div>
        )}
        <PhotoCreditsLine />
        <div className="ah-foot" />
      </div>

      {/* With no trip yet, the ticket above has every way to start one */}
      {(loading || trips.length > 0) && (
        <Dock>
          <PaperButton tone="navy" icon="plus" onClick={newTrip.start}>
            New client trip
          </PaperButton>
          <PaperButton tone="text" className="ah-own" onClick={() => setHomeMode(user.id, "own")}>
            My own trips
          </PaperButton>
        </Dock>
      )}

      {feeds}
      {newTrip.sheets}
      {leaders && <LeadersPage user={user} onClose={() => setLeaders(false)} />}
      {news && <NotificationsScreen items={items} trips={trips} now={now} userId={user.id} seenAt={news.seenAt} onSeen={(at) => setNews({ seenAt: at })} onClose={() => setNews(null)} />}
      {tripMenu && top && <TripMenu trip={top} onCopy={() => newTrip.copy(top.id)} onClose={() => setTripMenu(false)} />}
      {everyTrip && (
        <AllTrips
          trips={trips}
          now={now}
          onCopy={(id) => {
            setEveryTrip(false);
            newTrip.copy(id);
          }}
          onClose={() => setEveryTrip(false)}
        />
      )}
      {menu && (
        <Sheet
          open
          onClose={() => setMenu(false)}
          title={
            <>
              <span className="block [overflow-wrap:anywhere]">{agency.name}</span>
              <span className="block t-label font-semibold text-muted mt-0.5">{[agency.city, going ? `${going} trip${going === 1 ? "" : "s"} on or coming up, ${totals.travellers} traveller${totals.travellers === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") || "Travel agency"}</span>
            </>
          }
        >
          <MenuCard>
            <MenuRow
              icon="pencil"
              label="Agency details"
              sub="Name, logo, city and contact number"
              onClick={() => {
                setMenu(false);
                openAgencySetup(user.id, true);
              }}
            />
            <MenuRow
              icon="flag"
              label="Tour leaders"
              sub={agency.crew?.length ? names(agency.crew.map((c) => c.name)) : "The people who travel with your groups"}
              onClick={() => {
                setMenu(false);
                setLeaders(true);
              }}
            />
            <MenuRow
              icon="compass"
              label="My own trips"
              sub="Trips you take yourself, outside the agency"
              onClick={() => {
                setMenu(false);
                setHomeMode(user.id, "own");
              }}
            />
          </MenuCard>
          <p className="t-label text-muted mt-3 px-1">Changes to the name, number or logo show on new trips and on trips still to come or under way. Finished trips keep what they had.</p>
        </Sheet>
      )}
    </section>
  );
}

/**
 * The agency's home. On a window 1024 px or wider the desk (components/desk, drawn by the shell) is the
 * agency's home instead: its rail and departures table, so this screen steps aside.
 */
export function AgencyHome({ user, agency }: { user: AppUser; agency: Agency }) {
  const desk = useMinWidth(DESK_MIN);
  if (desk) return null;
  return (
    <PictureCredits>
      <AgencyHomePhone user={user} agency={agency} />
    </PictureCredits>
  );
}
