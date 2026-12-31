"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { dayDate, fmtMonthDay, fmtTime, sortStops, tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { dayHeights, dayLines, dayTotals, morningLeg, settledLeg, totalsWith, tripTotals } from "@/lib/dayNumbers";
import { dayRoute, fmtKm, legBetween, mapsDayLink, mapsName, navigateUrl, nearestKnownCoords } from "@/lib/geo";
import { seesPositions, viewers } from "@/lib/location/consent";
import { beaconMark } from "@/lib/location/marks";
import { distanceM } from "@/lib/location/fixes";
import { howFar } from "@/lib/location/distance";
import { useBeacon, useMyPosition } from "@/lib/location/useLocation";
import { whereProblem } from "@/lib/location/whereProblem";
import { isNative } from "@/lib/native";
import { EveryoneHere } from "../agency/EveryoneHere";
import { myDot, type MapExtras, type MapMark, MapView as MapWindow } from "@/lib/mapExtras";
import type { LatLng, MeetingPoint, Stop, Trip } from "@/lib/types";
import { currentMeetingPoint, meetingPointsOn } from "@/lib/location/meetingPoint";
import type { NearPlace } from "@/lib/nearby";
import { WIDE_MIN } from "@/lib/desk";
import { isMinWidth } from "../desk/useMinWidth";
import { liveStop } from "@/lib/liveStop";
import { dateOf, sayDay, weekdayOf } from "@/lib/planWords";
import { reducedMotion } from "../ui/motion";
import { PaperButton } from "../paper";
import { canManage } from "@/lib/agency";
import { nightStop, saysNoPlace } from "@/lib/nightStop";
import { patchStop } from "@/lib/ops";
import { dayStay, dayTitle, stopPlace, usePlanEnglish } from "@/lib/planText";
import { switchTab } from "@/lib/router";
import { aroundOf, stopArt } from "@/lib/stopArt";
import { dayColor } from "@/lib/theme";
import { useTripUI } from "@/lib/ui-state";
import { setDistanceUnit, unitWord, type DistanceUnit } from "@/lib/units";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Icon, type IconName } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { DayFitBanner, DayFitSheet, useDayFits } from "./DayFit";
import { DayNumbers } from "./DayNumbers";
import { DEFAULT_TITLE } from "./plan/acts";
import { legWords } from "./plan/legWords";
import { MeetingPointCard, MeetingPointSheet } from "./MeetingPoint";
import { journeyOf } from "@/lib/journey/model";
import { JourneySheet } from "./JourneySheet";
import { useDark } from "./map/core";
import { FullScreen } from "./map/FullScreen";
import { NearbySheet } from "./NearbySheet";
import { PinDrop } from "./PinDrop";
import { OffMapSheet, type OffMapStop } from "./map/OffMapSheet";
import { RouteMap, type MapDay, type MapTool } from "./RouteMap";
import { TrackSheet } from "./TrackSheet";
import { VideoSheet } from "./VideoSheet";
import { pinsToCheck, Segmented } from "./parts";
import { photoPlace, shortPlace } from "./placeName";
import { useTripData } from "./TripContext";
import type { PinSearch } from "./usePinSearch";
import { going } from "@/lib/skipped";

const smooth = (): ScrollBehavior => (reducedMotion() ? "auto" : "smooth");
const plural = (n: number, one: string) => `${n}\u00a0${one}${n === 1 ? "" : "s"}`;

/** What the search for missing pins is doing, in words (usePinSearch) */
function searchWords(p: PinSearch | null | undefined): string | null {
  if (!p) return null;
  if (p.state === "looking") return `Finding places on the map, ${plural(p.left, "stop")} to go`;
  return p.state === "offline" ? `No signal. Orbit looks for ${p.left === 1 ? "the last stop" : `the other ${p.left} stops`} when it's back.` : `The place search is busy. Orbit tries again by itself, ${plural(p.left, "stop")} to go.`;
}

/** Where the one live map stands: on the page or in full screen. It moves there as it is, with the spot it shows. */
function Slot({ host, className, more = 0 }: { host: HTMLElement | null; className?: string; /** Room for the card under the map */ more?: number }) {
  const at = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (host) at.current?.append(host);
  }, [host]);
  return <div ref={at} className={className} style={more ? { marginBottom: 0, paddingBottom: more, boxSizing: "content-box" } : undefined} />;
}

/**
 * The Plan's Map view: one map of the trip (the real map when it loads, else the route sketch) with a card for the
 * stop that was tapped, the day chips, and the days as a list. `onPlan` opens a day, or one stop of it, in the Days view.
 */
export function MapView({ onPlan }: { onPlan: (day: number, stopId?: string) => void }) {
  const { trip, user, photos, roadsBusy, roadsComing, canEdit, pinSearch } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [ui, setUI] = useTripUI(trip.id);
  const unit = useDistanceUnit();
  const dark = useDark();
  const [full, setFull] = useState(false);
  const fullNow = useRef(full);
  fullNow.current = full;
  /** The stop whose card is open */
  const [picked, setPicked] = useState<string | null>(null);
  /** The stops whose pins are being placed, one after the other, and the one that is up */
  const [placing, setPlacing] = useState<{ ids: string[]; at: number } | null>(null);
  const [offMap, setOffMap] = useState(false);
  const [video, setVideo] = useState(false);
  const mapCard = useRef<HTMLDivElement>(null);
  const [host] = useState(() => {
    if (typeof document === "undefined") return null;
    const el = document.createElement("div");
    el.className = "om-host";
    return el;
  });
  /** Where a finger is on the day's height graph */
  const [scrub, setScrub] = useState<LatLng | null>(null);
  /** The track sheet, opened from a day */
  const [trackDay, setTrackDay] = useState<number | null>(null);
  /** The days that do not fit their own times (organisers only), and the one opened */
  const fits = useDayFits(trip, canEdit, en);
  const [fitDay, setFitDay] = useState<number | null>(null);
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const live = phase.phase === "live";
  const today = phase.phase === "live" ? phase.day : null;
  const focus = ui.mapDay !== null && trip.days[ui.mapDay - 1] ? ui.mapDay : null;

  const sortedDays = useMemo(() => trip.days.map((d) => ({ ...d, stops: sortStops(going(d.stops)) })), [trip.days]);
  /** Each day's totals, with the way from last night's place counted in */
  const mornings = useMemo(() => sortedDays.map((_, i) => morningLeg(sortedDays, i)), [sortedDays]);
  const totals = useMemo(() => sortedDays.map((d, i) => totalsWith(dayTotals(d), mornings[i])), [sortedDays, mornings]);
  /** The roads of a day are on their way: its distance waits for them, as on its card in the plan */
  const waits = (day: number) => roadsComing.has(day) && totals[day - 1].estimated;
  const nameOf = useCallback((s: Stop) => shortPlace(stopPlace(s, en)) || stopPlace(s, en), [en]);
  const mapDays: MapDay[] = useMemo(
    () =>
      sortedDays.map((d, i): MapDay => {
        const byId = new Map(d.stops.map((s) => [s.id, s]));
        const wrong = new Set(totals[i].wrong);
        const point = (s: Stop) => ({ id: s.id, name: nameOf(s), coords: s.coords!, art: stopArt(s, aroundOf(trip, s.id)) ?? undefined, done: live && !!s.done, check: wrong.has(s.id) || !!s.pin?.in });
        const morning = mornings[i];
        const sleep = nightStop(d);
        const night = sleep && point(sleep);
        // "Hotel", "Dinner": the plan's own words for the night say more
        if (night && saysNoPlace(night.name) && dayStay(d, en)) night.name = shortPlace(dayStay(d, en));
        return {
          day: i + 1,
          color: dayColor(i + 1, dark),
          points: d.stops.filter((s) => s.coords).map(point),
          ...(night ? { night } : {}),
          // The organiser's own track stands in for the router's line where it goes (lib/dayNumbers.ts)
          legs: [
            ...(morning ? [{ line: morning.line.line, dashed: morning.line.dashed, guess: morning.line.guess, done: live && !!morning.to.done, far: roadsComing.has(i + 1) && !settledLeg(morning.leg, morning.from, morning.to) ? undefined : fmtKm(morning.leg.km, morning.leg.estimated, unit) }] : []),
            ...dayLines(d).map((l) => {
              const [a, b] = [l.from && byId.get(l.from), l.to && byId.get(l.to)];
              if (!a || !b) return { ...l, far: d.track ? fmtKm(d.track.km, false, unit) : undefined };
              const way = wrong.has(a.id) || wrong.has(b.id) ? null : legBetween(a, b);
              const leg = roadsComing.has(i + 1) ? settledLeg(way, a, b) : way;
              return { ...l, done: live && !!a.done && !!b.done, far: leg && leg.km >= 1 ? fmtKm(leg.km, leg.estimated, unit) : undefined };
            }),
          ],
        };
      }),
    [sortedDays, mornings, totals, roadsComing, nameOf, trip, live, dark, unit, en],
  );
  const total = tripTotals(trip);
  const dayNow = focus !== null ? totals[focus - 1] : null;
  const shown = focus !== null ? [{ d: sortedDays[focus - 1], day: focus }] : sortedDays.map((d, i) => ({ d, day: i + 1 }));
  const shownStops = shown.reduce((n, x) => n + x.d.stops.length, 0);
  const pinnedStops = shown.reduce((n, x) => n + x.d.stops.filter((s) => s.coords).length, 0);
  /** Pins that can't be right, and stops that stand on their town only */
  const toCheck = shown.flatMap((x) => mapDays[x.day - 1].points.filter((p) => p.check).map((p) => p.id));
  const missing: OffMapStop[] = shown.flatMap(({ d, day }) =>
    d.stops
      .filter((s) => !s.coords)
      .map((s) => ({ id: s.id, name: stopPlace(s, en), day, when: `${sayDay(dayDate(trip, day))}, ${fmtTime(s.time)}`, noPlace: !mapsName(s), waiting: !!s.pinQuery })),
  );
  const heading = focus !== null ? sayDayTitle(focus, dayDate(trip, focus)) : "The whole trip";
  const [far, farUnit] = splitDistance(fmtKm(total.km, total.estimated, unit), unit);
  const stats = [
    { val: String(trip.days.length), lbl: trip.days.length === 1 ? "day" : "days" },
    ...(total.known ? [{ val: total.estimated && roadsComing.size ? "…" : far, lbl: farUnit }] : []),
    { val: String(total.stops), lbl: total.stops === 1 ? "stop" : "stops" },
    ...(total.known ? [] : [{ val: String(trip.members.length), lbl: trip.members.length === 1 ? "member" : "members" }]),
    { val: String(photos.length), lbl: photos.length === 1 ? "photo" : "photos", photos: photos.length > 0 },
  ];

  // A day on the map always has one of its stops on the card: the one that was tapped, else where the group goes next
  const next = useMemo(() => liveStop(trip, now, canEdit)?.stop?.id, [trip, now, canEdit]);
  const standing = useMemo(() => {
    const pinned = focus !== null ? sortedDays[focus - 1].stops.filter((s) => s.coords) : [];
    return (pinned.find((s) => s.id === next) ?? pinned.find((s) => !s.done) ?? pinned[0])?.id ?? null;
  }, [focus, next, sortedDays]);
  // The stop on the card, with its day and the way there from the stop before, or from last night's place
  const card = useMemo(() => {
    const id = picked ?? standing;
    if (!id) return null;
    for (let i = 0; i < sortedDays.length; i++) {
      const stops = sortedDays[i].stops;
      const at = stops.findIndex((s) => s.id === id);
      if (at < 0) continue;
      const morning = mornings[i];
      const prev = morning?.to.id === id ? morning.from : at > 0 ? stops[at - 1] : null;
      const leg = morning?.to.id === id ? morning.leg : at > 0 ? dayRoute(stops).legs[at - 1] : null;
      return { stop: stops[at], day: i + 1, prev, leg: prev && roadsComing.has(i + 1) ? settledLeg(leg, prev, stops[at]) : leg };
    }
    return null;
  }, [picked, standing, sortedDays, mornings, roadsComing]);
  // A stop that was deleted, or lost its pin, takes its card with it
  useEffect(() => {
    if (picked && !card?.stop.coords) setPicked(null);
  }, [picked, card]);

  function setDay(day: number | null) {
    setPicked(null);
    // The map goes to the day, not back to where a button once sent it
    setView(null);
    setUI({ mapDay: day });
  }
  const showMap = () => mapCard.current?.scrollIntoView({ behavior: smooth(), block: "start" });
  /** Tapping a day focuses it on the map — and brings the map into view, so the tap visibly does something. */
  function focusDay(n: number) {
    setDay(n);
    showMap();
  }
  function toPlan(day: number, stopId?: string) {
    setFull(false);
    setPicked(null);
    onPlan(day, stopId);
  }

  // Once the trip is over: its route as a picture to share
  const over = phase.phase === "done";
  const journey = useMemo(() => (over ? journeyOf(trip, (s) => shortPlace(stopPlace(s, en)), unit) : null), [over, trip, en, unit]);
  const [picture, setPicture] = useState(false);

  const dayLink = focus !== null ? mapsDayLink(sortedDays[focus - 1].stops) : null;
  // The picked day's meeting points, or today's next one on the whole trip
  const nowPoint = currentMeetingPoint(trip, now);
  const meets = useMemo(() => (focus !== null ? meetingPointsOn(trip, focus) : nowPoint ? [nowPoint] : []), [trip, focus, nowPoint]);
  const [meetEdit, setMeetEdit] = useState<MeetingPoint | "new" | null>(null);
  /** Where a button on this page sent the map */
  const [view, setView] = useState<MapWindow | null>(null);
  const lookAt = (points: LatLng[]) => {
    setView({ key: `${Date.now()}`, points });
    if (!full) showMap();
  };
  // My own dot, after a tap on the locate button. It is read and drawn on this phone and sent nowhere.
  const [locating, setLocating] = useState(false);
  const mine = useMyPosition(locating);
  const tick = useNow(15_000).getTime();
  const me = useMemo(() => myDot(mine.fix, Math.max(tick, mine.fix?.at ?? 0), unit), [mine.fix, tick, unit]);
  const wantMe = useRef(false);
  /** Me, with the nearest thing the map shows when it is close enough to walk or drive to, so the dot has somewhere to be */
  const toMe = (at: LatLng) => {
    const near = [...meets.map((p) => p.coords), ...mapDays.filter((d) => focus === null || d.day === focus).flatMap((d) => d.points.map((p) => p.coords))]
      .map((c) => ({ c, m: distanceM(at, c) }))
      .sort((a, b) => a.m - b.m)[0];
    setView({ key: `me-${Date.now()}`, points: near && near.m < 5_000 ? [at, near.c] : [at] });
  };
  useEffect(() => {
    if (!me || !wantMe.current) return;
    wantMe.current = false;
    toMe(me.coords);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);
  function locate() {
    if (me) return toMe(me.coords);
    wantMe.current = true;
    setLocating(true);
    void mine.ask();
  }
  const awayFrom = me && focus === today && nowPoint ? howFar(mine.fix, nowPoint.coords, tick, unit) : null;
  // The leader or the bus, when they show the group where they are; my own is the dot above
  const leader = viewers(trip).find((m) => m.userId !== user.id)?.name;
  const beacon = useBeacon(trip.id, today !== null, tick, leader?.split(/\s+/)[0]);
  const seen = beacon && beacon.uid !== user.id ? beacon : null;
  const seenName = seen ? trip.members.find((m) => m.userId === seen.uid)?.name : undefined;
  const [everyone, setEveryone] = useState(false);
  // "Near this stop": the listed places are numbered pins while its sheet is open. On a phone the map fills the
  // screen above the sheet; the map goes back to where it was afterwards.
  const nearId = ui.nearStop;
  const nearStop = useMemo(() => (nearId ? sortedDays.flatMap((d) => d.stops).find((s) => s.id === nearId) : undefined), [nearId, sortedDays]);
  const [nearPlaces, setNearPlaces] = useState<NearPlace[]>([]);
  /** The numbered place that was tapped on the map */
  const [nearPick, setNearPick] = useState<string | null>(null);
  const wasFull = useRef(false);
  const nearPinned = !!nearStop?.coords;
  useEffect(() => {
    if (!nearId) return;
    setNearPlaces([]);
    setNearPick(null);
    setPicked(null);
    if (!nearPinned || isMinWidth(WIDE_MIN)) return;
    wasFull.current = fullNow.current;
    setFull(true);
    return () => setFull(wasFull.current);
  }, [nearId, nearPinned]);
  const nearMarks = useMemo<MapMark[] | null>(
    () => (nearStop?.coords ? nearPlaces.map((p, i): MapMark => ({ id: `near-${p.id}`, kind: "near", coords: { lat: p.lat, lng: p.lng }, text: String(i + 1), label: `${i + 1}. ${p.name}`, ...(p.id === nearPick ? { name: p.name } : {}) })) : null),
    [nearStop, nearPlaces, nearPick],
  );
  const nearView = useMemo<MapWindow | null>(
    () => (nearStop?.coords ? { key: `${nearStop.id}|${nearPlaces.map((p) => p.id).join()}`, points: [nearStop.coords, ...nearPlaces.map((p) => ({ lat: p.lat, lng: p.lng }))], back: true, bottom: isMinWidth(WIDE_MIN) ? undefined : Math.round(window.innerHeight * 0.56) } : null),
    [nearStop, nearPlaces],
  );
  const marks = useMemo<MapMark[]>(
    () => nearMarks ?? [
      ...meets.map((p): MapMark => ({ id: `meet-${p.id}`, kind: "meeting", coords: p.coords, name: p.name, label: `Meeting point: ${p.name}` })),
      ...(seen && (focus === null || focus === today) ? [beaconMark(seen, seenName, unit)] : []),
    ],
    [nearMarks, meets, seen, seenName, unit, focus, today],
  );
  const extras: MapExtras = useMemo(() => ({ me, scrub, marks, view: nearView ?? view }), [me, scrub, marks, nearView, view]);
  const whereProblemText = locating && !mine.fix ? whereProblem(mine.problem ?? mine.access, isNative()) : null;
  const seenHere = seen && (focus === null || focus === today);
  const whereRow = locating && (
    <div className="px-4 py-1.5 flex items-center gap-3">
      <p role="status" className="min-w-0 flex-1 t-label text-muted">
        {me ? (
          <>
            <span className="font-semibold text-ink">{me.label}.</span> {awayFrom && nowPoint ? `${nowPoint.name}: ${awayFrom.line} ` : ""}Your dot stays on this phone.
          </>
        ) : (
          (whereProblemText ?? (mine.access === "ask" ? "Your phone hasn't allowed it yet." : "Finding where you are…"))
        )}
      </p>
      <button type="button" onClick={() => setLocating(false)} className="min-h-12 px-2 t-label font-semibold text-orbit-700 dark:text-orbit-300 shrink-0">
        {me ? "Hide" : "Close"}
      </button>
    </div>
  );
  // On a small phone the height graph would leave little of the full-screen map: there it opens on a tap
  const hasHeights = useMemo(() => focus !== null && !!dayHeights(sortedDays[focus - 1], () => ""), [focus, sortedDays]);
  const [graph, setGraph] = useState(() => typeof window !== "undefined" && window.innerHeight >= 780);
  const numbers = (small: boolean) => focus !== null && <DayNumbers key={focus} small={small} day={sortedDays[focus - 1]} total={totals[focus - 1]} waits={waits(focus)} n={focus} en={en} unit={unit} me={me && me.current && !me.rough ? me.coords : null} color={dayColor(focus, dark)} onScrub={setScrub} onTrack={canEdit && !small ? () => setTrackDay(focus) : undefined} />;

  /* ---------- the map with its card: one piece that moves between the page and full screen ---------- */
  const finding = searchWords(pinSearch);
  const place = (ids: string[]) => {
    setOffMap(false);
    setPlacing({ ids, at: 0 });
  };
  const placeable = missing.filter((s) => !s.noPlace);
  const placeAll = () => place((placeable.length ? placeable : missing).map((s) => s.id));
  const dayEmpty = focus !== null && shownStops > 0 && !pinnedStops;
  const [cover, setCover] = useState(0);
  // With very large text the card would hide most of the map: on the page it then stands under the map, not on it
  const under = !full && !nearId && cover > 0 && typeof window !== "undefined" && cover > 0.55 * Math.min(430, Math.max(300, window.innerHeight - 340));
  const coverBox = useCallback((el: HTMLDivElement | null) => {
    if (!el) return setCover(0);
    const ro = new ResizeObserver(() => setCover(el.offsetHeight));
    ro.observe(el);
    return () => {
      ro.disconnect();
      setCover(0);
    };
  }, []);
  const above: MapTool[] = full ? [] : [{ icon: "expand", label: "Open the map full screen", onClick: () => setFull(true) }];
  const below: MapTool[] = [{ icon: "locate", label: me ? "Go to where I am" : "Show where I am", onClick: locate, on: !!me }];
  const nothing = (
    <>
      <span className="om-none-pic" aria-hidden>
        <Icon name="map" className="w-7 h-7" strokeWidth={1.8} />
      </span>
      <p className="t-title text-ink">{total.stops ? "No stops on the map yet" : "Nothing to show yet"}</p>
      <p role="status" className="t-body text-muted max-w-[19rem]">
        {!total.stops ? (canEdit ? "Add a stop to the plan and it shows here." : "The stops show here once they are in the plan.") : (finding ?? (canEdit ? "Search for a stop or move the map to it." : `${trip.agency?.name ?? "Whoever plans the trip"} can put them on the map.`))}
      </p>
      {canEdit && missing.length > 0 && (
        <button type="button" onClick={placeAll} className="pp-btn pp-btn-line mt-1">
          Place {missing.length === 1 ? "it" : "them"} by hand
        </button>
      )}
    </>
  );
  const cardStop = card && !nearId ? card : null;
  const checkNote = cardStop ? (totals[cardStop.day - 1].wrong.includes(cardStop.stop.id) ? "This pin may be in the wrong place." : cardStop.stop.pin?.in ? `This pin is on ${cardStop.stop.pin.in}, not on the exact spot.` : null) : null;
  const whole = (
    <>
      <div className="absolute inset-0" style={under ? { bottom: cover + 20 } : undefined}>
      <RouteMap
        days={mapDays}
        focus={focus}
        selected={nearId ?? picked ?? standing}
        tapped={!!picked}
        onSelect={(id) => setPicked(id)}
        unit={unit}
        tripId={trip.id}
        extras={extras}
        onMark={(id) => {
          setNearPick(null);
          requestAnimationFrame(() => setNearPick(id.replace(/^near-/, "")));
        }}
        above={above}
        below={below}
        bottom={cover && !under ? cover + 12 : 0}
        empty={nothing}
      />
      </div>
      {mapDays.some((d) => d.points.length) && (cardStop || (dayEmpty && !nearId)) && (
        <div ref={coverBox} data-map-over className="pl-mc">
          {cardStop ? (
            <StopCard
              key={cardStop.stop.id}
              name={stopPlace(cardStop.stop, en)}
              when={[cardStop.day !== focus ? sayDayTitle(cardStop.day, dayDate(trip, cardStop.day)) : "", fmtTime(cardStop.stop.time), cardStop.stop.done ? "done" : ""].filter(Boolean).join(", ")}
              from={cardStop.prev && cardStop.leg && !cardStop.leg.suspect ? `${legWords(cardStop.prev, cardStop.stop, cardStop.leg, unit)} from ${photoPlace(stopPlace(cardStop.prev, en)) ? nameOf(cardStop.prev) : "the stop before"}` : null}
              check={checkNote}
              goUrl={navigateUrl(cardStop.stop)}
              onPlan={() => toPlan(cardStop.day, cardStop.stop.id)}
              onNear={() => setUI({ nearStop: cardStop.stop.id })}
              onMove={canEdit ? () => place([cardStop.stop.id]) : undefined}
              onClose={picked ? () => setPicked(null) : undefined}
            />
          ) : (
            <section aria-label="This day" className="p-1">
              <h3>No stop of this day is on the map yet</h3>
              <p>{finding ?? (canEdit ? "The other days are shown faintly." : "Whoever plans the trip can put them there.")}</p>
              {canEdit && (
                <div className="pl-mc-a">
                  <button type="button" onClick={placeAll}>
                    Place {missing.length === 1 ? "it" : "them"} by hand
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {picked && cardStop ? `${stopPlace(cardStop.stop, en)}, ${fmtTime(cardStop.stop.time)}. Its card is open on the map.` : ""}
      </p>
    </>
  );
  const chips = (inside: boolean) => <DayChips trip={trip} focus={focus} today={today} inside={inside} onPick={setDay} />;

  /* ---------- under the map ---------- */
  // One picked day: what it adds up to, and the whole day in Google Maps with its stops in order
  const dayRow = (small: boolean) =>
    focus !== null &&
    dayNow && (
      <div className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex-[1_1_9em] min-w-0 pl-p">
            {!small && <span className="block t-title text-ink">{heading}</span>}
            {[plural(shownStops, "stop"), dayNow.known && !waits(focus) ? fmtKm(dayNow.km, dayNow.estimated, unit) : ""].filter(Boolean).join(", ")}
          </p>
          {small && hasHeights && (
            <button type="button" aria-expanded={graph} onClick={() => setGraph(!graph)} className="pl-soft">
              {graph ? "Hide heights" : "Heights"}
            </button>
          )}
          {dayLink && (
            <a href={dayLink.url} target="_blank" rel="noopener noreferrer" aria-label={`Open Day ${focus} in Google Maps, ${dayLink.stops < shownStops ? `${dayLink.stops} of its ${shownStops} stops` : "its stops"} in order${dayLink.whole ? "" : ", without the flight"}`} className="pl-soft inline-flex items-center">
              {dayLink.whole ? "Google Maps" : "Google Maps, no flight"}
            </a>
          )}
        </div>
        {dayLink && dayLink.stops < shownStops && !small && (
          <p className="mt-1.5 t-label text-muted">
            Google Maps gets {dayLink.stops} of these {shownStops} stops.
          </p>
        )}
      </div>
    );
  /** A line that opens something */
  const line = (icon: IconName, text: string, onClick: () => void, tone = "text-ink") => (
    <button type="button" onClick={onClick} className={cn("w-full min-h-14 px-4 py-2.5 flex items-center gap-3 text-left t-body font-semibold", tone)}>
      <Icon name={icon} className="w-5 h-5 shrink-0" strokeWidth={1.9} />
      <span className="min-w-0 flex-1">{text}</span>
      <Icon name="chevronRight" className="w-5 h-5 shrink-0 text-control" strokeWidth={1.9} />
    </button>
  );
  const anyPin = mapDays.some((d) => d.points.length > 0);
  const checkLine =
    toCheck.length > 0 &&
    line(
      "alert",
      pinsToCheck(toCheck.length),
      // The next one each time
      () => {
        setPicked(toCheck[(toCheck.indexOf(picked ?? "") + 1) % toCheck.length]);
        if (!full) showMap();
      },
      "text-gold-800",
    );
  const missingLine = anyPin && missing.length > 0 && line("pin", missing.length === shownStops ? `None of the ${plural(shownStops, "stop")} is on the map yet` : `${missing.length} of ${plural(shownStops, "stop")} ${missing.length === 1 ? "isn't" : "aren't"} on the map yet`, () => setOffMap(true));
  const findingLine = finding && anyPin && (
    <p role="status" className="px-4 py-3 pl-p">
      {finding}
    </p>
  );
  const fit = focus !== null ? fits[focus - 1] : null;

  /* ---------- pins by hand ---------- */
  const upId = placing?.ids[placing.at];
  const upDay = upId ? sortedDays.findIndex((d) => d.stops.some((s) => s.id === upId)) : -1;
  const up = upDay >= 0 ? sortedDays[upDay].stops.find((s) => s.id === upId) : undefined;
  const nextUp = () => setPlacing((p) => (p && p.at + 1 < p.ids.length ? { ...p, at: p.at + 1 } : null));
  function placed(stop: Stop, coords: LatLng) {
    const last = !placing || placing.at + 1 >= placing.ids.length;
    const many = (placing?.ids.length ?? 1) > 1;
    nextUp();
    // The pin is this person's now, and the search for it is over
    patchStop(trip, stop.id, { coords, pin: undefined, pinQuery: undefined }).then(
      () => {
        if (last && !many) {
          setPicked(stop.id);
          toast(stop.coords ? "Pin moved" : "On the map now", {
            label: "Undo",
            run: () => void patchStop(trip, stop.id, { coords: stop.coords ?? null, pin: stop.pin, pinQuery: stop.pinQuery }).catch(() => toastError("Couldn't put it back. Try again.")),
          });
        } else if (last) toast("Your pins are on the map");
      },
      (err: Error) => toastError(`Couldn't save the pin of ${nameOf(stop)}: ${err.message}`),
    );
  }

  return (
    <div className="pl-map">
      <h2 className="sr-only">{heading}</h2>
      {chips(false)}
      <div ref={mapCard} className="pl-mp">
        {/* Full screen has the one live map: this box waits underneath */}
        {!full && <Slot host={host} className="pl-mp-in" more={under ? cover + 20 : 0} />}
        {full && <div className="pl-mp-in" />}
      </div>
      {host && createPortal(whole, host)}
      {(whereRow || seenHere || focus !== null || checkLine || missingLine || findingLine) && (
        <div className="pp-card overflow-hidden divide-y divide-line">
          {!full && whereRow}
          {seenHere && <p className="px-4 py-3 pl-p !text-ink">{seen!.line}</p>}
          {dayRow(false)}
          {findingLine}
          {missingLine}
          {checkLine}
          {fit && (
            <div className="p-3">
              <DayFitBanner fit={fit} onOpen={() => setFitDay(focus)} className="pl-wrn-in !m-0" />
            </div>
          )}
          {!full && numbers(false)}
        </div>
      )}
      {meets.map((p) => (
        <MeetingPointCard key={p.id} point={p} onMap={() => lookAt([p.coords])} onEdit={canEdit ? () => setMeetEdit(p) : undefined} />
      ))}
      {canEdit && focus !== null && phase.phase !== "done" && (
        <PaperButton icon="flag" onClick={() => setMeetEdit("new")}>
          {meets.length ? "Add another meeting point" : `Set a meeting point for Day ${focus}`}
        </PaperButton>
      )}
      {today !== null && seesPositions(trip, user.id) && (
        <PaperButton icon="users" onClick={() => setEveryone(true)}>
          Is everyone here?
        </PaperButton>
      )}
      {everyone && (
        <EveryoneHere
          onClose={() => setEveryone(false)}
          onRollCall={
            canManage(trip, user.id)
              ? () => {
                  setEveryone(false);
                  setUI({ manageOpen: "roll" });
                  switchTab(trip.id, "manage");
                }
              : undefined
          }
        />
      )}
      {meetEdit && <MeetingPointSheet day={meetEdit === "new" ? (focus ?? today ?? 1) : meetEdit.day} point={meetEdit === "new" ? null : meetEdit} onClose={() => setMeetEdit(null)} />}

      {full && (
        <FullScreen
          title={nearStop ? `Near ${nameOf(nearStop)}` : heading}
          closeLabel="Close the full-screen map"
          onClose={() => (nearId ? setUI({ nearStop: null }) : setFull(false))}
          footer={
            nearId ? undefined : (
              <div className="divide-y divide-line">
                {whereRow}
                {graph && hasHeights && numbers(true)}
                {chips(true)}
                {dayRow(true)}
              </div>
            )
          }
        >
          <Slot host={host} className="absolute inset-0" />
        </FullScreen>
      )}
      {/* After the full-screen map, and only once it is there: the sheet opens on top of it */}
      {nearId && (full || !nearPinned || isMinWidth(WIDE_MIN)) && <NearbySheet key={nearId} open stopId={nearId} onPlaces={setNearPlaces} picked={nearPick} onClose={() => setUI({ nearStop: null })} />}
      {offMap && <OffMapSheet stops={missing} state={finding} canPlace={canEdit} onPlace={place} onClose={() => setOffMap(false)} />}
      {fitDay !== null && <DayFitSheet key={fitDay} trip={trip} day={fitDay} en={en} onClose={() => setFitDay(null)} />}
      {trackDay !== null && <TrackSheet open day={trackDay} onClose={() => setTrackDay(null)} />}
      {up && placing && (
        <PinDrop
          id={up.id}
          title={stopPlace(up, en)}
          start={up.coords ?? null}
          near={up.coords ? null : nearestKnownCoords(sortedDays, upDay)}
          tripId={trip.id}
          others={sortedDays[upDay].stops.filter((s) => s.coords && s.id !== up.id).map((s) => ({ name: nameOf(s), coords: s.coords! }))}
          step={placing.ids.length > 1 ? { n: placing.at + 1, of: placing.ids.length } : undefined}
          onSkip={placing.ids.length > 1 ? nextUp : undefined}
          onPick={(coords) => placed(up, coords)}
          onClose={() => setPlacing(null)}
        />
      )}

      <div className="pp-card flex py-3.5">
        {stats.map((s, i) => {
          const cls = cn("flex-auto min-w-fit min-h-11 px-2.5 flex flex-col items-center justify-center text-center", i > 0 && "border-l border-line");
          const words = (
            <>
              <span className={cn("t-title tabular-nums whitespace-nowrap", s.photos ? "text-orbit-600 dark:text-orbit-300" : "text-ink")}>{s.val}</span>
              <span className="t-label text-muted">{s.lbl}</span>
            </>
          );
          // The photo count opens the trip's Photos section, where photos live
          return s.photos ? (
            <button key={s.lbl} type="button" onClick={() => switchTab(trip.id, "photos")} aria-label={`${s.val} ${s.lbl}, open Photos`} className={cls}>
              {words}
            </button>
          ) : (
            <p key={s.lbl} className={cls}>
              {words}
            </p>
          );
        })}
      </div>

      {roadsBusy && (
        <p className="t-label text-muted text-center flex items-center justify-center gap-1.5">
          <Icon name="car" className="w-4 h-4" strokeWidth={1.9} />
          Getting road routes…
        </p>
      )}

      {journey && (
        <button type="button" onClick={() => setPicture(true)} className="pl-nt !mt-0">
          <span className="pl-pic pl-pic-tile" aria-hidden>
            <Icon name="map" strokeWidth={1.8} />
          </span>
          <span>
            <b>Our journey, in one picture</b>
            <small>The whole route on a map to share, without photos or names</small>
          </span>
          <Icon name="chevronRight" strokeWidth={1.9} />
        </button>
      )}
      {picture && journey && (
        <JourneySheet
          journey={journey}
          onClose={() => setPicture(false)}
          onVideo={() => {
            setPicture(false);
            setVideo(true);
          }}
        />
      )}
      {total.stops > 0 && (
        <button type="button" onClick={() => setVideo(true)} className="pl-nt !mt-0">
          <span className="pl-pic pl-pic-tile" aria-hidden>
            <Icon name="video" strokeWidth={1.8} />
          </span>
          <span>
            <b>Make a trip video</b>
            <small>Your route, the drive and photos at each stop, for WhatsApp Status and Reels</small>
          </span>
          <Icon name="chevronRight" strokeWidth={1.9} />
        </button>
      )}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}

      <section className="pp-card overflow-hidden" aria-labelledby="pl-days-h">
        <h2 id="pl-days-h" className="px-4 pt-3.5 pb-1 t-title text-ink">
          Day by day
        </h2>
        <ul className="divide-y divide-line">
          {sortedDays.map((d, i) => {
            const n = i + 1;
            const r = totals[i];
            const title = dayTitle(d, en);
            const off = d.stops.filter((s) => !s.coords).length;
            const bits = [r.known && !waits(n) ? fmtKm(r.km, r.estimated, unit) : plural(d.stops.length, "stop"), d.stay ? dayStay(d, en) : ""].filter(Boolean).join(", ");
            return (
              <li key={n} className={cn("flex items-stretch", focus === n && "bg-orbit-50")}>
                <button type="button" onClick={() => focusDay(n)} aria-label={`Show Day ${n} on the map`} className="flex-1 min-w-0 min-h-16 text-left pl-4 pr-2 py-2.5 flex items-center gap-3">
                  <span aria-hidden className="w-3 h-3 rounded-full shrink-0" style={{ background: dayColor(n, dark) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block t-body font-bold text-ink text-pretty [overflow-wrap:anywhere]">{DEFAULT_TITLE.test(title) || !title ? `Day ${n}` : title}</span>
                    <span className="block pl-p">
                      {sayDay(dayDate(trip, n))}
                      {n === today ? ", today" : ""}
                    </span>
                    <span className="block pl-p">
                      {bits}
                      {r.suspect > 0 && <span className="font-semibold text-gold-800">, {pinsToCheck(r.suspect)}</span>}
                    </span>
                    {anyPin && off > 0 && <span className="block pl-p">{off === d.stops.length ? "Not on the map yet" : `${plural(off, "stop")} not on the map`}</span>}
                    {fits[i] && <span className="pl-say pl-say-bad">{fits[i]!.headline}</span>}
                  </span>
                </button>
                <button type="button" onClick={() => toPlan(n)} aria-label={`Open Day ${n} in Days`} className="w-14 shrink-0 flex items-center justify-center text-orbit-600 dark:text-orbit-300">
                  <Icon name="calendar" className="w-5 h-5" strokeWidth={1.9} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <UnitChoice unit={unit} />
    </div>
  );
}

/** "Day 8, Mon, Jan 4": which Monday. On a trip without dates "Day 8". */
function sayDayTitle(n: number, date: Date): string {
  const day = `Day ${n}`;
  const said = sayDay(date);
  return said === day ? day : `${day}, ${said}`;
}

/** "≈ 12,396" and "km", for the tile: "under 1" and "km" for a trip in one place */
function splitDistance(said: string, unit: DistanceUnit): [string, string] {
  const at = said.lastIndexOf("\u00a0");
  return [said.slice(0, at).replace("≈\u00a0", "≈"), unitWord(unit, true)];
}

/** All days, then each day of the trip. The chosen one stands in sight; on a long trip the month is said too. */
function DayChips({ trip, focus, today, inside, onPick }: { trip: Trip; focus: number | null; today: number | null; inside: boolean; onPick: (day: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: smooth() });
  }, [focus]);
  const months = trip.days.length > 27 && dateOf(dayDate(trip, 1)) === dayDate(trip, 1).getDate();
  return (
    <div ref={row} className={cn("pl-dch no-scrollbar", inside && "pl-dch-in")} role="group" aria-label="Day on the map">
      <button type="button" aria-pressed={focus === null} onClick={() => onPick(null)}>
        All
        <b>days</b>
      </button>
      {trip.days.map((_, i) => {
        const n = i + 1;
        const d = dayDate(trip, n);
        return (
          <button key={n} type="button" aria-pressed={focus === n} aria-label={`Day ${n}, ${sayDay(d)}${n === today ? ", today" : ""}`} onClick={() => onPick(focus === n ? null : n)}>
            {weekdayOf(d)}
            <b>{months ? fmtMonthDay(d) : dateOf(d)}</b>
          </button>
        );
      })}
    </div>
  );
}

/** Kilometres or miles, for this device: kept like the Light and Dark choice (lib/units.ts). */
function UnitChoice({ unit }: { unit: DistanceUnit }) {
  return (
    <div className="pp-card px-4 py-3 flex items-center gap-3">
      <p className="min-w-0 flex-1">
        <span className="block t-body font-bold text-ink">Distances</span>
        <span className="block pl-p">On this device</span>
      </p>
      <Segmented
        label="Distances in"
        className="w-36 shrink-0"
        options={[
          { key: "km", label: "km" },
          { key: "mi", label: "miles" },
        ]}
        value={unit}
        onChange={setDistanceUnit}
      />
    </div>
  );
}

/** The card of one stop on the map: which and when, the way there in gold, and what else can be done with it. */
function StopCard({ name, when, from, check, goUrl, onPlan, onNear, onMove, onClose }: { name: string; when: string; from: string | null; /** What is wrong with its pin */ check: string | null; goUrl: string | null; onPlan: () => void; onNear: () => void; onMove?: () => void; onClose?: () => void }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="animate-fade-up [animation-duration:0.18s]">
      <div className="pl-mc-r">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="line-clamp-2">
            {name}
          </h3>
          <p>{when}</p>
          {from && <p>{from}</p>}
          {check && <p className="!text-gold-800 font-semibold">{check}</p>}
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close" className="pl-mc-x">
            <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
          </button>
        )}
        {goUrl && (
          <a href={goUrl} target="_blank" rel="noopener noreferrer" aria-label={`Navigate to ${name}`} className="pl-mc-go">
            <Icon name="navigate" className="w-5 h-5" strokeWidth={1.9} />
          </a>
        )}
      </div>
      <div className="pl-mc-a">
        <button type="button" onClick={onPlan}>
          Show in plan
        </button>
        <button type="button" onClick={onNear}>
          Near this stop
        </button>
        {onMove && (
          <button type="button" onClick={onMove}>
            {check ? "Fix the pin" : "Move pin"}
          </button>
        )}
      </div>
    </section>
  );
}
