"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { canEditPlan } from "@/lib/agency";
import { ticketSays } from "@/lib/cutoff";
import { dayProgress, fmtTime, minutesOf, tripSpan } from "@/lib/dates";
import { fmtKm } from "@/lib/geo";
import { dayView, inWords, oneLine, shortClock, todayOver, todayView, type TodayView } from "@/lib/homeTrip";
import { patchStop, patchStopNow } from "@/lib/ops";
import { stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { isBigText } from "@/lib/textSize";
import type { AppUser, Stop, Trip } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { DayBars, Facts, Img, Kick, PaperButton, PaperHead, PaperRow, People, RoundButton, StatusPill, Ticket, paperBtn, useTripPicture, type TicketHandle } from "../../paper";
import { Icon } from "../../ui/Icon";
import { toast, toastError } from "../../ui/Toast";
import { hasStub, nextUp, nextWords, ticketWay, type NextUp } from "../../trip/plan/late";
import { placesOf, PlacesLine, TripHero } from "./TripHero";
import { openTrip } from "./open";

/**
 * Marking stops done from Home. The next stop has to be on the ticket at once, while the stub is torn off, and
 * the save may answer a moment later: until it does, the stops ticked here count as done.
 */
function useTicks(trip: Trip, ticket: RefObject<TicketHandle | null>, name: (s: Stop) => string): { shown: Trip; markDone: (s: Stop) => void } {
  const [ticked, setTicked] = useState<string[]>([]);
  const saved = trip.days.flatMap((d) => d.stops.filter((s) => s.done).map((s) => s.id)).join();
  useEffect(() => {
    const done = new Set(saved.split(","));
    setTicked((t) => (t.some((id) => done.has(id)) ? t.filter((id) => !done.has(id)) : t));
  }, [saved]);
  const shown = useMemo(() => (ticked.length ? { ...trip, days: trip.days.map((d) => ({ ...d, stops: d.stops.map((s) => (ticked.includes(s.id) ? { ...s, done: true } : s)) })) } : trip), [trip, ticked]);
  const drop = (id: string) => setTicked((t) => t.filter((x) => x !== id));
  function markDone(s: Stop) {
    const change = () => {
      flushSync(() => setTicked((t) => [...t, s.id]));
      patchStop(trip, s.id, { done: true }).catch((e) => {
        drop(s.id);
        toastError(`Couldn't mark it done: ${(e as Error).message}`);
      });
      toast(`${name(s)} done`, {
        label: "Undo",
        run: () => {
          drop(s.id);
          void patchStopNow(trip.id, s.id, { done: false });
        },
      });
    };
    if (ticket.current) void ticket.current.tear(change);
    else change();
  }
  return { shown, markDone };
}

/** One gold button: the thing to do now. It is Navigate, until the stop looks over or nothing comes after it; then it is the one that ticks it, as on the Plan. */
function StopButtons({ stop, here, next, over, canEdit, place, onDone }: { stop: Stop; here: boolean; next: NextUp | null; over: boolean; canEdit: boolean; place: string; onDone: () => void }) {
  const way = ticketWay(stop, here, over, next);
  const doneFirst = over || (here && !way.main);
  const go = way.url && (
    <a key="go" href={way.url} target="_blank" rel="noopener noreferrer" className={paperBtn(way.main ? "gold" : "line")} aria-label={way.to && `Navigate to ${way.to}`}>
      <Icon name="navigate" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
      Navigate
    </a>
  );
  const done = canEdit && (
    <PaperButton key="done" tone={doneFirst ? "gold" : undefined} icon="check" onClick={onDone} aria-label={`${over ? "Yes, done" : "Mark done"}: ${place}`}>
      {over ? "Yes, done" : "Mark done"}
    </PaperButton>
  );
  return <>{doneFirst ? [done, go] : [go, done]}</>;
}

/** The closing time, once it can't wait */
function Closes({ stop }: { stop: Stop }) {
  return <p className="pp-note hm-shut">Closes {fmtTime(stop.closesAt!)}</p>;
}

/** "in 40 min". Changes every minute, so it is not read out with the ticket: the time itself is on it too. */
function Countdown({ minutes }: { minutes: number }) {
  return <span aria-hidden>{inWords(minutes)}</span>;
}

/** What the ticket says once nothing is left today: tomorrow's start, or that the trip is over. */
function restOfTrip(trip: Trip, today: TodayView, canEdit: boolean, en: boolean) {
  const last = today.day >= trip.days.length;
  const next = today.at.tomorrow;
  return {
    title: today.at.count ? todayOver(today.stops) : "Nothing planned today",
    note: next ? `You start tomorrow at ${stopPlace(next, en)}.` : last ? "This is the last day of the trip." : "Nothing is planned for tomorrow yet.",
    next,
    // One useful step: fill an empty today, look at tomorrow, or fill an empty tomorrow
    step:
      !today.at.count && canEdit
        ? { label: "Add a stop", go: () => openTrip(trip, { addStopDay: today.day }) }
        : next
          ? { label: "See tomorrow", go: () => openTrip(trip, { day: today.day + 1 }) }
          : !last && canEdit
            ? { label: "Plan tomorrow", go: () => openTrip(trip, { addStopDay: today.day + 1 }) }
            : { label: "Open the plan", go: () => openTrip(trip) },
  };
}

interface LiveProps {
  trip: Trip;
  now: Date;
  user: AppUser;
  onMenu: () => void;
  onDates: () => void;
}

/** The trip happening now: its picture, the ticket for the next stop, and today as a row of dots. */
export function LiveTrip({ trip, now, user, greeting, onMenu, onDates, children }: LiveProps & { greeting: ReactNode; /** What has to come before Today: a join request, the agency's trips */ children?: ReactNode }) {
  const [en] = usePlanEnglish(trip);
  const unit = useDistanceUnit();
  const ticket = useRef<TicketHandle>(null);
  const canEdit = canEditPlan(trip, user.id);
  const { shown, markDone } = useTicks(trip, ticket, useCallback((s: Stop) => stopPlace(s, en), [en]));
  const today = todayView(shown, now, canEdit);
  const picture = useTripPicture(trip, today?.day);
  if (!today) return null;
  const { stop, here, earlier, nowMin } = today.at;
  const says = stop && ticketSays(stop, here, nowMin, canEdit, earlier);
  const note = stop ? stopNote(stop, en) : "";
  const next = here ? nextUp(shown, now, en) : null;
  // The way to a stop is news only while the group still has to go it
  const leg = here ? next?.leg : earlier ? null : today.leg;
  const rest = stop ? null : restOfTrip(trip, today, canEdit, en);
  const buttons = !stop || hasStub(ticketWay(stop, here, !!says?.over, next), canEdit);
  const ahead = rest?.next ? dayView(trip, today.day + 1) : null;
  const span = tripSpan(trip);
  return (
    <>
      <TripHero
        trip={trip}
        picture={picture}
        greeting={greeting}
        live
        pill={`Live, day ${today.day} of ${trip.days.length}`}
        sub={span}
        onSub={trip.ownerId === user.id ? onDates : undefined}
        subLabel={`${span}. Change dates`}
        bars={<DayBars done={dayProgress(shown, now)} />}
        onMenu={onMenu}
      />
      <Ticket
        ref={ticket}
        onPull={stop && canEdit ? () => markDone(stop) : undefined}
        live
        label={stop ? "Next stop" : "Today"}
        stub={
          buttons && (
            <div className="pp-acts">
              {stop ? (
                <StopButtons stop={stop} here={here} next={next} over={!!says?.over} canEdit={canEdit} place={stopPlace(stop, en)} onDone={() => markDone(stop)} />
              ) : (
                <PaperButton tone="gold" onClick={rest!.step.go}>
                  {rest!.step.label}
                </PaperButton>
              )}
            </div>
          )
        }
      >
        {stop ? (
          <>
            <Kick tint={says?.over || here ? undefined : <Countdown minutes={today.at.wait} />}>{says?.kick}</Kick>
            <h3 className="pp-tk-title" dir="auto">
                {stopPlace(stop, en)}
              </h3>
            {note && (
                <p className="pp-note line-clamp-2" dir="auto">
                  {note}
                </p>
              )}
            {says?.closes && <Closes stop={stop} />}
            {next && <p className="pp-note hm-next">{nextWords(next, isBigText())}</p>}
            <Facts
              items={[
                { label: "Time", value: oneLine(fmtTime(stop.time)) },
                // Left out when Orbit can't know it: the day's first stop, a stop without a pin
                ...(leg ? [{ label: here ? "To next" : "Distance", value: oneLine(fmtKm(leg.km, leg.estimated, unit)) }] : []),
                { label: "Stop", value: oneLine(`${today.index + 1} of ${today.stops.length}`) },
              ]}
            />
          </>
        ) : (
          <>
            {rest!.next && <Kick tint={fmtTime(rest!.next.time)}>Tomorrow</Kick>}
            <h3 className={rest!.next ? "pp-tk-title" : "pp-tk-title hm-first"}>{rest!.title}</h3>
            <p className="pp-note">{rest!.note}</p>
            {ahead && (
              <Facts
                items={[
                  { label: "Stops", value: ahead.stops.length },
                  ...(ahead.route ? [{ label: "Distance", value: oneLine(fmtKm(ahead.route.km, ahead.route.estimated, unit)) }] : []),
                  { label: "Day", value: oneLine(`${ahead.day} of ${trip.days.length}`) },
                ]}
              />
            )}
          </>
        )}
      </Ticket>
      {/* Right under the ticket, as on the other live trips: lower down the bar at the foot of a phone covers it */}
      <div className="hm-plan px-5">
        <PaperRow className="mt-1" onClick={() => openTrip(trip)}>
          Open today&apos;s plan
        </PaperRow>
      </div>
      {children}
      {today.stops.length > 0 && (
        <section className="pp-blk" aria-label="Today">
          <PaperHead title="Today" side={`${today.done} of ${today.stops.length} done${today.route ? `, ${fmtKm(today.route.km, today.route.estimated, unit)}` : ""}`} />
          <Route today={today} />
        </section>
      )}
    </>
  );
}

/** Today's stops in order: ticked ones navy, the next one gold. More than seven slide sideways, with the next one in view. */
function Route({ today }: { today: TodayView }) {
  const box = useRef<HTMLDivElement>(null);
  const { index, stops, done } = today;
  useEffect(() => {
    const el = box.current;
    const dot = el?.firstElementChild?.children[Math.max(0, index)] as HTMLElement | undefined;
    if (el && dot && el.scrollWidth > el.clientWidth + 1) el.scrollLeft = dot.offsetLeft - el.offsetLeft - el.clientWidth / 2 + dot.offsetWidth / 2;
  }, [index, stops.length]);
  return (
    <div ref={box} className="hm-route" role="img" aria-label={`${done} of ${stops.length} ${stops.length === 1 ? "stop" : "stops"} done`}>
      <div>
        {stops.map((s, i) => (
          <span key={s.id} className={s.done ? "hm-d" : i === index ? "hm-n" : undefined}>
            <i>
              <Icon name="check" className="w-[13px] h-[13px]" strokeWidth={3} />
            </i>
            {shortClock(s.time)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Another trip that is live at the same time: the same next stop and buttons, on a ticket with a small picture. */
export function AlsoLive({ trip, now, user, onMenu, onDates }: LiveProps) {
  const [en] = usePlanEnglish(trip);
  const unit = useDistanceUnit();
  const ticket = useRef<TicketHandle>(null);
  const canEdit = canEditPlan(trip, user.id);
  const { shown, markDone } = useTicks(trip, ticket, useCallback((s: Stop) => stopPlace(s, en), [en]));
  const today = todayView(shown, now, canEdit);
  const picture = useTripPicture(trip, today?.day);
  if (!today) return null;
  const { stop, here, earlier, nowMin } = today.at;
  const says = stop && ticketSays(stop, here, nowMin, canEdit, earlier);
  const rest = stop ? null : restOfTrip(trip, today, canEdit, en);
  const note = stop ? stopNote(stop, en) : "";
  const next = here ? nextUp(shown, now, en) : null;
  // The way to a stop is news only while the group still has to go it
  const leg = here ? next?.leg : earlier ? null : today.leg;
  const buttons = !stop || hasStub(ticketWay(stop, here, !!says?.over, next), canEdit);
  const places = placesOf(trip);
  const span = tripSpan(trip);
  return (
    <section aria-label={trip.name}>
      <div className="pp-blk">
        <div className="hm-also">
          <div className="min-w-0 flex-1">
            <StatusPill live>{`Live, day ${today.day} of ${trip.days.length}`}</StatusPill>
            <h2 className="hm-also-name">
              <button type="button" dir="auto" onClick={() => openTrip(trip)} aria-label={`Open ${trip.name}`}>
                {trip.name}
              </button>
            </h2>
            {places && <PlacesLine names={places} className="hm-also-dates" />}
          </div>
          <RoundButton label={`Options for ${trip.name}`} icon="more" className="hm-also-menu" onClick={onMenu} />
        </div>
        <div className="hm-also-sub">
          {trip.ownerId === user.id ? (
            <button type="button" onClick={onDates} aria-label={`${span}. Change dates`} className="hm-tap">
              {span}
            </button>
          ) : (
            <span>{span}</span>
          )}
          <People trip={trip} />
        </div>
      </div>
      <Ticket
        ref={ticket}
        onPull={stop && canEdit ? () => markDone(stop) : undefined}
        live
        flat
        row
        label={`Next stop, ${trip.name}`}
        stub={
          buttons && (
            <div className="pp-acts">
              {stop ? (
                <StopButtons stop={stop} here={here} next={next} over={!!says?.over} canEdit={canEdit} place={stopPlace(stop, en)} onDone={() => markDone(stop)} />
              ) : (
                <PaperButton tone="gold" onClick={rest!.step.go}>
                  {rest!.step.label}
                </PaperButton>
              )}
            </div>
          )
        }
      >
        <button type="button" tabIndex={-1} aria-hidden onClick={() => openTrip(trip)} className="pp-tk-pic" data-trip-photo={trip.id}>
          <Img sources={picture.sources} className="w-full h-full object-cover" />
        </button>
        <div className="min-w-0 flex-1">
          {stop ? (
            <>
              <Kick tint={here || earlier ? undefined : <Countdown minutes={today.at.wait} />}>{says?.kick}</Kick>
              <h3 className="pp-tk-title" dir="auto">
                {stopPlace(stop, en)}
              </h3>
              <p className="pp-note">
                {fmtTime(stop.time)}
                {!here && leg && `, ${fmtKm(leg.km, leg.estimated, unit)}`}
              </p>
              {note && (
                <p className="pp-note line-clamp-2" dir="auto">
                  {note}
                </p>
              )}
              {says?.closes && <Closes stop={stop} />}
              {next && <p className="pp-note hm-next">{nextWords(next, isBigText())}</p>}
            </>
          ) : (
            <>
              {rest!.next && <Kick tint={fmtTime(rest!.next.time)}>Tomorrow</Kick>}
              <h3 className="pp-tk-title">{rest!.title}</h3>
              <p className="pp-note">{rest!.note}</p>
            </>
          )}
        </div>
      </Ticket>
      <div className="px-5">
        <PaperRow className="mt-1" onClick={() => openTrip(trip)}>
          Open today&apos;s plan
        </PaperRow>
      </div>
    </section>
  );
}
