"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { dayDate, fmtTime, fmtWeekdayMonthDay, sortStops, tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { dayLines, dayTotals, tripTotals } from "@/lib/dayNumbers";
import { dayRoute, fmtLeg, fmtRoute, mapsDayLink, mapsPlaceUrl } from "@/lib/geo";
import { seesPositions, viewers } from "@/lib/location/consent";
import { beaconMark } from "@/lib/location/marks";
import { distanceM } from "@/lib/location/fixes";
import { howFar } from "@/lib/location/distance";
import { useBeacon, useMyPosition } from "@/lib/location/useLocation";
import { whereProblem } from "@/lib/location/whereProblem";
import { isNative } from "@/lib/native";
import { EveryoneHere } from "../agency/EveryoneHere";
import { myDot, type MapExtras, type MapMark, MapView as MapWindow } from "@/lib/mapExtras";
import type { LatLng, MeetingPoint } from "@/lib/types";
import { currentMeetingPoint, meetingPointsOn } from "@/lib/location/meetingPoint";
import type { NearPlace } from "@/lib/nearby";
import { WIDE_MIN } from "@/lib/desk";
import { isMinWidth } from "../desk/useMinWidth";
import { canManage } from "@/lib/agency";
import { buildMarkers } from "@/lib/mapMarkers";
import { patchStop } from "@/lib/ops";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { dayStay, dayTitle, stopPlace, usePlanEnglish } from "@/lib/planText";
import { dayLine } from "@/lib/roads";
import { switchTab } from "@/lib/router";
import { dayColor } from "@/lib/theme";
import { legWay } from "@/lib/travel";
import { useTripUI } from "@/lib/ui-state";
import { inUnit, setDistanceUnit, unitWord, type DistanceUnit } from "@/lib/units";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { usePlacePhotos, type PhotoPlace } from "@/lib/usePlacePhotos";
import { Button, IconButton, buttonCls } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { DayFitBanner, DayFitSheet, useDayFits } from "./DayFit";
import { DayNumbers } from "./DayNumbers";
import { MeetingPointCard, MeetingPointSheet } from "./MeetingPoint";
import { journeyOf } from "@/lib/journey/model";
import { JourneySheet } from "./JourneySheet";
import { NearbySheet } from "./NearbySheet";
import { PinDrop } from "./PinDrop";
import { RouteMap, type MapDay } from "./RouteMap";
import { TrackSheet } from "./TrackSheet";
import { VideoSheet } from "./VideoSheet";
import { FilterPill, PanelHead, pinsToCheck, Segmented, SOFT_CARD } from "./parts";
import { shortPlace } from "./placeName";
import { useTripData } from "./TripContext";

/**
 * The Plan's Map view: one map of the trip (the real map when it loads, else the route sketch), a card for
 * the stop that was tapped, the day chips, and the days as a list. `onPlan` opens a day, or one stop of it,
 * in the Days view.
 */
export function MapView({ onPlan }: { onPlan: (day: number, stopId?: string) => void }) {
  const { trip, user, photos, roadsBusy, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [ui, setUI] = useTripUI(trip.id);
  const unit = useDistanceUnit();
  const [full, setFull] = useState(false);
  const fullNow = useRef(full);
  fullNow.current = full;
  /** The stop whose card is open */
  const [picked, setPicked] = useState<string | null>(null);
  /** The stop whose pin is being moved */
  const [moving, setMoving] = useState<string | null>(null);
  const [video, setVideo] = useState(false);
  const mapCard = useRef<HTMLDivElement>(null);
  /** Where a finger is on the day's height graph */
  const [scrub, setScrub] = useState<LatLng | null>(null);
  /** The track sheet, opened from a day */
  const [trackDay, setTrackDay] = useState<number | null>(null);
  /** The days that do not fit their own times (organisers only), and the one opened */
  const fits = useDayFits(trip, canEdit, en);
  const [fitDay, setFitDay] = useState<number | null>(null);
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;
  const focus = ui.mapDay !== null && trip.days[ui.mapDay - 1] ? ui.mapDay : null;

  const sortedDays = useMemo(() => trip.days.map((d) => ({ ...d, stops: sortStops(d.stops) })), [trip.days]);
  // A photo of each place for its marker, looked up by the stop's English name near its pin
  const online = useOnline();
  const [credits, setCredits] = useState(false);
  const photoPlaces: PhotoPlace[] = useMemo(() => sortedDays.flatMap((d) => d.stops.filter((s) => s.coords).map((s) => ({ name: stopPlace(s, true), coords: s.coords! }))), [sortedDays]);
  const placePhotos = usePlacePhotos(photoPlaces, online);
  const mapDays: MapDay[] = useMemo(
    () =>
      sortedDays.map((d, i) => ({
        day: i + 1,
        color: dayColor(i + 1),
        points: d.stops.filter((s) => s.coords).map((s) => ({ id: s.id, name: shortPlace(stopPlace(s, en)), coords: s.coords!, photo: placePhotos[photoKey(stopPlace(s, true), s.coords!)] })),
        line: dayLine(d.stops),
        // The organiser's own track stands in for the router's line where it goes (lib/dayNumbers.ts)
        legs: dayLines(d),
      })),
    [sortedDays, en, placePhotos],
  );
  // The photos that are on a marker, once each, for the credits list
  const shownPhotos = useMemo(() => {
    const { pins, dots, stops } = buildMarkers(mapDays, focus);
    const bySource = new Map<string, PlacePhoto>();
    for (const m of [...pins, ...dots, ...stops]) if (m.photo) bySource.set(m.photo.source, m.photo);
    return [...bySource.values()];
  }, [mapDays, focus]);

  const total = tripTotals(trip);
  const dayNow = focus !== null ? dayTotals(sortedDays[focus - 1]) : null;
  const shownStops = focus !== null ? sortedDays[focus - 1].stops.length : total.stops;
  const suspect = dayNow ? dayNow.suspect : sortedDays.reduce((c, d) => c + dayTotals(d).suspect, 0);
  const shownRoute = dayNow ?? total;
  const heading = focus !== null ? `${dayDate(trip, focus).toLocaleDateString("en-US", { weekday: "long" })}'s route` : "The whole trip";
  const stats = total.known
    ? [
        { val: String(trip.days.length), lbl: "days" },
        { val: `${total.estimated ? "≈" : ""}${Math.round(inUnit(total.km, unit)).toLocaleString()}`, lbl: unitWord(unit, true) },
        { val: String(total.stops), lbl: "stops" },
        { val: String(photos.length), lbl: "photos" },
      ]
    : [
        { val: String(trip.days.length), lbl: "days" },
        { val: String(total.stops), lbl: "stops" },
        { val: String(trip.members.length), lbl: "members" },
        { val: String(photos.length), lbl: "photos" },
      ];

  // The tapped stop, with its day and the way there from the stop before
  const card = useMemo(() => {
    if (!picked) return null;
    for (let i = 0; i < sortedDays.length; i++) {
      const at = sortedDays[i].stops.findIndex((s) => s.id === picked);
      if (at < 0) continue;
      const stops = sortedDays[i].stops;
      return { stop: stops[at], day: i + 1, prev: at > 0 ? stops[at - 1] : null, leg: at > 0 ? dayRoute(stops).legs[at - 1] : null };
    }
    return null;
  }, [picked, sortedDays]);
  // A stop that was deleted, or lost its pin, takes its card with it
  useEffect(() => {
    if (picked && !card?.stop.coords) setPicked(null);
  }, [picked, card]);
  // The card opens under the map: bring it clear of the bottom of the screen, where a phone's tab bar is
  const cardBox = useRef<HTMLDivElement>(null);
  /** "Open the map full screen": where focus returns when full screen closes */
  const expand = useRef<HTMLButtonElement>(null);
  const cardId = !full && card ? card.stop.id : null;
  useEffect(() => {
    if (cardId) cardBox.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [cardId]);
  const movingStop = moving ? sortedDays.flatMap((d) => d.stops).find((s) => s.id === moving) : undefined;
  const movingDay = moving ? sortedDays.findIndex((d) => d.stops.some((s) => s.id === moving)) : -1;

  function setDay(day: number | null) {
    setPicked(null);
    setUI({ mapDay: day });
  }
  /** Tapping a day focuses it on the map — and brings the map into view, so the tap visibly does something. */
  function focusDay(n: number) {
    setDay(n);
    mapCard.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
    if (!full) mapCard.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
  const wasFull = useRef(false);
  const nearPinned = !!nearStop?.coords;
  useEffect(() => {
    if (!nearId) return;
    setNearPlaces([]);
    setPicked(null);
    if (!nearPinned || isMinWidth(WIDE_MIN)) return;
    wasFull.current = fullNow.current;
    setFull(true);
    return () => setFull(wasFull.current);
  }, [nearId, nearPinned]);
  const nearMarks = useMemo<MapMark[] | null>(() => {
    if (!nearStop?.coords) return null;
    const name = shortPlace(stopPlace(nearStop, en));
    return [...nearPlaces.map((p, i): MapMark => ({ id: `near-${p.id}`, kind: "near", coords: { lat: p.lat, lng: p.lng }, text: String(i + 1), label: `${i + 1}. ${p.name}` })), { id: "near-stop", kind: "target", coords: nearStop.coords, name, label: name }];
  }, [nearStop, nearPlaces, en]);
  const nearView = useMemo<MapWindow | null>(
    () => (nearMarks ? { key: nearMarks.map((m) => m.id).join(), points: nearMarks.map((m) => m.coords), back: true, bottom: isMinWidth(WIDE_MIN) ? undefined : Math.round(window.innerHeight * 0.56) } : null),
    [nearMarks],
  );
  const marks = useMemo<MapMark[]>(
    () => nearMarks ?? [
      ...meets.map((p): MapMark => ({ id: `meet-${p.id}`, kind: "meeting", coords: p.coords, name: p.name, label: `Meeting point: ${p.name}` })),
      ...(seen && (focus === null || focus === today) ? [beaconMark(seen, seenName, unit)] : []),
    ],
    [nearMarks, meets, seen, seenName, unit, focus, today],
  );
  const extras: MapExtras = useMemo(() => ({ me, scrub, marks, view: nearView ?? view }), [me, scrub, marks, nearView, view]);
  const locateBtn = (
    <IconButton icon="compass" label={me ? "Go to where I am" : "Show where I am"} aria-pressed={!!me} className={cn("absolute right-2.5 z-10 w-12 h-12 shadow-md", full ? "top-[7.25rem]" : "top-[10.875rem]", me ? "bg-orbit-600 text-white border-orbit-600" : "bg-card/95")} iconClassName="w-5 h-5" onClick={locate} />
  );
  const whereProblemText = locating && !mine.fix ? whereProblem(mine.problem ?? mine.access, isNative()) : null;
  const whereRow = locating && (
    <div className="px-3.5 py-1.5 border-t border-line flex items-center gap-3">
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
  const numbers = (small: boolean) => focus !== null && <DayNumbers key={focus} small={small} day={sortedDays[focus - 1]} n={focus} en={en} unit={unit} me={me && me.current && !me.rough ? me.coords : null} color={dayColor(focus)} onScrub={setScrub} onTrack={canEdit && !small ? () => setTrackDay(focus) : undefined} />;
  const map = <RouteMap days={mapDays} focus={focus} selected={picked} onSelect={(id) => setPicked(id)} unit={unit} full={full} tripId={trip.id} extras={extras} />;
  const stopCard = (over: boolean) => card && (
    <StopCard
      over={over}
      key={card.stop.id}
      name={stopPlace(card.stop, en)}
      when={`Day ${card.day} · ${fmtWeekdayMonthDay(dayDate(trip, card.day))} · ${fmtTime(card.stop.time)}`}
      from={card.prev && card.leg && !card.leg.suspect ? `${[legWay(card.prev, card.stop)?.word, fmtLeg(card.leg, unit)].filter(Boolean).join(" · ")} from ${shortPlace(stopPlace(card.prev, en))}` : null}
      mapsUrl={mapsPlaceUrl(card.stop)}
      onPlan={() => toPlan(card.day, card.stop.id)}
      onNear={() => setUI({ nearStop: card.stop.id })}
      onMove={canEdit ? () => setMoving(card.stop.id) : undefined}
      onClose={() => setPicked(null)}
    />
  );
  const showAll = focus !== null && (
    <button type="button" onClick={() => setDay(null)} className="min-h-12 px-3.5 rounded-full bg-card/95 text-ink t-label font-semibold shadow-md border border-line shrink-0">
      Show all days
    </button>
  );
  const chips = (
    <div className="px-3 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
      <FilterPill active={focus === null} onClick={() => setDay(null)}>
        All days
      </FilterPill>
      {trip.days.map((_, i) => {
        const n = i + 1;
        return (
          <FilterPill key={n} active={focus === n} onClick={() => setDay(focus === n ? null : n)}>
            <span className="w-2 h-2 rounded-full" style={{ background: dayColor(n) }} aria-hidden />
            Day {n}
            {n === today ? " · Today" : ""}
          </FilterPill>
        );
      })}
    </div>
  );
  // One picked day: what it adds up to, and the whole day in Google Maps with its stops in order
  const dayRow = focus !== null && dayNow && (
    <div className="px-3.5 py-2 border-t border-line flex items-center gap-3">
      <p className="min-w-0 flex-1 t-caption text-muted">
        <span className="block t-label font-semibold text-ink">Day {focus}</span>
        {[`${shownStops} stop${shownStops === 1 ? "" : "s"}`, dayNow.known ? fmtRoute(dayNow, unit) : ""].filter(Boolean).join(" · ")}
      </p>
      {dayLink && (
        <a
          href={dayLink.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={dayLink.whole ? `Open Day ${focus} in Google Maps, its stops in order` : `Open the part of Day ${focus} without the flight in Google Maps, its stops in order`}
          className={buttonCls({ variant: "secondary", size: "md", className: "min-h-12 shrink-0 gap-1.5" })}
        >
          <Icon name="navigate" className="w-4 h-4" strokeWidth={2.2} />
          {dayLink.whole ? "Day in Google Maps" : "Google Maps, no flight"}
        </a>
      )}
    </div>
  );

  return (
    <>
      <PanelHead
        title={heading}
        meta={
          <>
            {[`${shownStops} stop${shownStops === 1 ? "" : "s"}`, shownRoute.known ? fmtRoute(shownRoute, unit) : ""].filter(Boolean).join(" · ")}
            {suspect > 0 && (
              <>
                {" · "}
                <span className="text-gold-800 font-semibold">{pinsToCheck(suspect)}</span>
              </>
            )}
          </>
        }
      />
      <div ref={mapCard} className={cn("overflow-hidden scroll-mt-20", SOFT_CARD)}>
        <div className="relative h-[340px]">
          {/* Full screen has the one live map: this box waits underneath */}
          {full ? (
            <div className="w-full h-full bg-well" />
          ) : (
            <>
              {map}
              {locateBtn}
              <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-2">
                {showAll}
                <IconButton ref={expand} icon="expand" label="Open the map full screen" className="w-12 h-12 bg-card/95 shadow-md" iconClassName="w-[18px] h-[18px]" onClick={() => setFull(true)} />
              </div>
            </>
          )}
        </div>
        {!full && card && <div ref={cardBox} className="border-t border-line p-2.5 scroll-mb-24">{stopCard(false)}</div>}
        {!full && whereRow}
        {seen && (focus === null || focus === today) && <p className="px-3.5 py-2.5 border-t border-line t-label text-ink">{seen.line}</p>}
        <div className="border-t border-line">{chips}</div>
        {dayRow}
        {focus !== null && fits[focus - 1] && (
          <div className="px-3 pb-3">
            <DayFitBanner fit={fits[focus - 1]!} onOpen={() => setFitDay(focus)} />
          </div>
        )}
        {!full && numbers(false)}
        {shownPhotos.length > 0 && (
          <button type="button" onClick={() => setCredits(true)} className="w-full min-h-11 px-3.5 border-t border-line flex items-center gap-2 text-left t-label text-muted hover:bg-well/50 transition">
            <Icon name="camera" className="w-4 h-4 shrink-0" strokeWidth={1.9} />
            <span className="flex-1 min-w-0 truncate">Place photos from Wikimedia Commons</span>
            <span className="font-semibold text-orbit-700 shrink-0">Credits</span>
          </button>
        )}
      </div>
      {meets.map((p) => (
        <MeetingPointCard key={p.id} point={p} onMap={() => lookAt([p.coords])} onEdit={canEdit ? () => setMeetEdit(p) : undefined} />
      ))}
      {canEdit && focus !== null && phase.phase !== "done" && (
        <Button variant="secondary" size="md" full icon="flag" className="min-h-12" onClick={() => setMeetEdit("new")}>
          {meets.length ? "Add another meeting point" : `Set a meeting point for Day ${focus}`}
        </Button>
      )}
      {today !== null && seesPositions(trip, user.id) && (
        <Button variant="secondary" size="md" full icon="users" className="min-h-12" onClick={() => setEveryone(true)}>
          Is everyone here?
        </Button>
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
      {credits && <PhotoCreditsSheet photos={shownPhotos} onClose={() => setCredits(false)} />}

      {full && (
        <FullScreen title={heading} action={showAll} onClose={() => setFull(false)} opener={() => expand.current} footer={nearId ? undefined : <>{whereRow}{numbers(true)}{chips}{dayRow}</>}>
          {map}
          {locateBtn}
          {stopCard(true)}
        </FullScreen>
      )}
      {/* After the full-screen map, and only once it is there: the sheet opens on top of it */}
      {nearId && (full || !nearPinned || isMinWidth(WIDE_MIN)) && <NearbySheet key={nearId} open stopId={nearId} onPlaces={setNearPlaces} onClose={() => setUI({ nearStop: null })} />}
      {fitDay !== null && <DayFitSheet key={fitDay} trip={trip} day={fitDay} en={en} onClose={() => setFitDay(null)} />}
      {trackDay !== null && <TrackSheet open day={trackDay} onClose={() => setTrackDay(null)} />}
      {movingStop && movingStop.coords && (
        <PinDrop
          title={stopPlace(movingStop, en)}
          start={movingStop.coords}
          near={null}
          tripId={trip.id}
          others={sortedDays[movingDay].stops.filter((s) => s.coords && s.id !== movingStop.id).map((s) => ({ name: shortPlace(stopPlace(s, en)), coords: s.coords! }))}
          onPick={(coords) => {
            setMoving(null);
            patchStop(trip, movingStop.id, { coords }).then(
              () => toast("Pin moved"),
              (err: Error) => toastError(`Couldn't move the pin: ${err.message}`),
            );
          }}
          onClose={() => setMoving(null)}
        />
      )}

      <div className={cn("grid grid-cols-4 py-2.5", SOFT_CARD)}>
        {stats.map((s, i) =>
          // The photo count opens the trip's Photos section, where photos live
          s.lbl === "photos" && photos.length > 0 ? (
            <button key={s.lbl} type="button" onClick={() => switchTab(trip.id, "photos")} aria-label={`${s.val} photos, open Photos`} className={cn("text-center min-h-11", i > 0 && "border-l border-line/70")}>
              <span className="block t-body font-bold tabular-nums text-orbit-700 dark:text-orbit-300">{s.val}</span>
              <span className="block t-caption text-muted">{s.lbl}</span>
            </button>
          ) : (
            <div key={s.lbl} className={cn("text-center", i > 0 && "border-l border-line/70")}>
              <p className="t-body font-bold tabular-nums text-ink">{s.val}</p>
              <p className="t-caption text-muted">{s.lbl}</p>
            </div>
          ),
        )}
      </div>

      {roadsBusy && (
        <p className="t-label text-muted text-center -mt-1.5 flex items-center justify-center gap-1.5">
          <Icon name="car" className="w-4 h-4" strokeWidth={1.9} />
          Getting road routes…
        </p>
      )}

      {journey && (
        <button type="button" onClick={() => setPicture(true)} className={cn("w-full min-h-16 text-left px-3.5 py-3 flex items-center gap-3 active:scale-[0.99] transition", SOFT_CARD)}>
          <span className="w-10 h-10 rounded-xl bg-orbit-50 dark:bg-surface text-orbit-700 dark:text-orbit-300 flex items-center justify-center shrink-0">
            <Icon name="map" className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block t-label font-semibold text-ink">Our journey, in one picture</span>
            <span className="block t-caption text-muted">The whole route on a map to share, without photos or names</span>
          </span>
          <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" />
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
        <button type="button" onClick={() => setVideo(true)} className={cn("w-full min-h-16 text-left px-3.5 py-3 flex items-center gap-3 active:scale-[0.99] transition", SOFT_CARD)}>
          <span className="w-10 h-10 rounded-xl bg-orbit-50 dark:bg-surface text-orbit-700 dark:text-orbit-300 flex items-center justify-center shrink-0">
            <Icon name="video" className="w-[18px] h-[18px]" strokeWidth={1.9} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block t-label font-semibold text-ink">Make a trip video</span>
            <span className="block t-caption text-muted">Your route, the drive and photos at each stop, for WhatsApp Status and Reels</span>
          </span>
          <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" />
        </button>
      )}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}

      <div className="space-y-2">
        <PanelHead title="Day by day" />
        {sortedDays.map((d, i) => {
          const n = i + 1;
          const r = dayTotals(d);
          const bits = [r.known ? fmtRoute(r, unit) : `${d.stops.length} stop${d.stops.length === 1 ? "" : "s"}`, d.stay ? dayStay(d, en) : ""].filter(Boolean).join(" · ");
          return (
            <div key={n} className={cn("flex items-stretch transition", SOFT_CARD, focus === n && "ring-2 ring-orbit-500")}>
              <button type="button" onClick={() => focusDay(n)} aria-label={`Show Day ${n} on the map`} className="flex-1 min-w-0 min-h-14 text-left pl-3.5 pr-2 py-2.5 flex items-center gap-3 rounded-l-card hover:bg-well/50 transition">
                <span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: dayColor(n) }} />
                <span className="min-w-0 flex-1">
                  <span className="block t-label font-semibold text-ink text-pretty [overflow-wrap:anywhere]">
                    Day {n}
                    {n === today ? " · Today" : ""}
                    <span className="font-medium text-muted"> · {dayTitle(d, en)}</span>
                  </span>
                  <span className="block t-caption text-muted">
                    {bits}
                    {r.suspect > 0 && <span className="font-semibold text-gold-800"> · {pinsToCheck(r.suspect)}</span>}
                  </span>
                  {fits[i] && <span className="block t-caption font-semibold text-danger">{fits[i]!.headline}</span>}
                </span>
              </button>
              <button
                type="button"
                onClick={() => toPlan(n)}
                aria-label={`Open Day ${n} in Days`}
                className="w-12 shrink-0 flex items-center justify-center text-muted hover:text-ink border-l border-line/70 rounded-r-card hover:bg-well/50 transition"
              >
                <Icon name="chevronRight" className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      <UnitChoice unit={unit} />
    </>
  );
}

/** Kilometres or miles, for this device: kept like the Light and Dark choice (lib/units.ts). */
function UnitChoice({ unit }: { unit: DistanceUnit }) {
  return (
    <div className={cn("px-3.5 py-2.5 flex items-center gap-3", SOFT_CARD)}>
      <p className="min-w-0 flex-1">
        <span className="block t-label font-semibold text-ink">Distances</span>
        <span className="block t-caption text-muted">On this device</span>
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

/** The card a tapped pin opens: which stop, when, and where to go from here. It sits over the bottom of the map. */
function StopCard({ over, name, when, from, mapsUrl, onPlan, onNear, onMove, onClose }: { over: boolean; name: string; when: string; from: string | null; mapsUrl: string; onPlan: () => void; onNear: () => void; onMove?: () => void; onClose: () => void }) {
  const titleId = useId();
  const btn = "flex-1 min-h-12 px-3 rounded-xl t-label font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap";
  return (
    <section aria-labelledby={titleId} className={cn("text-ink animate-fade-up [animation-duration:0.18s]", over ? "absolute inset-x-2.5 bottom-2.5 z-20 rounded-2xl bg-card border border-line shadow-lift p-3" : "px-1")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="t-body font-semibold text-ink text-pretty [overflow-wrap:anywhere] line-clamp-2">
            {name}
          </h3>
          <p className="t-caption text-muted">{when}</p>
          {from && <p className="t-caption text-muted">{from}</p>}
        </div>
        <IconButton icon="x" label="Close" tone="plain" className="w-12 h-12 -mt-2 -mr-2" onClick={onClose} />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className={cn(btn, "press bg-orbit-600 text-white")}>
          <Icon name="navigate" className="w-4 h-4" strokeWidth={2.4} />
          Google Maps
        </a>
        <button type="button" onClick={onPlan} className={cn(btn, "press bg-well text-ink")}>
          <Icon name="calendar" className="w-4 h-4" strokeWidth={2.2} />
          Show in plan
        </button>
        <button type="button" onClick={onNear} className={cn(btn, "press bg-well text-ink")}>
          <Icon name="search" className="w-4 h-4" strokeWidth={2.2} />
          Near this stop
        </button>
        {onMove && (
          <button type="button" onClick={onMove} className={cn(btn, "press bg-well text-ink")}>
            <Icon name="pin" className="w-4 h-4" strokeWidth={2.2} />
            Move pin
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * The map over the whole screen: a title bar with Close, the map filling the rest, the day chips at the bottom.
 * A dialog like the app's other full pages: the screen behind is inert, focus comes back to the button that
 * opened it, and Escape (Android Back) closes it.
 */
function FullScreen({ title, action, footer, onClose, opener: openerNow, children }: { title: string; action?: ReactNode; footer?: ReactNode; onClose: () => void; /** The button that opened it, as it is on the page after closing: the first one left the page while the map was full screen */ opener?: () => HTMLElement | null; children: ReactNode }) {
  useEscape(true, onClose);
  const titleId = useId();
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const first = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById(OVERLAY_ROOT_ID);
    const marked: Element[] = [];
    for (let el = root?.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.hasAttribute("inert")) continue;
      el.setAttribute("inert", "");
      marked.push(el);
    }
    head.current?.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => {
        const at = document.activeElement;
        // The button that opened it left the page with the small map, so by now `first` is the page itself
        const opener = first && first !== document.body && first.isConnected ? first : (openerNow?.() ?? null);
        if ((!at || at === document.body || !at.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <Overlay>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} data-whole-window className="absolute inset-0 bg-warmbg text-ink flex flex-col animate-fade-up [animation-duration:0.15s] motion-reduce:animate-none">
        <header className="shrink-0 flex items-center gap-2 px-2.5 pt-[max(0.5rem,calc(var(--safe-t)+0.25rem))] pb-2 border-b border-line">
          <IconButton icon="collapse" label="Close the full-screen map" className="w-12 h-12" iconClassName="w-[18px] h-[18px]" onClick={onClose} />
          <h2 ref={head} id={titleId} tabIndex={-1} className="flex-1 min-w-0 t-title font-bold text-ink truncate outline-none">
            {title}
          </h2>
          {action}
        </header>
        <div className="relative flex-1 min-h-0">{children}</div>
        {footer && <div className="shrink-0 bg-card border-t border-line pb-[var(--safe-b)]">{footer}</div>}
      </div>
    </Overlay>
  );
}
