"use client";

import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { morningLeg } from "@/lib/dayNumbers";
import { addDays, dayDate, fmtDuration, fmtMonthDay, fmtTime, fmtWeekdayMonthDay, MAX_TRIP_DAYS, sortStops, toISODate, tripPhase } from "@/lib/dates";
import { dayArt, markedStop } from "@/lib/dayPicture";
import { destinationRange } from "@/lib/destinations";
import { useNow, useOnline } from "@/lib/hooks";
import { lateSoFar } from "@/lib/lateDay";
import { liveStop } from "@/lib/liveStop";
import { meetingPointsOn } from "@/lib/location/meetingPoint";
import { currentTrip, setTripDates } from "@/lib/ops";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { dateOf, sayDay, weekdayOf } from "@/lib/planWords";
import { takeTripOpening } from "@/lib/router";
import { aroundOf } from "@/lib/stopArt";
import { tripMinutes, zonesReady } from "@/lib/tripClock";
import type { Destination, Stop, TripDoc } from "@/lib/types";
import { getTripUI, useTripUI } from "@/lib/ui-state";
import { artFor } from "../paper";
import { Icon } from "../ui/Icon";
import { reducedMotion } from "../ui/motion";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { useDayFits } from "./DayFit";
import type { PlanActs } from "./plan/acts";
import { DayCard, type DayCardProps } from "./plan/DayCard";
import { saveOrder } from "./plan/StopActions";
import { useTripData } from "./TripContext";

export interface PlanListHandle {
  /** Unfold a day (and the finished days it may be folded into) */
  open: (day: number) => void;
  /** The day the person opened last and has not folded again, for "+ Add". Null when they opened none. */
  openDay: () => number | null;
}

/**
 * The Plan's Days: how many there are, a card for each (plan/DayCard.tsx), and what can be added under them. The
 * ticket over it (plan/PlanTicket.tsx) and every sheet (plan/usePlanSheets.tsx) are the Plan tab's.
 */
export const ScheduleView = forwardRef<PlanListHandle, { acts: PlanActs }>(function ScheduleView({ acts }, ref) {
  const { trip, user, docs, photos, expenses, canEdit, isOwner, roadsComing } = useTripData();
  const [en] = usePlanEnglish(trip);
  const now = useNow();
  const online = useOnline();
  const [ui, setUI] = useTripUI(trip.id);
  /** The days that do not fit their own times (organisers only) */
  const fits = useDayFits(trip, canEdit, en);
  const list = useRef<HTMLDivElement>(null);
  const empty = trip.days.every((d) => !d.stops.length);
  const total = trip.days.length;
  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;

  const docsByStop = useMemo(() => {
    const m = new Map<string, TripDoc[]>();
    for (const d of docs) if (d.stopId) m.set(d.stopId, [...(m.get(d.stopId) ?? []), d]);
    return m;
  }, [docs]);
  // The drawing on each day's card: what the day is planned around, else the place it is in
  const dayArts = useMemo(
    () => trip.days.map((d, i) => (d.stops.length ? (dayArt(sortStops(d.stops).map((s) => ({ ...s, marked: markedStop(s, docsByStop.get(s.id)) })), aroundOf(trip, i + 1)) ?? artFor({ ...trip, badge: undefined }, i + 1)) : null)),
    [trip, docsByStop],
  );

  // A trip to several places: each day says where it is, and each place's first day offers places to see there
  const stays = useMemo(() => {
    const all = trip.destinations ?? [];
    if (all.length < 2) return [];
    return all.map((d, i) => ({ d, range: destinationRange(d, total, i === all.length - 1) })).filter((x): x is { d: Destination; range: { from: number; to: number } } => !!x.range);
  }, [trip.destinations, total]);
  const stayOf = (n: number) => stays.find((x) => n >= x.range.from && n <= x.range.to);

  /** A tap on a date shows just that day; "Show all days" brings the list back */
  const only: number | null = typeof ui.day === "number" ? Math.min(total, Math.max(1, ui.day)) : null;
  // One or two days gone by stay in the list as closed cards; more than that fold into one row, so today stays near the top
  const pastOpen = ui.pastOpen;
  const setPastOpen = (open: boolean) => setUI({ pastOpen: open });
  const past = today && only === null ? today - 1 : 0;
  const foldPast = past > 2;
  const shown = only !== null ? [only] : trip.days.map((_, i) => i + 1).filter((n) => !foldPast || pastOpen || n > past);
  /** Which day cards are open: today's to start with, then whatever the person opens or folds ("Open all" opens every day) */
  const openList = ui.openDays;
  const setOpenList = (days: number[]) => setUI({ openDays: days });
  const opened = useMemo(() => openList ?? (today ? [today] : []), [openList, today]);
  const allOpen = total > 0 && trip.days.every((d, i) => !d.stops.length || opened.includes(i + 1));
  /** The day opened last by hand: "+ Add" adds to it */
  const lastOpened = useRef<number | null>(null);
  /** With one day shown, a tap on its name folds it, as it does in the list */
  const [onlyFolded, setOnlyFolded] = useState<number | null>(null);
  /** The day whose stops wear a grip */
  const [sorting, setSorting] = useState<number | null>(null);
  // Opened from its card on Home: the day cards rise in one after another (lib/router viewMorph)
  const [rise] = useState(takeTripOpening);

  useImperativeHandle(ref, () => ({
    open: (day) => {
      // Asked again until the row is there: as they are now, not as they were drawn
      const is = getTripUI(trip.id);
      if (today && day < today && !is.pastOpen) setPastOpen(true);
      lastOpened.current = day;
      setOnlyFolded(null);
      const at = is.openDays ?? (today ? [today] : []);
      if (!at.includes(day)) setOpenList([...at, day]);
    },
    openDay: () => only ?? lastOpened.current,
  }));

  /** The days the group has photos of: "Photos from this day" stands on their cards */
  const dayPhotos = useMemo(() => {
    const has = trip.days.map(() => false);
    const dayOfStop = new Map(trip.days.flatMap((d, i) => d.stops.map((s) => [s.id, i] as const)));
    for (const p of photos) {
      const i = p.stopId && dayOfStop.has(p.stopId) ? dayOfStop.get(p.stopId)! : p.day ? p.day - 1 : -1;
      if (i >= 0 && i < has.length) has[i] = true;
    }
    return has;
  }, [trip.days, photos]);

  // Each day's content as text, so a day card draws again only when its own day changed
  const zoned = zonesReady();
  const mornings = useMemo(() => trip.days.map((_, i) => morningLeg(trip.days, i)), [trip.days]);
  const daySigs = useMemo(() => trip.days.map((d) => `${JSON.stringify(d)}${zoned ? "z" : ""}`), [trip.days, zoned]);
  // The time where the trip is, not on this phone (lib/tripClock.ts)
  const nowMin = tripMinutes(trip, now);
  const nextId = useMemo(() => liveStop(trip, now, canEdit)?.stop?.id ?? null, [trip, now, canEdit]);
  const anyLeft = today !== null && !!trip.days[today - 1]?.stops.some((s) => !s.done);

  const smooth = (): ScrollBehavior => (reducedMotion() ? "auto" : "smooth");
  const cardOf = (n: number) => list.current?.querySelector<HTMLElement>(`[data-day="${n}"]`);
  /** Under the pinned switch (Days / Map / Notes) a card's head can't be read: bring it down */
  function clearOfBar(n: number, wait: number) {
    setTimeout(() => {
      const card = cardOf(n);
      const top = card?.closest("main")?.getBoundingClientRect().top ?? 0;
      if (card && card.getBoundingClientRect().top < top + 140) card.scrollIntoView({ block: "start", behavior: smooth() });
    }, wait);
  }
  // The latest handlers behind one stable object, as with `acts`: cards compare it
  const run = {
    toggle: (n: number) => {
      if (only === n) {
        setSorting(null);
        return setOnlyFolded(onlyFolded === n ? null : n);
      }
      const was = opened.includes(n);
      lastOpened.current = was ? (lastOpened.current === n ? null : lastOpened.current) : n;
      setOpenList(was ? opened.filter((d) => d !== n) : [...opened, n]);
      if (sorting === n) setSorting(null);
      clearOfBar(n, 340);
    },
    only: (n: number) => {
      setOnlyFolded(null);
      setUI({ day: only === n ? "all" : n });
      setTimeout(() => list.current?.scrollIntoView({ block: "nearest", behavior: smooth() }), 30);
    },
    sort: (n: number) => setSorting(sorting === n ? null : n),
    order: (n: number, moved: Stop, times: Record<string, string>) => void saveOrder(trip.id, n, times, `${stopPlace(moved, en)} is now at ${fmtTime(moved.time)}`),
  };
  const latest = useRef(run);
  latest.current = run;
  const [cardActs] = useState<DayCardProps["list"]>(() => ({
    toggle: (n) => latest.current.toggle(n),
    only: (n) => latest.current.only(n),
    sort: (n) => latest.current.sort(n),
    order: (n, moved, times) => latest.current.order(n, moved, times),
  }));
  function jumpTo(n: number) {
    if (only !== null) setUI({ day: "all" });
    if (today && n < today) setPastOpen(true);
    setTimeout(() => cardOf(n)?.scrollIntoView({ block: "start", behavior: smooth() }), 50);
  }

  /** "Meet at Gate 2 parking, leaves 5:30 PM": today's has its own card at the top of the plan */
  function meetLine(n: number): string | null {
    const points = meetingPointsOn(trip, n);
    if (!points.length) return null;
    return `Meet at ${points[0].name}${points[0].leavesAt ? `, leaves ${fmtTime(points[0].leavesAt)}` : ""}${points.length > 1 ? `, and ${points.length - 1} more` : ""}`;
  }
  function shiftNote(n: number): string | null {
    const sh = trip.lastShift;
    if (!sh || sh.day !== n || sh.by === user.id || now.getTime() - sh.at > 12 * 3_600_000) return null;
    const who = trip.members.find((m) => m.userId === sh.by)?.name.split(" ")[0] ?? "Someone";
    // What was skipped won all of the time back: no stop has another time
    if (sh.minutes <= 0) return sh.skipped ? `${who} skipped ${sh.skipped === 1 ? "a stop" : `${sh.skipped} stops`} today` : null;
    return `${who} moved the rest of today by ${fmtDuration(sh.minutes)}`;
  }

  /** One more day at the end; Undo takes it off again, as long as nothing was put on it */
  async function addDay() {
    const fresh = (await currentTrip(trip.id)) ?? trip;
    const n = fresh.days.length;
    const refused = await setTripDates(fresh, fresh.startDate, toISODate(addDays(dayDate(fresh, n), 1)), { photos, expenses, docs });
    if (refused) return toast(refused);
    toast(`${sayDay(dayDate(fresh, n + 1))} added`, {
      label: "Undo",
      run: async () => {
        const t = await currentTrip(trip.id);
        // One day fewer than now, from the trip's own start: both may have changed since
        if (!t || t.days.length <= n) return;
        const no = await setTripDates(t, t.startDate, toISODate(addDays(dayDate(t, t.days.length), -1)), { photos, expenses, docs });
        if (no) toast(no);
      },
    });
  }

  const showAllToggle = !empty && only === null && total > 1;
  const openAll = (
    <button
      type="button"
      className="pl-link"
      onClick={() => {
        lastOpened.current = null;
        setOpenList(allOpen ? [] : trip.days.map((_, i) => i + 1));
        setSorting(null);
        if (!allOpen) setPastOpen(true);
      }}
    >
      {allOpen ? "Close all days" : "Open all days"}
    </button>
  );

  // Someone else's plan that has nothing in it yet: the ticket says so, and there is nothing to list
  if (empty && !canEdit) return null;

  return (
    <>
      <div className="pl-sec">
        <h2>{only !== null ? `Day ${only}` : `${total} ${total === 1 ? "day" : "days"}`}</h2>
        {only !== null ? (
          <button type="button" className="pl-link" onClick={() => setUI({ day: "all" })}>
            Show all days
          </button>
        ) : canEdit && anyLeft ? (
          <button type="button" className="pp-quiet" onClick={() => acts.late(today!)}>
            <Icon name="clock" className="w-[18px] h-[18px]" strokeWidth={1.9} />
            Running late?
          </button>
        ) : (
          showAllToggle && openAll
        )}
      </div>

      {stays.length > 0 && only === null && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 pt-1.5" role="group" aria-label="Places on this trip">
          {stays.map(({ d, range }) => (
            <button key={d.id} type="button" onClick={() => jumpTo(range.from)} className="shrink-0 min-h-11 px-3.5 rounded-xl bg-card t-label font-bold text-ink inline-flex items-center gap-1.5 dark:border dark:border-line">
              <Icon name="pin" className="w-4 h-4 text-orbit-600 shrink-0" strokeWidth={2} />
              {d.name}
              <span className="text-muted font-medium">{range.from === range.to ? fmtMonthDay(dayDate(trip, range.from)) : `${fmtMonthDay(dayDate(trip, range.from))} to ${fmtMonthDay(dayDate(trip, range.to))}`}</span>
            </button>
          ))}
        </div>
      )}

      {/* The days, a card each: the date on the left, a coloured edge for where the day stands */}
      <div ref={list} className={cn("relative", rise && "trip-rise")}>
        {foldPast && (
          <button type="button" onClick={() => setPastOpen(!pastOpen)} aria-expanded={pastOpen} className="pl-day w-full min-h-[52px] pl-5 pr-4 flex items-center gap-2.5 text-left" data-state="done">
            <span className="flex-1 t-body font-bold">
              {past} {past === 1 ? "day" : "days"} done
            </span>
            <span className="t-label font-semibold text-muted">{pastOpen ? "Hide" : "Show"}</span>
            <Icon name="chevronDown" className={cn("w-[18px] h-[18px] text-muted transition-transform", pastOpen && "rotate-180")} strokeWidth={2} />
          </button>
        )}
        {shown.map((n) => {
          const isToday = n === today;
          const st = stayOf(n);
          const date = dayDate(trip, n);
          return (
            <DayCard
              key={n}
              dayNum={n}
              day={trip.days[n - 1]}
              sig={daySigs[n - 1]}
              morningKm={mornings[n - 1]?.leg.km ?? 0}
              morningGuess={!!mornings[n - 1]?.leg.estimated}
              roadsComing={roadsComing.has(n)}
              wd={weekdayOf(date)}
              dn={String(dateOf(date))}
              date={fmtWeekdayMonthDay(date)}
              state={phase.phase === "done" || (today !== null && n < today) ? "done" : isToday ? "live" : "upcoming"}
              last={n === total}
              open={only !== null ? onlyFolded !== n : opened.includes(n)}
              only={only !== null}
              sorting={sorting === n}
              en={en}
              online={online}
              canEdit={canEdit}
              nowMin={isToday ? nowMin : null}
              nextId={isToday ? nextId : null}
              fit={fits[n - 1]}
              meet={isToday ? null : meetLine(n)}
              late={isToday ? lateSoFar(trip, n) : 0}
              shiftNote={isToday ? shiftNote(n) : null}
              stay={st}
              stayKey={st ? `${st.d.id}:${st.d.name}:${st.range.from}-${st.range.to}:${st.d.coords?.lat ?? ""}` : ""}
              art={dayArts[n - 1]}
              hasPhotos={dayPhotos[n - 1]}
              docsByStop={docsByStop}
              acts={acts}
              list={cardActs}
            />
          );
        })}
      </div>

      {!empty && canEdit && only === null && (
        <div className="pl-more">
          {isOwner && phase.phase !== "done" && total < MAX_TRIP_DAYS && (
            <button type="button" onClick={() => void addDay()}>
              Add a day
            </button>
          )}
          <button type="button" onClick={acts.importPlan}>
            Import a plan
          </button>
        </div>
      )}
      {canEdit && anyLeft && showAllToggle && <div className="pl-foot">{openAll}</div>}
    </>
  );
});
