"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { activityFor } from "@/lib/activity";
import { byDay, splitActivity, stillAhead, withFaces, type FacedItem } from "@/lib/activityFaces";
import { canEditPlan } from "@/lib/agency";
import { bookingStatus, statusPatch } from "@/lib/bookings";
import { dayDate, fmtMonthDay, fmtTime, fmtWeekdayMonthDay, todayIndex, toISODate } from "@/lib/dates";
import { fmtKm, mapsPlaceUrl } from "@/lib/geo";
import { oneLine } from "@/lib/homeTrip";
import { useBlobUrl, useCollection, useLoadedCollection, useNow, useOnline } from "@/lib/hooks";
import { WIDE_MIN } from "@/lib/desk";
import { isNative } from "@/lib/native";
import { OWE_LATER_MS, oweItems, oweTime } from "@/lib/owe";
import { usePlanEnglish } from "@/lib/planText";
import { creditLine, photoKey } from "@/lib/placePhoto";
import { askPush, pushState } from "@/lib/push";
import { repo } from "@/lib/repo";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { tripMinutes } from "@/lib/tripClock";
import type { Booking, Stop, Trip, UserId } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { usePlacePhotos } from "@/lib/usePlacePhotos";
import { Img, PaperButton, RoundButton, TripThumb, paperBtn, useTripPicture } from "../paper";
import { isMinWidth } from "../desk/useMinWidth";
import { Face } from "../trip/info/rows";
import { Icon } from "../ui/Icon";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { useOverlayStatusIcons } from "../ui/statusIcons";
import { CreditsLine, creditFor, useCredits, useReportCredit, type OnCredit } from "./home/Credits";
import { JoinCard } from "./home/JoinCard";
import { HomeIcon } from "./home/icons";
import { leaveCard } from "./home/leave";
import { openTrip } from "./home/open";
import "./home/home.css";

/** Watches one trip and reports what others did in it. Renders nothing. */
function TripFeed({ trip, userId, onItems }: { trip: Trip; userId: UserId; onItems: (tripId: string, items: FacedItem[]) => void }) {
  const expenses = useCollection(trip.id, "expenses");
  const docs = useCollection(trip.id, "docs");
  const photos = useCollection(trip.id, "photos");
  const bookings = useCollection(trip.id, "bookings");
  const moneyLog = useCollection(trip.id, "moneyLog");
  // Money still owed counts from the last day on; "Later" puts it off for a day (yes or no here, so the list isn't made again every minute)
  const payments = useLoadedCollection(trip.id, "payments");
  const now = useNow(60_000);
  const later = useSyncExternalStore(subscribePrefs, () => getPrefs().oweLater?.[trip.id] ?? 0, () => 0);
  const settle = oweTime(trip, now) && later <= now.getTime();
  const items = useMemo(() => {
    const data = { expenses, docs, photos, bookings, moneyLog };
    return [...withFaces(activityFor(trip, userId, data, Date.now()), trip, data), ...(settle && payments ? oweItems(trip, userId, expenses, payments) : [])];
  }, [trip, userId, expenses, docs, photos, bookings, moneyLog, payments, settle]);
  useEffect(() => onItems(trip.id, items), [trip.id, items, onItems]);
  return null;
}

/** Collects activity across the trips that matter right now (live and coming up). */
export function ActivityFeeds({ trips, userId, onChange }: { trips: Trip[]; userId: UserId; onChange: (items: FacedItem[]) => void }) {
  const [byTrip, setByTrip] = useState<Record<string, FacedItem[]>>({});
  const [report] = useState(() => (tripId: string, items: FacedItem[]) => setByTrip((m) => (m[tripId] === items ? m : { ...m, [tripId]: items })));
  const ids = trips.map((t) => t.id).join(",");
  useEffect(() => {
    const keep = new Set(ids.split(","));
    onChange(
      Object.entries(byTrip)
        .filter(([id]) => keep.has(id))
        .flatMap(([, items]) => items)
        .sort((a, b) => b.at - a.at),
    );
  }, [byTrip, ids, onChange]);
  return (
    <>
      {trips.map((t) => (
        <TripFeed key={t.id} trip={t} userId={userId} onItems={report} />
      ))}
    </>
  );
}

/**
 * Whether this phone gets alerts. "ask": it can be turned on here. "off": it was refused, so only the phone's own
 * settings can change it. null in a browser, and until the phone has answered: Orbit can't know, so nothing is said.
 */
function useAlerts(): ["on" | "ask" | "off" | null, (s: "on" | "off") => void] {
  const [state, setState] = useState<"on" | "ask" | "off" | null>(null);
  useEffect(() => {
    let alive = true;
    void pushState().then((s) => alive && setState(s === "off" && !(isNative() && repo().kind === "firebase") ? null : s));
    return () => {
      alive = false;
    };
  }, []);
  return [state, setState];
}

/**
 * A full screen over Home: focus goes to its heading, what is behind it can't be reached, and both are put back on
 * closing. On a wide window it is a page in the middle, and a click beside it closes it, like every dialog there.
 */
function useScreen(heading: RefObject<HTMLElement | null>, onClose: () => void) {
  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const opener = document.activeElement;
    heading.current?.focus({ preventScroll: true });
    const behind: Element[] = [];
    for (let el = document.getElementById(OVERLAY_ROOT_ID)?.previousElementSibling; el; el = el.previousElementSibling) if (!el.hasAttribute("inert")) behind.push(el);
    behind.forEach((el) => el.setAttribute("inert", ""));
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element;
      // Not a sheet opened from here, and not the note with Undo
      if (isMinWidth(WIDE_MIN) && !t.closest(`#${OVERLAY_ROOT_ID}, [role="status"], [role="alertdialog"]`)) close.current();
    };
    // On the way down (capture): "Mark all read" and "Undo" are gone from the page by the time the click comes back up,
    // and would look like a click beside it. The click that opened this is still on its way, hence the wait.
    const timer = setTimeout(() => document.addEventListener("click", onClick, true));
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", onClick, true);
      behind.forEach((el) => el.removeAttribute("inert"));
      if (opener instanceof HTMLElement) requestAnimationFrame(() => opener.isConnected && document.activeElement === document.body && opener.focus({ preventScroll: true }));
    };
  }, [heading]);
}

/** A picture of the stop, as on the map; the trip's own picture while there is none. */
function StopThumb({ stop, trip, onCredit }: { stop?: Stop; trip: Trip; onCredit: OnCredit }) {
  const online = useOnline();
  // "Ganga Aarti, Dashashwamedh Ghat" is looked up as "Ganga Aarti", like the Plan's day pictures
  const name = stop ? stop.place.split(/\s[—–-]\s|,|\(/)[0].trim() : "";
  const at = stop?.coords;
  const places = useMemo(() => (at && name.length >= 3 ? [{ name, coords: at }] : []), [name, at]);
  const photo = usePlacePhotos(places, online)[at ? photoKey(name, at) : ""];
  const cover = useTripPicture(trip);
  useReportCredit(`stop-${stop?.id ?? trip.id}`, photo ? { title: photo.title, text: creditLine(photo), url: photo.source } : creditFor(trip, cover), onCredit);
  if (!photo) return <TripThumb trip={trip} />;
  return (
    <span className="pp-thumb" aria-hidden>
      <Img sources={[photo.thumb]} />
    </span>
  );
}

/** Something to act on: a picture, what it is, and two buttons. `red` is for an urgent booking. */
function NeedCard({ picture, title, sub, trip, red, onOpen, children }: { picture: ReactNode; title: string; sub: string; /** Its trip's name, when there is more than one here */ trip?: string; red?: boolean; onOpen: () => void; children: ReactNode }) {
  return (
    <article className={cn("hm-card", red && "hm-red")}>
      <button type="button" className="hm-card-top" onClick={onOpen}>
        {picture}
        <span>
          <b>{title}</b>
          <small>{sub}</small>
          {trip && <small>{trip}</small>}
        </span>
      </button>
      <div className="pp-acts">{children}</div>
    </article>
  );
}

/** What a live trip has to be on time for: where the group meets, or when to leave for the next stop, by the Plan's own rule. */
function LeaveCard({ trip, now, many, go, onCredit }: { trip: Trip; now: Date; many: boolean; go: (fn: () => void) => void; onCredit: OnCredit }) {
  const [en] = usePlanEnglish(trip);
  const unit = useDistanceUnit();
  const card = leaveCard(trip, now, en);
  if (!card) return null;
  const far = card.leg && card.leg.km > 0 ? `, ${oneLine(`${fmtKm(card.leg.km, card.leg.estimated, unit)} away`)}` : "";
  const plan = () => go(() => openTrip(trip));
  return (
    <NeedCard picture={<StopThumb stop={card.stop} trip={trip} onCredit={onCredit} />} title={card.title} sub={card.sub + far} trip={many ? trip.name : undefined} onOpen={plan}>
      <a href={mapsPlaceUrl(card.to)} target="_blank" rel="noopener noreferrer" className={paperBtn("gold")}>
        Navigate
      </a>
      <PaperButton onClick={plan}>Open the plan</PaperButton>
    </NeedCard>
  );
}

/** What this person still has to pay as the trip ends, from its own books (lib/owe.ts). */
function OweCard({ item, trip, now, many, go }: { item: FacedItem; trip: Pick<Trip, "id">; now: Date; many: boolean; go: (fn: () => void) => void }) {
  const { who, owe, detail, tripName } = item.face;
  const bill = () => go(() => openTrip(trip, { settleOpen: true, expCurrency: owe ?? null }, "expenses"));
  function later() {
    const was = getPrefs().oweLater;
    setPrefs({ oweLater: { ...was, [trip.id]: now.getTime() + OWE_LATER_MS } });
    toast("Orbit shows this again tomorrow", { label: "Undo", run: () => setPrefs({ oweLater: { ...getPrefs().oweLater, [trip.id]: was?.[trip.id] ?? 0 } }) });
  }
  return (
    <NeedCard picture={who && <Face member={who} />} title={item.title} sub={detail} trip={many ? tripName : undefined} onOpen={bill}>
      <PaperButton tone="gold" onClick={bill}>
        See the bill
      </PaperButton>
      <PaperButton onClick={later}>Later</PaperButton>
    </NeedCard>
  );
}

/** An urgent booking that is still to make, with the time of the stop it is for. */
function UrgentCard({ item, booking, trip, now, many, userId, go, onCredit }: { item: FacedItem; booking: Booking; trip: Trip; now: Date; many: boolean; userId: UserId; go: (fn: () => void) => void; onCredit: OnCredit }) {
  const at = item.face.stop;
  const today = todayIndex(trip, now);
  const due = at && stillAhead(at, today, tripMinutes(trip, now)) ? `Needed by ${oneLine(fmtTime(at.stop.time))}${at.day === today ? "" : `, ${oneLine(fmtWeekdayMonthDay(dayDate(trip, at.day)).replace(",", ""))}`}` : "";
  const was = bookingStatus(booking);
  const todo = () => go(() => openTrip(trip, undefined, "todo"));
  async function book() {
    try {
      await repo().update(trip.id, "bookings", booking.id, statusPatch("booked"));
      toast(`${booking.title} marked as booked`, { label: "Undo", run: () => void repo().update(trip.id, "bookings", booking.id, statusPatch(was)) });
    } catch (e) {
      toastError(`Couldn't save it: ${(e as Error).message}`);
    }
  }
  return (
    <NeedCard red picture={<StopThumb stop={at?.stop} trip={trip} onCredit={onCredit} />} title={booking.title} sub={[was === "progress" ? "Booking in progress" : "Still to book", due].filter(Boolean).join(". ")} trip={many ? trip.name : undefined} onOpen={todo}>
      {/* An agency's clients see what is urgent; only the agency books it */}
      {canEditPlan(trip, userId) && (
        <PaperButton tone="gold" onClick={() => void book()}>
          Mark booked
        </PaperButton>
      )}
      <PaperButton onClick={todo}>Open To-do</PaperButton>
    </NeedCard>
  );
}

const BADGE = { users: "users", card: "wallet", file: "lock", image: "image", check: "check", timer: "clock" } as const;

function PhotoThumb({ blobKey }: { blobKey: string }) {
  const url = useBlobUrl(blobKey);
  if (!url) return null;
  return (
    <span className="pp-thumb" aria-hidden>
      <Img sources={[url]} />
    </span>
  );
}

/** One thing someone did: their initial, what it was with their name first in bold, and its photo or amount. */
function NewsRow({ item, fresh, dated, many, onOpen }: { item: FacedItem; fresh: boolean; /** Older than yesterday: the day is said too */ dated: boolean; many: boolean; onOpen: () => void }) {
  const { who, amount, thumbKey, detail, tripName } = item.face;
  const first = who?.name.split(" ")[0] ?? "";
  const named = !!first && item.title.startsWith(`${first} `);
  const d = new Date(item.at);
  const clock = fmtTime(`${d.getHours()}:${d.getMinutes()}`);
  return (
    <button type="button" className={cn("hm-news", fresh && "hm-fresh")} onClick={onOpen}>
      <span className="hm-who">
        {who ? (
          <Face member={who} />
        ) : (
          <span className="w-10 h-10 rounded-full bg-orbit-500 text-white flex items-center justify-center">
            <Icon name="users" className="w-5 h-5" strokeWidth={1.9} />
          </span>
        )}
        <u aria-hidden>
          <Icon name={BADGE[item.icon]} className="w-3 h-3" strokeWidth={2.6} />
        </u>
      </span>
      <span>
        {fresh && <span className="sr-only">New: </span>}
        {named ? (
          <>
            <b>{first}</b>
            {item.title.slice(first.length)}
          </>
        ) : (
          item.title
        )}
        <small>{[dated ? `${fmtMonthDay(d)}, ${clock}` : clock, detail].filter(Boolean).join(", ")}</small>
        {many && <small>{tripName}</small>}
      </span>
      {thumbKey ? <PhotoThumb blobKey={thumbKey} /> : amount ? <strong>{amount}</strong> : null}
    </button>
  );
}

/**
 * Everything others did in the trips that matter now, over Home. What needs an answer comes first (when to leave,
 * an urgent booking, someone who wants to join), then the news by day; what is new since last time is marked.
 */
export function NotificationsScreen({ items, trips, now, seenAt, userId, onSeen, onClose }: { items: FacedItem[]; trips: Trip[]; now: Date; seenAt: number; userId: UserId; onSeen: (at: number) => void; onClose: () => void }) {
  const [alerts, setAlerts] = useAlerts();
  const heading = useRef<HTMLHeadingElement>(null);
  useScreen(heading, onClose);
  const [credits, onCredit] = useCredits();
  const { needs, news } = splitActivity(items);
  const live = trips.filter((t) => leaveCard(t, now, false));
  // One trip needs no name on every line
  const many = new Set([...items.map((i) => i.tripId), ...live.map((t) => t.id)]).size > 1;
  const groups = byDay(news, now);
  const unread = news.some((n) => n.at > seenAt);
  // A card that was answered goes, and "Mark all read" too, with the button that was pressed: the keyboard goes on from the top
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [needs.length, unread]);
  const today = toISODate(now);
  const go = (fn: () => void) => {
    onClose();
    fn();
  };
  const readAll = (
    <button
      type="button"
      className="hm-all"
      onClick={() => {
        onSeen(Date.now());
        toast("All marked as read", { label: "Undo", run: () => onSeen(seenAt) });
      }}
    >
      Mark all read
    </button>
  );
  return (
    <Overlay>
      <div className="hm-page" role="dialog" aria-modal="true" aria-labelledby="hm-news-h">
        <div>
          <header className="pp-bar pp-bar-on">
            <RoundButton label="Back to Home" icon="chevronLeft" onClick={onClose} />
            <h1 ref={heading} id="hm-news-h" tabIndex={-1}>
              Notifications
            </h1>
          </header>
          {(alerts === "ask" || alerts === "off") && (
            <section className="hm-off" aria-label="Phone alerts">
              <HomeIcon name="bell" className="w-6 h-6" />
              <span>
                <b>Phone alerts are off</b>
                <small>{alerts === "ask" ? "You could miss plan changes" : "Turn them on in your phone's settings"}</small>
              </span>
              {alerts === "ask" && (
                <button
                  type="button"
                  onClick={async () => {
                    const on = await askPush(userId);
                    setAlerts(on ? "on" : "off");
                    toast(on ? "Phone alerts are on" : "Phone alerts stay off");
                  }}
                >
                  Turn on
                </button>
              )}
            </section>
          )}
          {!items.length && !live.length ? (
            <div className="hm-empty">
              <i aria-hidden>
                <HomeIcon name="bell" className="w-9 h-9" />
              </i>
              <h2>You&apos;re all caught up</h2>
              <p>When to leave, changes to the plan and anything that needs you will show up here.</p>
            </div>
          ) : (
            <>
              {(needs.length > 0 || live.length > 0) && (
                <section aria-labelledby="hm-needs">
                  <div className="hm-h">
                    <h2 id="hm-needs">Needs you</h2>
                  </div>
                  {live.map((t) => (
                    <LeaveCard key={t.id} trip={t} now={now} many={many} go={go} onCredit={onCredit} />
                  ))}
                  {needs.map((it) => {
                    const trip = trips.find((t) => t.id === it.tripId);
                    // Join requests are answered here, without a trip to Home
                    if (it.request) return <JoinCard key={it.id} trip={{ id: it.tripId, name: it.request.tripName }} request={{ userId: it.request.userId, name: it.request.name, requestedAt: it.at }} />;
                    if (trip && it.face.owe) return <OweCard key={it.id} item={it} trip={trip} now={now} many={many} go={go} />;
                    return trip && it.face.booking ? <UrgentCard key={it.id} item={it} booking={it.face.booking} trip={trip} now={now} many={many} userId={userId} go={go} onCredit={onCredit} /> : null;
                  })}
                </section>
              )}
              {groups.map((g, i) => (
                <section key={g.title} aria-label={g.title}>
                  <div className="hm-h">
                    <h2>{g.title}</h2>
                    {i === 0 && unread && readAll}
                  </div>
                  <ul className="hm-list">
                    {g.items.map((it) => (
                      <li key={it.id}>
                        <NewsRow
                          item={it}
                          fresh={it.at > seenAt}
                          dated={g.title === "Earlier" && toISODate(new Date(it.at)) !== today}
                          many={many}
                          onOpen={() => go(() => it.tab !== "hub" && openTrip({ id: it.tripId }, it.face.day ? { day: it.face.day } : undefined, it.tab))}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
          <CreditsLine credits={credits} />
        </div>
      </div>
    </Overlay>
  );
}
