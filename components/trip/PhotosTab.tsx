"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { albumDays, albumFrom, clock, photoSays, soFar, type PhotoTurn } from "@/lib/album";
import { dateStyle, dayDate, fmtMonthDay, fmtTime, fmtWeekdayMonthDay, hasDates, minutesOf, tripPhase } from "@/lib/dates";
import { dateOf } from "@/lib/planWords";
import { useBlobUrl, useNow } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { greetName } from "@/lib/names";
import { rowsIn } from "@/lib/moreRows";
import { freeData } from "@/lib/net";
import { clockTime, placedAt, takenWall, turnOf } from "@/lib/photoDay";
import { photoName, toggleFavorite } from "@/lib/photos";
import { photoMatches } from "@/lib/photoSearch";
import { dayTitle, stopPlace, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import { viewMorph } from "@/lib/router";
import type { Photo } from "@/lib/types";
import { savedScroll, useTripUI } from "@/lib/ui-state";
import { zonesReady } from "@/lib/tripClock";
import { buildStory, videoDays } from "@/lib/video/story";
import { mayDeletePhoto } from "@/lib/whose";
import { PaperButton, Ticket } from "../paper";
import { confirmAction } from "../ui/Confirm";
import { Icon, type IconName } from "../ui/Icon";
import { Overlay, useEscape } from "../ui/Sheet";
import { toastError } from "../ui/Toast";
import { reducedMotion } from "../ui/motion";
import { useKeepPlace } from "../ui/useKeepPlace";
import { Face, InfoRow } from "./info/rows";
import { AddButton, TabBody, TripHeader, useStopIndex } from "./parts";
import { AlbumStatus, albumUrgent, CloudNote, LostCard, many, NeedsDay, QueueCard, SignalNote, WaitingCard } from "./photos/AlbumStatus";
import { AddPhotosSheet, FindSheet, MoveSheet } from "./photos/PhotoSheets";
import type { PlaceTile } from "./photos/PlaceTiles";
import { DayHead, GhostPrints, PhotoGrid, printOrder, PrintPage, type PrintLook } from "./photos/Prints";
import { removePhotos, savePhotos, sharePhotos } from "./photos/takeOut";
import { Viewer } from "./photos/Viewer";
import { onTheWay, photoPlace, shortPlace } from "./placeName";
import { useTripData } from "./TripContext";
import { useMore } from "./useMore";
import { VideoSheet } from "./VideoSheet";
import "./photos/photos.css";

/** Album: prints by day. All: every photo in small squares, with search and filters. Loved: the group's favourites. */
type AlbumView = "album" | "all" | "loved";
const VIEWS: { key: AlbumView; label: string }[] = [
  { key: "album", label: "Album" },
  { key: "all", label: "All" },
  { key: "loved", label: "Loved" },
];

/** How many photos are drawn to begin with, and added at a time; and the least height one takes, in px (three across on a narrow phone) */
const PHOTOS = 24;
const PHOTO_PX = 35;

/** The view each trip was left on, while the app is open */
const left = new Map<string, AlbumView>();
/** What a day or a stop picks out of All */
type Picked = { photoDay: number | "all"; photoStop: string | null };
const NOTHING: Picked = { photoDay: "all", photoStop: null };

/** A love is shared with the group: the count shows on every photo and decides which go in the trip video. */
const lovesOf = (p: Photo) => p.favBy?.length ?? 0;

/** Two sliders: "find photos" */
function SlidersIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

/** The photo on the ticket: the one the group loves most, as the video begins with the best of each stop */
function Poster({ photo, onPlay }: { photo: Photo | undefined; onPlay: () => void }) {
  const url = useBlobUrl(photo?.thumbKey);
  return (
    <button type="button" onClick={onPlay} aria-label="Play the trip video" className="ph-poster">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" draggable={false} />}
      <i>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 4l14 8-14 8z" />
        </svg>
      </i>
    </button>
  );
}

export function PhotosTab() {
  const { trip, user, me, photos, photoCount } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en] = usePlanEnglish(trip);
  const stops = useStopIndex();
  const now = useNow(60_000);
  const [tab, setTab] = useState<AlbumView>(() => left.get(trip.id) ?? "album");
  // A day or a stop is picked out only in All. So whenever one is set, here or by a link on the plan ("Photos from
  // this day", "Photos here"), All is what shows, however the tab was left; Album and Loved put it aside (show)
  const sent = ui.photoDay !== "all" || ui.photoStop !== null;
  if (sent && tab !== "all") setTab("all");
  const view = sent ? "all" : tab;
  const aside = useRef<Picked>(NOTHING);
  useEffect(() => void left.set(trip.id, view), [trip.id, view]);

  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [finding, setFinding] = useState(false);
  const [moving, setMoving] = useState<string[] | null>(null);
  const [open, setOpen] = useState<{ id: string; list: string[] } | null>(null);
  const [video, setVideo] = useState(false);
  const [query, setQuery] = useState("");
  const page = useRef<HTMLElement>(null);
  const tabs = useRef<HTMLDivElement>(null);

  /** The stop a photo is shown under: only when the stop is on the photo's own day */
  const stopOf = useCallback(
    (p: Photo) => {
      const at = p.stopId ? stops.get(p.stopId) : undefined;
      return at && at.day === p.day ? at.stop : undefined;
    },
    [stops],
  );
  const placeOf = useCallback(
    (p: Photo) => {
      const s = stopOf(p);
      // Nothing for a stop that is the way somewhere, or no place at all ("After breakfast"). The English name tells which
      if (!s || !photoPlace(s.placeEn || s.place)) return "";
      return photoPlace(stopPlace(s, en));
    },
    [stopOf, en],
  );

  // Where each photo stands, by the clock of the trip, once the table of time zones is in (useNow draws again then)
  const zoned = zonesReady();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const at = useMemo(() => new Map(photos.map((p) => [p.id, placedAt(p, trip)])), [photos, trip, zoned]);
  const when = useCallback((p: Photo) => at.get(p.id) ?? p.uploadedAt, [at]);
  const days = useMemo(() => albumDays(photos, when), [photos, when]);
  const undated = useMemo(() => photos.filter((p) => p.day === null).sort((a, b) => when(a) - when(b)), [photos, when]);
  const loved = useMemo(() => photos.filter(lovesOf).sort((a, b) => lovesOf(b) - lovesOf(a) || when(a) - when(b)), [photos, when]);

  // ---------- All: whose photos, a day, a stop, words
  const people = useMemo(() => trip.members.filter((m) => photos.some((p) => p.uploaderMemberId === m.id)), [trip.members, photos]);
  const byWho = ui.photoBy && people.some((m) => m.id === ui.photoBy) ? ui.photoBy : null;
  const q = query.trim();
  const found = useMemo(() => {
    let list = photos;
    if (ui.photoDay !== "all") list = list.filter((p) => p.day === ui.photoDay);
    if (byWho) list = list.filter((p) => p.uploaderMemberId === byWho);
    if (q)
      list = list.filter((p) => {
        const s = stopOf(p);
        const by = trip.members.find((m) => m.id === p.uploaderMemberId)?.name;
        return photoMatches(q, { day: p.day, texts: [p.caption, s?.place, s?.placeEn, by], mine: p.uploaderMemberId === me.id }, trip);
      });
    return list;
  }, [photos, ui.photoDay, byWho, q, stopOf, trip, me.id]);
  const tiles: PlaceTile[] = useMemo(() => {
    const map = new Map<string, PlaceTile & { order: number; day: number; time: string }>();
    for (const p of found) {
      const s = stopOf(p);
      if (!s) continue;
      const t = map.get(s.id);
      if (t) t.count++;
      else {
        const label = shortPlace(stopPlace(s, en));
        map.set(s.id, { key: s.id, label: onTheWay(s.placeEn || s.place) ? `To ${label}` : label, count: 1, photo: p, order: p.day! * 10_000 + minutesOf(s.time), day: p.day!, time: fmtTime(s.time) });
      }
    }
    const list = [...map.values()].sort((a, b) => a.order - b.order);
    // The same words on two tiles ("Lunch" every day): the day tells them apart, and the time when it is the same day
    return list.map((t) => {
      const like = list.filter((x) => x.label.toLowerCase() === t.label.toLowerCase());
      if (like.length < 2) return t;
      const sameDay = like.filter((x) => x.day === t.day).length > 1;
      return { ...t, when: `${fmtMonthDay(dayDate(trip, t.day))}${sameDay ? `, ${t.time}` : ""}` };
    });
  }, [found, stopOf, en, trip]);
  const place = tiles.find((t) => t.key === ui.photoStop) ?? null;
  const all = useMemo(() => {
    const list = place ? found.filter((p) => p.stopId === place.key && stopOf(p)) : [...found];
    const late = (a: Photo, b: Photo) => when(b) - when(a);
    return list.sort(ui.photoView === "liked" ? (a, b) => lovesOf(b) - lovesOf(a) || late(a, b) : late);
  }, [found, place, stopOf, ui.photoView, when]);
  const narrowed = ui.photoDay !== "all" || !!place || !!q || ui.photoView === "liked";

  // ---------- What each photo says
  /** The first photo at each stop of a day carries the stop's name, when nobody wrote anything on it */
  const placeNote = useMemo(() => {
    const note = new Map<string, string>();
    for (const d of days) {
      let last = "";
      for (const p of d.items) {
        const at = placeOf(p);
        if (at && at !== last && !p.caption) note.set(p.id, at);
        if (at) last = at;
      }
    }
    return note;
  }, [days, placeOf]);
  /** Its number in its day, in the order of the album's page, and its time: for a screen reader */
  const turns = useMemo(() => {
    const turn = new Map<string, PhotoTurn>();
    for (const d of days) {
      const byId = new Map(d.items.map((p) => [p.id, p]));
      printOrder(d.items).forEach((id, i) => {
        const wall = takenWall(byId.get(id)!, trip);
        turn.set(id, { n: i + 1, of: d.items.length, time: wall ? clockTime(wall) : undefined, day: view === "album" ? undefined : fmtMonthDay(dayDate(trip, d.day)) });
      });
    }
    // In All and Loved the ones that still need a day stand among the others
    undated.forEach((p, i) => turn.set(p.id, { ...turnOf(p, i, undated.length, trip), noDay: true }));
    return turn;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, undated, trip, view, zoned]);
  const [burst, setBurst] = useState<string | null>(null);
  const look = useCallback(
    (p: Photo): PrintLook => {
      const loves = lovesOf(p);
      return {
        label: `${photoSays(p, placeOf(p), trip.members, me.id, turns.get(p.id))}${loves ? `, ${many(loves, "person", "people")} loved it` : ""}`,
        caption: p.caption || placeNote.get(p.id) || "",
        loves,
        picked: picking ? picked.includes(p.id) : undefined,
        burst: burst === p.id,
      };
    },
    [trip.members, me.id, placeOf, placeNote, turns, picking, picked, burst],
  );

  // ---------- Opening one, and closing it again
  const order = useMemo(() => (view === "album" ? days.flatMap((d) => printOrder(d.items)) : (view === "loved" ? loved : all).map((p) => p.id)), [view, days, loved, all]);
  /** One that was just added and is to be seen: on the page however far down it is */
  const [seen, setSeen] = useState<string | null>(null);
  const { upTo, more } = useMore(order.length, PHOTOS, { scope: view, scrolled: savedScroll(trip.id, "photos"), row: PHOTO_PX, show: seen ? order.indexOf(seen) : -1 });
  const inDay = rowsIn(days.map((d) => d.items.length), upTo);
  /** The tapped photo grows from its print into the viewer (lib/router viewMorph); a plain open where that can't run */
  function openPhoto(id: string, list = order.includes(id) ? order : [id, ...order]) {
    const t0 = performance.now();
    const ok = viewMorph({
      from: document.querySelector(`[data-photo-id="${id}"]`),
      name: "trip-viewer",
      update: () => flushSync(() => setOpen({ id, list })),
      // The full photo if it loads quickly, else its place
      to: () => document.querySelector(`[data-viewer-photo="${id}"] img`) ?? (performance.now() - t0 > 250 ? document.querySelector(`[data-viewer-photo="${id}"] [data-zoom]`) : null),
      wait: 400,
    });
    if (!ok) setOpen({ id, list });
  }
  /** Closing: the photo shrinks back into its print when that is on screen */
  function closePhoto() {
    const id = open?.id;
    const tile = id ? document.querySelector(`[data-photo-id="${id}"]`) : null;
    const r = tile?.getBoundingClientRect();
    const onScreen = !!r && r.bottom > 0 && r.top < window.innerHeight;
    const from = id ? document.querySelector(`[data-viewer-photo="${id}"] [data-zoom]`) : null;
    if (!onScreen || !viewMorph({ from, name: "trip-viewer", update: () => flushSync(() => setOpen(null)), to: () => tile, wait: 0 })) setOpen(null);
  }

  const last = useRef<{ id: string; at: number; timer: ReturnType<typeof setTimeout> | null }>({ id: "", at: 0, timer: null });
  useEffect(() => () => void (last.current.timer && clearTimeout(last.current.timer)), []);
  /** One tap opens the photo; a quick second tap loves it instead, with a heart. While picking, a tap picks. */
  function tap(p: Photo) {
    if (picking) return setPicked((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]));
    const t = last.current;
    const at = Date.now();
    if (t.timer) clearTimeout(t.timer);
    if (t.id === p.id && at - t.at < 320) {
      last.current = { id: "", at: 0, timer: null };
      if (!p.favBy?.includes(user.id)) void toggleFavorite(p, user.id);
      setBurst(p.id);
      setTimeout(() => setBurst((b) => (b === p.id ? null : b)), 750);
      return;
    }
    last.current = { id: p.id, at, timer: setTimeout(() => openPhoto(p.id), 280) };
  }
  // The prints keep one tap function between draws, so 200 of them aren't drawn again for each change on the page
  const tapNow = useRef(tap);
  tapNow.current = tap;
  const onTap = useCallback((p: Photo) => tapNow.current(p), []);

  // ---------- Picking several
  function startPicking() {
    setPicking(true);
    setPicked([]);
  }
  function endPicking() {
    setPicking(false);
    setPicked([]);
  }
  const chosen = () => photos.filter((p) => picked.includes(p.id));
  // Only what is on the page: "All" in Loved took photos along that nobody could see there
  const askDay = useMemo(() => (view === "loved" || (view === "all" && narrowed) ? [] : view === "all" && byWho ? undated.filter((p) => p.uploaderMemberId === byWho) : undated), [view, narrowed, byWho, undated]);
  const pickable = useMemo(() => [...new Set([...order, ...askDay.map((p) => p.id)])], [order, askDay]);
  useEffect(() => {
    if (picking) setPicked((s) => (s.every((id) => pickable.includes(id)) ? s : s.filter((id) => pickable.includes(id))));
  }, [picking, pickable]);
  // Back, and Escape, leave select mode and nothing else (the bar is one of the app's overlays, see lib/router.ts)
  useEscape(picking, endPicking);
  // "Select photos" goes while picking, and the bar goes after it: a screen reader is put on the one that is there
  useKeepPlace(picking ? "picking" : "looking", () => document.getElementById(picking ? "ph-pickbar" : "ph-select"));
  const allPicked = pickable.length > 0 && pickable.every((id) => picked.includes(id));

  const save = (list: Photo[], name: string) => savePhotos(list, name, `${trip.name} photos`);
  const share = (list: Photo[]) => sharePhotos(list, `${trip.name} photos`);
  async function removePicked() {
    const list = chosen();
    const may = list.filter((p) => mayDeletePhoto(trip, user.id, p));
    const rest = list.length - may.length;
    if (!may.length) return toastError("Only the person who added a photo, or whoever runs the trip, can delete it");
    const message = `${rest ? `${rest === 1 ? "1 was" : `${rest} were`} added by someone else, and ${rest === 1 ? "stays" : "stay"}. ` : ""}${may.length === 1 ? "It goes" : "They go"} for everyone on the trip.`;
    if (!(await confirmAction({ title: `Delete ${many(may.length, "photo")}?`, message, confirmLabel: "Delete", danger: true }))) return;
    endPicking();
    await removePhotos(may);
  }
  const fileOf = (part: string) => `${trip.name}-${part}`.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, "-");

  // ---------- The ticket: the trip video
  const poster = loved[0] ?? days[0]?.items.at(-1) ?? photos[0];
  const film = useMemo(() => {
    const part = soFar(trip, now, photos);
    const of = part ?? trip;
    if (!videoDays(of, photos).length) return null;
    const story = buildStory(of, photos, { scope: "trip", photos: true, userId: user.id, plan: trip });
    const length = clock(story.duration);
    // The stops you will see: one without a place on the map isn't driven to
    const { stops, planned, days } = story.totals;
    const n = !stops ? many(days, "day") : stops < planned ? `${stops} of ${many(planned, "stop")}` : many(stops, "stop");
    return part ? `${n} so far, ${length}` : tripPhase(trip, now).phase === "done" ? `The whole trip, ${length}` : `${n}, ${length}`;
  }, [trip, photos, now, user.id]);

  // Photos added while this page is open drop onto it, one after another (a few, not a hundred)
  const opened = useRef(Date.now());
  const landed = useRef(new Map<string, number>());
  const land = useCallback((p: Photo) => {
    if (p.uploadedAt < opened.current) return undefined;
    const m = landed.current;
    if (!m.has(p.id) && m.size < 8) m.set(p.id, m.size);
    return m.get(p.id);
  }, []);

  function show(next: AlbumView) {
    if (next !== view) {
      if (view === "all") {
        aside.current = { photoDay: ui.photoDay, photoStop: ui.photoStop };
        setUI(NOTHING);
      } else if (next === "all") setUI(aside.current);
    }
    setTab(next);
    setSeen(null);
    // Far down one view, the next one starts at its own top, with the tabs just under the bar. Measured from the
    // ticket above them, as the tabs themselves move with the page while they stick.
    const main = page.current;
    const over = tabs.current?.previousElementSibling;
    const bar = main?.querySelector<HTMLElement>(".pp-bar");
    if (!main || !over || !bar) return;
    const top = main.scrollTop + over.getBoundingClientRect().bottom - main.getBoundingClientRect().top - bar.offsetHeight;
    if (main.scrollTop > top) main.scrollTop = top;
  }
  const have = useRef(photos);
  have.current = photos;
  /** To the photos just added: the last one's print, or the box of those that need a day. Called from a note at the bottom, which outlives the draw it was made in */
  function seeNew(ids: string[]) {
    show("album");
    const added = have.current.filter((p) => ids.includes(p.id));
    const print = added.filter((p) => p.day !== null).at(-1)?.id;
    setSeen(print ?? null);
    const at = print ? `[data-photo-id="${print}"]` : added.length ? "[data-needs-day]" : "[data-only-here]";
    requestAnimationFrame(() => document.querySelector(at)?.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" }));
  }

  const phase = tripPhase(trip, now);
  const sharp = repo().kind !== "firebase" || freeData();
  const locale = dateStyle().locale;
  const none = photos.length === 0;
  const urgent = albumUrgent(trip, photoCount);
  const says = (
    <div className="ph-says">
      <QueueCard onSee={seeNew} />
      <LostCard onAgain={() => setAdding(true)} />
      <WaitingCard />
      <CloudNote />
      <SignalNote />
      {(!none || trip.photosGone) && urgent && <AlbumStatus />}
      <NeedsDay photos={askDay} picked={picking ? (p) => picked.includes(p.id) : undefined} onTap={(p) => (picking ? tap(p) : openPhoto(p.id, askDay.map((x) => x.id)))} onAll={() => setMoving(askDay.map((p) => p.id))} />
    </div>
  );

  return (
    <>
      {/* While picking, the bar sits over the bottom of the list: room for it too */}
      <TabBody bodyRef={page} bottom={picking ? "14rem" : "6rem"}>
        <TripHeader
          title="in the album"
          pill={trip.name}
          heading={<span className="ph-count">{none ? "No photos yet" : many(photos.length, "photo")}</span>}
          sub={none ? undefined : albumFrom(photos, me.id, trip.members)}
          action={<AddButton onClick={() => setAdding(true)} label="Add photos" />}
        />
        {none ? (
          <Ticket
            label="The album"
            stub={
              <PaperButton tone="gold" icon="plus" onClick={() => setAdding(true)} className="ph-wide-btn">
                Add the first photos
              </PaperButton>
            }
            className="ph-ticket"
          >
            <div className="ph-ticket-t">
              <h2>One album for everyone</h2>
              <p className="pp-note">Anyone on the trip can add photos. Orbit sorts them by day.</p>
            </div>
          </Ticket>
        ) : (
          <Ticket
            label="Your trip video"
            stub={
              <div className="pp-acts">
                {film && (
                  <PaperButton tone="gold" onClick={() => setVideo(true)}>
                    Play video
                  </PaperButton>
                )}
                <PaperButton tone={film ? "line" : "gold"} icon="plus" onClick={() => setAdding(true)}>
                  Add photos
                </PaperButton>
              </div>
            }
            className="ph-ticket"
          >
            <Poster photo={poster} onPlay={() => setVideo(true)} />
            <div className="ph-ticket-t">
              <h2>Your trip video</h2>
              <p className="pp-note">{film ?? "It follows the stops on your plan. Add some first."}</p>
            </div>
          </Ticket>
        )}

        {none ? (
          <>
            {says}
            <GhostPrints />
          </>
        ) : (
          <>
            <div ref={tabs} className="ph-tabs">
              <div className="pp-tabs" role="group" aria-label="Photo view">
                {VIEWS.map((v) => (
                  <button key={v.key} type="button" aria-pressed={view === v.key} onClick={() => show(v.key)}>
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
            {says}

            {view === "album" &&
              days.map(({ day, items }, i) => {
                if (!inDay[i]) return null;
                const date = dayDate(trip, day);
                const title = dayTitle(trip.days[day - 1] ?? { title: "" }, en) || `Day ${day}`;
                return (
                  <section key={day} aria-label={`${fmtWeekdayMonthDay(date)}, ${title}`}>
                    <DayHead
                      weekday={hasDates(trip) ? date.toLocaleDateString(locale, { weekday: "short" }) : "Day"}
                      date={dateOf(date)}
                      title={title}
                      count={items.length}
                      side={
                        <button type="button" onClick={() => void save(items, fileOf(`Day-${day}`))} aria-label={`Save the ${many(items.length, "photo")} of this day`} title="Save this day's photos" className="ph-day-n">
                          {items.length}
                          <Icon name="download" className="w-[17px] h-[17px]" strokeWidth={1.9} />
                        </button>
                      }
                    />
                    <PrintPage photos={items} upTo={inDay[i]} look={look} onTap={onTap} sharp={sharp} land={land} />
                  </section>
                );
              })}

            {view === "all" && (
              <section aria-label="All photos">
                <div className="ph-who">
                  <div className="ph-who-list" role="group" aria-label="Whose photos">
                    <button type="button" aria-pressed={!byWho} onClick={() => setUI({ photoBy: null })}>
                      Everyone <small>{photos.length}</small>
                    </button>
                    {people.map((m) => (
                      <button key={m.id} type="button" aria-pressed={byWho === m.id} onClick={() => setUI({ photoBy: m.id })}>
                        <Face member={m} small />
                        {m.id === me.id ? "You" : greetName(m.name)} <small>{photos.filter((p) => p.uploaderMemberId === m.id).length}</small>
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={() => setFinding(true)} aria-label="Search and filter" title="Search and filter" className="ph-tool">
                    <SlidersIcon />
                    {narrowed && <span className="ph-tool-dot" aria-hidden />}
                  </button>
                  <button type="button" onClick={() => (picking ? endPicking() : startPicking())} aria-pressed={picking} aria-label="Select photos" title="Select photos" className="ph-tool">
                    <Icon name="check" className="w-5 h-5" strokeWidth={2} />
                  </button>
                </div>
                {narrowed && (
                  <div className="ph-on">
                    {q && <Chip onClear={() => setQuery("")}>{query.trim()}</Chip>}
                    {ui.photoDay !== "all" && <Chip onClear={() => setUI({ photoDay: "all" })}>{fmtWeekdayMonthDay(dayDate(trip, ui.photoDay))}</Chip>}
                    {place && <Chip onClear={() => setUI({ photoStop: null })}>{place.label}</Chip>}
                    {ui.photoView === "liked" && <Chip onClear={() => setUI({ photoView: "day-stop" })}>Most loved first</Chip>}
                    <span role="status">{many(all.length, "photo")}</span>
                  </div>
                )}
                {all.length ? (
                  <PhotoGrid photos={all.slice(0, upTo)} look={look} onTap={onTap} />
                ) : (
                  <p className="ph-none">
                    <b>No photos match</b>
                    {q ? "Try a place, a caption or someone's name." : "Take a filter off to see more."}
                  </p>
                )}
              </section>
            )}

            {view === "loved" && (
              <section aria-labelledby="ph-loved">
                <h2 id="ph-loved" className="ph-head">
                  The group&apos;s favourites
                </h2>
                {loved.length ? (
                  <PrintPage photos={loved} upTo={upTo} look={look} onTap={onTap} sharp={sharp} ranked className="ph-page-loved" />
                ) : (
                  <p className="ph-none">
                    <b>Nothing loved yet</b>
                    Tap a photo twice to love it. The ones the group loves most come together here.
                  </p>
                )}
              </section>
            )}

            {more}
            {!urgent && <AlbumStatus />}
            {!picking && (
              <div className="ph-tools pp-card">
                <InfoRow
                  icon="search"
                  title="Find a photo"
                  sub="By place, caption, person or day"
                  onClick={() => {
                    show("all");
                    setFinding(true);
                  }}
                />
                <InfoRow id="ph-select" icon="check" title="Select photos" sub="Move, save or share several" onClick={startPicking} />
                <InfoRow icon="download" title="Save all photos" sub={`${many(photos.length, "photo")}, ${formatBytes(photos.reduce((n, p) => n + (p.originalKey || !p.compressed ? p.originalBytes : p.storedBytes), 0))}`} onClick={() => void save(photos, fileOf("photos"))} />
              </div>
            )}
          </>
        )}
      </TabBody>

      {picking && (
        <Overlay>
          <div id="ph-pickbar" role="toolbar" aria-label="Selected photos" className="ph-pickbar animate-fade-up motion-reduce:animate-none" style={{ "--share-bar": document.querySelector("[data-share-dock]>*") ? "7.5rem" : "0rem" } as CSSProperties}>
            <div className="ph-pickbar-t">
              <b aria-live="polite">{picked.length ? `${picked.length} selected` : "Tap the photos you want"}</b>
              <button type="button" onClick={() => setPicked(allPicked ? [] : pickable)}>
                {allPicked ? "None" : "All"}
              </button>
              <button type="button" onClick={endPicking}>
                Cancel
              </button>
            </div>
            <div className="ph-pickbar-acts">
              {/* What was picked stays picked until all of it was saved or sent: a closed share menu loses nothing */}
              <PickAct icon="pin" disabled={!picked.length} onClick={() => setMoving(picked)}>
                Move
              </PickAct>
              <PickAct icon="download" disabled={!picked.length} onClick={() => void save(chosen(), fileOf("photos")).then((all) => all && endPicking())}>
                Save
              </PickAct>
              <PickAct icon="share" disabled={!picked.length} onClick={() => void share(chosen()).then((all) => all && endPicking())}>
                Share
              </PickAct>
              <PickAct icon="trash" disabled={!picked.length} onClick={() => void removePicked()}>
                Delete
              </PickAct>
            </div>
          </div>
        </Overlay>
      )}

      {finding && <FindSheet query={query} onQuery={setQuery} tiles={tiles} total={found.length} found={all.length} onClose={() => setFinding(false)} />}
      {adding && <AddPhotosSheet onAdded={() => show("album")} onClose={() => setAdding(false)} />}
      {video && <VideoSheet onClose={() => setVideo(false)} />}
      {open && <Viewer startId={open.id} list={open.list} onShow={(id) => setOpen((o) => (o && o.id !== id ? { ...o, id } : o))} onClose={closePhoto} placeOf={placeOf} onMove={(id) => setMoving([id])} onShare={(p) => void share([p])} onSave={(p) => void save([p], photoName(p))} />}
      {moving && (
        <MoveSheet
          ids={moving}
          onClose={() => setMoving(null)}
          onDone={() => {
            if (picking) endPicking();
          }}
        />
      )}
    </>
  );
}

/** One thing to do with the picked photos: its picture over its word, as under an open photo */
function PickAct({ icon, disabled, onClick, children }: { icon: IconName; disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}>
      <Icon name={icon} strokeWidth={1.9} />
      {children}
    </button>
  );
}

/** A filter that is on, with an × to take it off */
function Chip({ children, onClear }: { children: string; onClear: () => void }) {
  return (
    <button type="button" onClick={onClear} aria-label={`${children}. Take this filter off`} className="pp-quiet">
      <span>{children}</span>
      <Icon name="x" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
    </button>
  );
}
