"use client";

import { memo, useMemo, useState } from "react";
import { sortStops } from "@/lib/dates";
import { dayTotals, heldKm } from "@/lib/dayNumbers";
import { dayRoute, fmtKm } from "@/lib/geo";
import { going } from "@/lib/skipped";
import type { DayTiming } from "@/lib/routing";
import { dayStay, dayTitle, shortDayTitle, softBreaks, stopPlace } from "@/lib/planText";
import { lastRide } from "@/lib/planWords";
import { fmtClimbTime } from "@/lib/track";
import type { Day, Destination, LatLng, Stop, TripDoc } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { useNamedPlace } from "@/lib/useTripSpot";
import { Icon } from "../../ui/Icon";
import { RollingNumber } from "../../ui/SlidingTabs";
import { cn } from "../../ui/cn";
import { DayFitBanner } from "../DayFit";
import { pinsToCheck } from "../parts";
import type { PlanActs } from "./acts";
import { DayStops, type DayStopsProps } from "./DayStops";
import { Held } from "./Held";
import { dayLateLine } from "./late";
import { LineIcon } from "./StopPic";

export type DayState = "done" | "live" | "upcoming";
/** Where a day stands, in a word over its title. The card's edge has the same colour (plan.css). */
const WORD: Record<DayState, string> = { done: "Done", live: "Today", upcoming: "Upcoming" };

export interface DayCardProps {
  dayNum: number;
  day: Day;
  /** The day's content as text: cards compare this rather than the object, which every sync replaces */
  sig: string;
  /** "Sun", "27", and both in full for screen readers */
  wd: string;
  dn: string;
  date: string;
  state: DayState;
  /** The last day of the trip: a journey home is named on its card */
  last: boolean;
  open: boolean;
  /** Only this day is shown (a tap on the date) */
  only: boolean;
  sorting: boolean;
  en: boolean;
  online: boolean;
  canEdit: boolean;
  /** Today: the clock where the trip is, and the stop on the ticket */
  nowMin: number | null;
  nextId: string | null;
  /** Set when the day does not fit its own times (lib/routing/fit.ts) */
  fit: DayTiming | null;
  /** Where the group meets that day, in a line */
  meet: string | null;
  /** Today: how many minutes the plan was moved by Running late */
  late: number;
  /** "Rohan moved the rest of today by 30 min" */
  shiftNote: string | null;
  /** A trip to several places: where this day is */
  stay?: { d: Destination; range: { from: number; to: number } };
  stayKey: string;
  /** The way from last night's place, in km, and whether that is a guess: 0 when the day starts where the last one ended */
  morningKm: number;
  morningGuess: boolean;
  /** Its roads are being fetched: a guessed distance waits for them */
  roadsComing: boolean;
  /** The drawing on the right: what the day is planned around */
  art: string | null;
  hasPhotos: boolean;
  docsByStop: Map<string, TripDoc[]>;
  acts: PlanActs;
  list: { toggle: (day: number) => void; only: (day: number) => void; sort: (day: number) => void; order: DayStopsProps["onOrder"] };
}

/** The day's drawing fading in from the white of the card */
function DayPic({ art }: { art: string }) {
  return (
    <span className="pl-dp" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art} alt="" draggable={false} decoding="async" />
    </span>
  );
}

/** One day of the plan: closed it says what the day is, open it lists the stops. */
export const DayCard = memo(function DayCard(p: DayCardProps) {
  const { dayNum, day, state, open, only, sorting, en, online, canEdit, nowMin, fit, meet, shiftNote, stay, acts, list } = p;
  const unit = useDistanceUnit();
  // A folded day draws only its header; its stops are made the first time it opens (a long trip stays quick)
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  // Skipped stops stay in the list; everything that is counted or worked out is about the others (lib/skipped.ts)
  // `sig` changes with the table of time zones too: a flight day is put in order by it (lib/tripClock.ts)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => sortStops(day.stops), [day.stops, p.sig]);
  const stops = useMemo(() => going(all), [all]);
  const route = useMemo(() => dayRoute(stops), [stops]);
  const isToday = state === "live";
  const n = stops.length;
  const done = stops.filter((s) => s.done).length;
  // The live day counts down: the way from the last stop behind the group to the end of the day
  const left = useMemo(() => (isToday ? dayRoute(stops.slice(Math.max(0, stops.findLastIndex((s) => s.done)))).km : 0), [isToday, stops]);
  const plain = dayTotals(day);
  // The way from where the group slept belongs to this day (lib/dayNumbers.ts morningLeg)
  const total = p.morningKm ? { km: plain.km + p.morningKm, estimated: plain.estimated || p.morningGuess } : plain;
  const under = isToday && done < n && route.known && left < route.km - 0.5;
  // A day gone by is told by its stops; its km are in the Map view
  const far = heldKm(total, p.roadsComing);
  const km = (!route.known && !p.morningKm) || state === "done" ? null : under ? (
    // Waiting or not, the same rolling figures: they are a little wider than plain ones, so a line that fitted while its
    // roads were fetched broke in two when they came, and pushed the stops down. Short ones keep to one line; "under 0.5 mi
    // left" and four figures can be wider than a small phone at the largest text, and take two from the start.
    <span className={left < 1000 && !(unit === "mi" && Math.round(left) < 1) ? "whitespace-nowrap" : undefined}>
      <RollingNumber value={Math.round(left)} format={(v) => fmtKm(Math.round(v), route.estimated, unit)} /> left
    </span>
  ) : (
    fmtKm(far.km, far.estimated, unit)
  );
  const missing = state === "done" || !route.unpinned ? "" : route.known ? `${route.unpinned} not on the map yet` : route.unpinned === n ? "not on the map yet" : `${route.unpinned} not on the map yet`;
  const ride = p.last && state !== "done" ? lastRide(stops) : null;
  const count = isToday ? `${done} of ${n} done` : `${state === "done" && done > 0 ? `${done} of ` : ""}${n} ${n === 1 ? "stop" : "stops"}`;
  const named = dayTitle(day, en);
  const night = dayStay(day, en);
  // Without a route name of its own, the day is called by its places
  const places = all.map((x) => stopPlace(x, en).split(/\s[—–-]\s|,|\(/)[0].trim()).filter(Boolean);
  const heading = named ? shortDayTitle(named) : fewPlaces(places) || `Day ${dayNum}`;
  const behind = isToday && nowMin !== null && done < n ? dayLateLine(stops, route.legs, nowMin, en) : null;
  // An empty day has nothing to open: the whole card adds its first stop
  const adds = !all.length && canEdit;
  const pickHere = canEdit && !!stay && online && dayNum === stay.range.from && !all.length;
  return (
    <section data-day={dayNum} data-state={state} data-closed={(n > 0 && !open) || undefined} aria-labelledby={`day-h-${dayNum}`} className="pl-day">
      <div className="pl-dh">
        {/* The date: a tap shows just this day (or every day again) */}
        <button type="button" onClick={() => list.only(dayNum)} aria-pressed={only} aria-label={only ? "Show all days" : `Show only Day ${dayNum}, ${p.date}`} className="pl-dt">
          <span aria-hidden>{p.wd}</span>
          <b aria-hidden>{p.dn}</b>
        </button>
        <button type="button" onClick={() => (adds ? acts.addStop(dayNum) : list.toggle(dayNum))} aria-expanded={adds ? undefined : open} aria-controls={adds ? undefined : `day-b-${dayNum}`} className="pl-dx">
          {/* A day still to fill says so in its own words, without a status over it */}
          {(n > 0 || state !== "upcoming") && <em>{isToday && p.late > 0 && done < n ? `Today, ${fmtClimbTime(p.late)} late` : WORD[state]}</em>}
          <h3 id={`day-h-${dayNum}`}>
            <span className="sr-only">
              {named || places.length ? `Day ${dayNum}, ` : ""}
              {p.date}:{" "}
            </span>
            {softBreaks(heading)}
          </h3>
          <small>
            {n ? (
              <>
                {count}
                {!isToday && (ride || km) && (
                  <Held wait={!ride && far.wait}>
                    , <span className="whitespace-nowrap">{ride ?? km}</span>
                  </Held>
                )}
              </>
            ) : (
              "Nothing planned"
            )}
            {/* The km are short of these: said once, for whoever can put them on the map and whoever reads the km */}
            {missing && `, ${missing}`}
            {canEdit && route.suspect > 0 && (
              <>
                , <b>{pinsToCheck(route.suspect)}</b>
              </>
            )}
            {/* Today they have a line of their own: "1 of 5 done, 46 km left" broke in two on a narrow phone, and pushed the stops down at the first tick */}
            {isToday && n > 0 && (ride || km) && (
              <span className="block">
                <Held wait={!ride && far.wait}>
                  <span className="sr-only">, </span>
                  {ride ?? km}
                </Held>
              </span>
            )}
          </small>
          {stay && (
            <span className="pl-say pl-say-at">
              <Icon name="pin" strokeWidth={2.2} />
              <span className="min-w-0">{softBreaks(stay.d.name)}</span>
            </span>
          )}
          {night && night !== stay?.d.name && (
            <span className="pl-say pl-say-night">
              <Icon name="bed" strokeWidth={2} />
              <span className="min-w-0">
                <span className="sr-only">Night stay: </span>
                {softBreaks(night)}
              </span>
            </span>
          )}
          {meet && (
            <span className="pl-say">
              <Icon name="flag" strokeWidth={2.2} />
              <span className="min-w-0">{meet}</span>
            </span>
          )}
          {fit && !open && (
            <span className="pl-say pl-say-bad">
              <Icon name="timer" strokeWidth={2.2} />
              <span className="min-w-0">{fit.headline}</span>
            </span>
          )}
          {shiftNote && (
            <span className="pl-say">
              <Icon name="timer" strokeWidth={2.2} />
              <span className="min-w-0">{shiftNote}</span>
            </span>
          )}
        </button>
        {adds ? (
          <>
            <span className="pl-plus" aria-hidden>
              <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
            </span>
            {/* A rest day can have a name and a hotel without a stop on it */}
            <button type="button" onClick={() => acts.dayMenu(dayNum)} aria-label={`More for Day ${dayNum}`} className="pl-plus pl-plus-dots">
              <Icon name="more" className="w-[18px] h-[18px]" strokeWidth={3} />
            </button>
          </>
        ) : (
          p.art && <DayPic art={p.art} />
        )}
      </div>

      {pickHere && <PickNear name={stay.d.name} at={stay.d.coords ?? null} online={online} onPick={(at) => acts.pick({ title: stay.d.name, at, range: stay.range })} />}

      {!adds && (
        <div id={`day-b-${dayNum}`} className="fold" data-open={open} inert={!open}>
          <div className="fold-in">
            {seen && (
              <div>
                <div className="pl-ls">
                  {/* The card's name is a short one: the whole of it is here */}
                  {named && heading !== named && <p className="pl-full">{named}</p>}
                  {!sorting && <DayNotes day={day} onOpen={() => acts.dayNotes(dayNum)} />}
                  {fit && <DayFitBanner fit={fit} onOpen={() => acts.fit(dayNum)} className="pl-wrn-in !mt-0" />}
                  {all.length > 0 ? (
                    <DayStops
                      dayNum={dayNum}
                      stops={all}
                      route={route}
                      roadsComing={p.roadsComing}
                      nextId={p.nextId}
                      isToday={isToday}
                      nowMin={nowMin}
                      en={en}
                      canEdit={canEdit}
                      sorting={sorting}
                      docsByStop={p.docsByStop}
                      acts={acts}
                      onOrder={list.order}
                    />
                  ) : (
                    <p className="pl-none">Nothing planned yet.</p>
                  )}
                  {/* Behind the plan: from the clock and the way there. On time, "Leave by …" is in Running late. */}
                  {behind?.tone === "late" && (
                    <p className="pl-wrn pl-wrn-in">
                      <span>{behind.text}</span>
                      {canEdit && (
                        <button type="button" className="pl-soft" onClick={() => acts.late(dayNum)}>
                          Shift the day
                        </button>
                      )}
                    </p>
                  )}
                </div>
                <div className="pl-da">
                  {canEdit && state !== "done" ? (
                    <>
                      <button type="button" data-tip="add" onClick={() => acts.addStop(dayNum)} aria-label={`Add a stop to Day ${dayNum}`}>
                        <Icon name="plus" strokeWidth={1.9} />
                        Add a stop
                      </button>
                      {n - done > 1 && (
                        <button type="button" onClick={() => list.sort(dayNum)} aria-pressed={sorting} aria-label={sorting ? "Finish reordering" : `Reorder Day ${dayNum}`}>
                          {sorting ? <Icon name="check" strokeWidth={1.9} /> : <LineIcon name="grip" />}
                          {sorting ? "Finish" : "Reorder"}
                        </button>
                      )}
                    </>
                  ) : p.hasPhotos || state === "done" ? (
                    <button type="button" onClick={() => acts.photos(dayNum)}>
                      <Icon name="image" strokeWidth={1.9} />
                      Photos from this day
                    </button>
                  ) : (
                    <button type="button" onClick={() => acts.map(dayNum)}>
                      <Icon name="map" strokeWidth={1.9} />
                      See it on the map
                    </button>
                  )}
                  <button type="button" onClick={() => acts.dayMenu(dayNum)} aria-label={`More for Day ${dayNum}`} className="pl-dots">
                    <Icon name="more" strokeWidth={3} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}, same);

/** The day's own notes over its stops: a road that shuts at night, a holiday crowd. The whole of each is a tap away. */
function DayNotes({ day, onOpen }: { day: Day; onOpen: () => void }) {
  const notes = day.notes ?? [];
  if (!notes.length) return null;
  return (
    <button type="button" className="pl-dn" onClick={onOpen} aria-label={`Notes for the day: ${notes.join(" ")}`}>
      {notes.slice(0, 2).map((n, i) => (
        <span key={i}>
          <Icon name="alert" strokeWidth={1.9} />
          <span>{n}</span>
        </span>
      ))}
      {notes.length > 2 && <b>{notes.length - 2} more</b>}
    </button>
  );
}

/** A day nobody named is called by its first places, as many as fit in two lines: "Fish market, Harbour walk" */
function fewPlaces(places: string[]): string {
  let out = places[0] ?? "";
  for (const p of places.slice(1, 3)) if (`${out}, ${p}`.length <= 44) out = `${out}, ${p}`;
  return shortDayTitle(out);
}

/** A card draws again only when something it shows has changed */
function same(a: DayCardProps, b: DayCardProps): boolean {
  const keys: (keyof DayCardProps)[] = ["dayNum", "sig", "wd", "dn", "date", "state", "last", "open", "only", "sorting", "en", "online", "canEdit", "nowMin", "nextId", "morningKm", "morningGuess", "roadsComing", "meet", "late", "shiftNote", "stayKey", "art", "hasPhotos", "docsByStop", "acts", "list"];
  return keys.every((k) => a[k] === b[k]) && a.fit?.headline === b.fit?.headline && a.fit?.detail === b.fit?.detail;
}

/**
 * "Pick places near …" on a place's first empty day. A place added offline has no pin yet:
 * it's looked up by name here, and the button shows once it's found.
 */
function PickNear({ name, at, online, onPick }: { name: string; at: LatLng | null; online: boolean; onPick: (at: LatLng) => void }) {
  const found = useNamedPlace(name, online && !at);
  const where = at ?? found?.at ?? null;
  if (!where) return null;
  return (
    <div className={cn("pl-da", "border-t border-line !mt-0 !mb-0")}>
      <button type="button" onClick={() => onPick(where)}>
        <Icon name="sparkles" strokeWidth={2} />
        <span>Pick places near {softBreaks(name)}</span>
      </button>
    </div>
  );
}
