"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { albumDays, albumFrom, clock, soFar, takenOr } from "@/lib/album";
import { track } from "@/lib/analytics";
import { dateStyle, dayDate, fmtWeekdayMonthDay, minutesOf, tripPhase } from "@/lib/dates";
import { useBlobUrl, useNow } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { greetName } from "@/lib/names";
import { saveFilesOneByOne, shareFiles, type NamedBlob } from "@/lib/native";
import { freeData } from "@/lib/net";
import { photoName, toggleFavorite } from "@/lib/photos";
import { dayTitle, stopPlace, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import { viewMorph } from "@/lib/router";
import type { Photo } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { buildStory, videoDays } from "@/lib/video/story";
import { PaperButton, Ticket, useTripPicture } from "../paper";
import { Icon } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { reducedMotion } from "../ui/motion";
import { Face, InfoRow } from "./info/rows";
import { AddButton, TabBody, TripHeader, useStopIndex } from "./parts";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { AlbumStatus, albumUrgent, CloudNote, many, NeedsDay, QueueCard, WaitingCard } from "./photos/AlbumStatus";
import { AddPhotosSheet, FindSheet, MoveSheet } from "./photos/PhotoSheets";
import { shortPlace, type PlaceTile } from "./photos/PlaceTiles";
import { DayHead, GhostPrints, PhotoGrid, printOrder, PrintPage, type PrintLook } from "./photos/Prints";
import { Viewer } from "./photos/Viewer";
import { useTripData } from "./TripContext";
import { VideoSheet } from "./VideoSheet";
import "./photos/photos.css";

/** Album: prints by day. All: every photo in small squares, with search and filters. Loved: the group's favourites. */
type AlbumView = "album" | "all" | "loved";
const VIEWS: { key: AlbumView; label: string }[] = [
  { key: "album", label: "Album" },
  { key: "all", label: "All" },
  { key: "loved", label: "Loved" },
];

/** The view each trip was left on, while the app is open */
const left = new Map<string, AlbumView>();
/** What a day or a stop picks out of All */
type Picked = { photoDay: number | "all"; photoStop: string | null };
const NOTHING: Picked = { photoDay: "all", photoStop: null };

/** A love is shared with the group: the count shows on every photo and decides which go in the trip video. */
const lovesOf = (p: Photo) => p.favBy?.length ?? 0;

/**
 * The copies of these photos that everyone browses, for sharing: small, and already on the phone.
 * A download takes the untouched originals instead, one at a time (see save()).
 */
async function blobsOf(photos: Photo[]): Promise<NamedBlob[]> {
  const files: NamedBlob[] = [];
  for (const p of photos) {
    const blob = await repo().getBlob(p.blobKey);
    if (blob) files.push({ blob, name: photoName(p) });
  }
  return files;
}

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
  const { trip, user, me, photos } = useTripData();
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
  const [credits, setCredits] = useState(false);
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
      return s ? shortPlace(stopPlace(s, en)) : "";
    },
    [stopOf, en],
  );

  const days = useMemo(() => albumDays(photos), [photos]);
  const undated = useMemo(() => photos.filter((p) => p.day === null).sort((a, b) => takenOr(a) - takenOr(b)), [photos]);
  const loved = useMemo(() => photos.filter(lovesOf).sort((a, b) => lovesOf(b) - lovesOf(a) || takenOr(a) - takenOr(b)), [photos]);

  // ---------- All: whose photos, a day, a stop, words
  const people = useMemo(() => trip.members.filter((m) => photos.some((p) => p.uploaderMemberId === m.id)), [trip.members, photos]);
  const byWho = ui.photoBy && people.some((m) => m.id === ui.photoBy) ? ui.photoBy : null;
  const q = query.trim().toLowerCase();
  const found = useMemo(() => {
    let list = photos;
    if (ui.photoDay !== "all") list = list.filter((p) => p.day === ui.photoDay);
    if (byWho) list = list.filter((p) => p.uploaderMemberId === byWho);
    if (q)
      list = list.filter((p) => {
        const s = stopOf(p);
        const by = trip.members.find((m) => m.id === p.uploaderMemberId)?.name ?? "";
        return [p.caption ?? "", s?.place ?? "", s?.placeEn ?? "", by, p.day ? `day ${p.day}` : ""].some((t) => t.toLowerCase().includes(q));
      });
    return list;
  }, [photos, ui.photoDay, byWho, q, stopOf, trip.members]);
  const tiles: PlaceTile[] = useMemo(() => {
    const map = new Map<string, PlaceTile & { order: number }>();
    for (const p of found) {
      const s = stopOf(p);
      if (!s) continue;
      const t = map.get(s.id);
      if (t) t.count++;
      else map.set(s.id, { key: s.id, label: shortPlace(stopPlace(s, en)), count: 1, photo: p, order: p.day! * 10_000 + minutesOf(s.time) });
    }
    return [...map.values()].sort((a, b) => a.order - b.order);
  }, [found, stopOf, en]);
  const place = tiles.find((t) => t.key === ui.photoStop) ?? null;
  const all = useMemo(() => {
    const list = place ? found.filter((p) => p.stopId === place.key && stopOf(p)) : [...found];
    const late = (a: Photo, b: Photo) => takenOr(b) - takenOr(a);
    return list.sort(ui.photoView === "liked" ? (a, b) => lovesOf(b) - lovesOf(a) || late(a, b) : late);
  }, [found, place, stopOf, ui.photoView]);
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
  const [burst, setBurst] = useState<string | null>(null);
  const look = useCallback(
    (p: Photo): PrintLook => {
      const loves = lovesOf(p);
      const at = stopOf(p);
      const by = trip.members.find((m) => m.id === p.uploaderMemberId);
      return {
        label: `${p.caption || (at ? `Photo at ${stopPlace(at, en)}` : "Photo")}, by ${p.uploaderMemberId === me.id ? "you" : by ? greetName(by.name) : "a former member"}${loves ? `, ${many(loves, "person", "people")} loved it` : ""}`,
        caption: p.caption || placeNote.get(p.id) || "",
        loves,
        picked: picking ? picked.includes(p.id) : undefined,
        burst: burst === p.id,
      };
    },
    [trip.members, me.id, stopOf, en, placeNote, picking, picked, burst],
  );

  // ---------- Opening one, and closing it again
  const order = useMemo(() => (view === "album" ? days.flatMap((d) => printOrder(d.items)) : (view === "loved" ? loved : all).map((p) => p.id)), [view, days, loved, all]);
  /** The tapped photo grows from its print into the viewer (lib/router viewMorph); a plain open where that can't run */
  function openPhoto(id: string) {
    const list = order.includes(id) ? order : [id, ...order];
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
  const pickable = useMemo(() => [...new Set([...order, ...(view === "all" && narrowed ? [] : undated.map((p) => p.id))])], [order, undated, view, narrowed]);
  const allPicked = pickable.length > 0 && pickable.every((id) => picked.includes(id));

  async function save(list: Photo[], name: string) {
    if (!list.length) return;
    toast(`Preparing ${many(list.length, "photo")}`);
    // One original at a time: loaded, written, let go. All of them at once ran a phone out of memory.
    let small = 0;
    let bytes = 0;
    const { result: r, saved } = await saveFilesOneByOne(
      list.map((p) => ({
        load: async () => {
          const full = p.originalKey ? await repo().getBlob(p.originalKey, { once: true }) : undefined;
          if (full) bytes += full.size;
          else if (p.originalKey) small++;
          const blob = full ?? (await repo().getBlob(p.blobKey));
          return blob ? { blob, name: photoName(p, !!full) } : undefined;
        },
      })),
      name,
      `${trip.name} photos`,
    );
    if (saved && r !== "failed") {
      void repo().countDownload(list[0].tripId, saved, bytes);
      track("photos_downloaded", { photos: saved, mb: Math.round(bytes / 1048576) });
    }
    if (small && r !== "failed") toast(`${small === list.length && small === 1 ? "Its original hasn't" : `${many(small, "original")} ${small === 1 ? "hasn't" : "haven't"}`} been uploaded yet, so you got a smaller copy`);
    else if (r === "downloaded") toast(list.length > 1 ? `Saved ${list.length} photos in one .zip file` : "Photo saved");
    if (r === "failed") toastError("Couldn't save the photos");
  }
  async function share(list: Photo[]) {
    if (!list.length) return;
    const r = await shareFiles(await blobsOf(list), `${trip.name} photos`);
    if (r === "failed") toastError("Couldn't share the photos");
    if (r === "downloaded") toast("This device can't share photos, so they were saved instead");
  }
  const fileOf = (part: string) => `${trip.name}-${part}`.replace(/[^\p{L}\p{N}_-]+/gu, "-");

  // ---------- The ticket: the trip video
  const poster = loved[0] ?? days[0]?.items.at(-1) ?? photos[0];
  const film = useMemo(() => {
    const part = soFar(trip, now);
    const of = part ?? trip;
    if (!videoDays(of).length) return null;
    const story = buildStory(of, photos, { scope: "trip", photos: true, userId: user.id });
    const length = clock(story.duration);
    const n = many(story.totals.stops, "stop");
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
  /** To the newest print. Called from a note at the bottom, which outlives the draw it was made in */
  function seeNew() {
    show("album");
    const id = have.current.filter((p) => p.day !== null).sort((a, b) => b.uploadedAt - a.uploadedAt)[0]?.id;
    requestAnimationFrame(() => document.querySelector(`[data-photo-id="${id}"]`)?.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" }));
  }

  // The picture at the top may be someone's photo from Wikipedia: its credit stands at the end of the page
  const phase = tripPhase(trip, now);
  const { credit } = useTripPicture(trip, phase.phase === "live" ? phase.day : undefined);
  const sharp = repo().kind !== "firebase" || freeData();
  const locale = dateStyle().locale;
  const none = photos.length === 0;
  const urgent = albumUrgent(trip, photos.length);
  const says = (
    <div className="ph-says">
      <QueueCard onSee={seeNew} />
      <WaitingCard />
      <CloudNote />
      {(!none || trip.photosGone) && urgent && <AlbumStatus />}
      {(view !== "loved" || none) && !(view === "all" && narrowed) && <NeedsDay photos={undated} picked={picking ? (p) => picked.includes(p.id) : undefined} onTap={(p) => (picking ? tap(p) : setMoving([p.id]))} onAll={() => setMoving(undated.map((p) => p.id))} />}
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
              days.map(({ day, items }) => {
                const date = dayDate(trip, day);
                const title = dayTitle(trip.days[day - 1] ?? { title: "" }, en) || `Day ${day}`;
                return (
                  <section key={day} aria-label={`${fmtWeekdayMonthDay(date)}, ${title}`}>
                    <DayHead
                      weekday={date.toLocaleDateString(locale, { weekday: "short" })}
                      date={date.getDate()}
                      title={title}
                      count={items.length}
                      side={
                        <button type="button" onClick={() => void save(items, fileOf(`Day-${day}`))} aria-label={`Save the ${many(items.length, "photo")} of this day`} title="Save this day's photos" className="ph-day-n">
                          {items.length}
                          <Icon name="download" className="w-[17px] h-[17px]" strokeWidth={1.9} />
                        </button>
                      }
                    />
                    <PrintPage photos={items} look={look} onTap={onTap} sharp={sharp} land={land} />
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
                  <PhotoGrid photos={all} look={look} onTap={onTap} />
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
                  <PrintPage photos={loved} look={look} onTap={onTap} sharp={sharp} ranked className="ph-page-loved" />
                ) : (
                  <p className="ph-none">
                    <b>Nothing loved yet</b>
                    Tap a photo twice to love it. The ones the group loves most come together here.
                  </p>
                )}
              </section>
            )}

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
                <InfoRow icon="check" title="Select photos" sub="Move, save or share several" onClick={startPicking} />
                <InfoRow icon="download" title="Save all photos" sub={`${many(photos.length, "photo")}, ${formatBytes(photos.reduce((n, p) => n + (p.originalKey || !p.compressed ? p.originalBytes : p.storedBytes), 0))}`} onClick={() => void save(photos, fileOf("photos"))} />
              </div>
            )}
          </>
        )}
        {credit && (
          <button type="button" onClick={() => setCredits(true)} className="ph-credit">
            Cover photo credit
          </button>
        )}
      </TabBody>

      {picking && (
        <div role="toolbar" aria-label="Selected photos" className="ph-pickbar animate-fade-up motion-reduce:animate-none">
          <div className="ph-pickbar-t">
            <b aria-live="polite">{picked.length ? `${picked.length} selected` : "Tap the photos you want"}</b>
            <button type="button" onClick={() => setPicked(allPicked ? [] : pickable)}>
              {allPicked ? "None" : "All"}
            </button>
            <button type="button" onClick={endPicking}>
              Cancel
            </button>
          </div>
          <div className="pp-acts">
            <PaperButton icon="pin" disabled={!picked.length} onClick={() => setMoving(picked)}>
              Move
            </PaperButton>
            <PaperButton
              icon="download"
              disabled={!picked.length}
              onClick={async () => {
                await save(chosen(), fileOf("photos"));
                endPicking();
              }}
            >
              Save
            </PaperButton>
            <PaperButton
              icon="share"
              disabled={!picked.length}
              onClick={async () => {
                await share(chosen());
                endPicking();
              }}
            >
              Share
            </PaperButton>
          </div>
        </div>
      )}

      {finding && <FindSheet query={query} onQuery={setQuery} tiles={tiles} total={found.length} found={all.length} onClose={() => setFinding(false)} />}
      {adding && <AddPhotosSheet onAdded={() => show("album")} onClose={() => setAdding(false)} />}
      {video && <VideoSheet onClose={() => setVideo(false)} />}
      {credits && credit && <PhotoCreditsSheet photos={[credit]} onClose={() => setCredits(false)} />}
      {open && <Viewer startId={open.id} list={open.list} onShow={(id) => setOpen((o) => (o && o.id !== id ? { ...o, id } : o))} onClose={closePhoto} onMove={(id) => setMoving([id])} onShare={(p) => void share([p])} onSave={(p) => void save([p], photoName(p))} />}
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

/** A filter that is on, with an × to take it off */
function Chip({ children, onClear }: { children: string; onClear: () => void }) {
  return (
    <button type="button" onClick={onClear} aria-label={`${children}. Take this filter off`} className="pp-quiet">
      <span>{children}</span>
      <Icon name="x" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
    </button>
  );
}
