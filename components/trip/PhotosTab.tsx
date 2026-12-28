"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { viewMorph } from "@/lib/router";
import { dayDate, fmtDateTime, fmtMonthDay, fmtTime, minutesOf, sortStops } from "@/lib/dates";
import { track } from "@/lib/analytics";
import { useBlobUrl, useOnline, usePendingUploads } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { shareFiles, type NamedBlob, saveFilesOneByOne } from "@/lib/native";
import { deletePhoto, dismissQueue, enqueueUploads, photoName, setQueuePaused, tagPhotos, toggleFavorite, useUploadQueue } from "@/lib/photos";
import { mayDeletePhoto } from "@/lib/whose";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import type { Member, Photo } from "@/lib/types";
import { useTripUI, type PhotoView } from "@/lib/ui-state";
import { Avatar } from "../ui/Avatar";
import { Icon, type IconName } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Overlay, Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PhotosArt } from "../ui/EmptyArt";
import { AddButton, EmptyCard, FilterPill, Segmented, TabBody, TripHeader, useOverlayStatusIcons, useStopIndex } from "./parts";
import { ReportSheet } from "../safety/ReportSheet";
import { useTripData } from "./TripContext";
import { AlbumStatus, albumLine, WaitingCard } from "./photos/AlbumStatus";
import { LikeBadge, PhotoMasonry, PhotoThumb, PlaceTiles, shortPlace, type PlaceTile } from "./photos/PlaceTiles";

// Other screens import the thumbnail from here
export { PhotoThumb };

const VIEWS: { key: PhotoView; label: string }[] = [
  { key: "day-stop", label: "By day" },
  { key: "liked", label: "Most liked" },
];

/** A like is shared with the group: the count shows on every photo and drives "Most liked" and the trip video. */
const likesOf = (p: Photo) => p.favBy?.length ?? 0;

const byCapture = (a: Photo, b: Photo) => (a.takenAt ?? a.uploadedAt) - (b.takenAt ?? b.uploadedAt);

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The copies of these photos that everyone browses, for sharing: small, and already on the phone.
 * A download takes the untouched originals instead, one at a time (see download()).
 */
async function blobsOf(photos: Photo[]): Promise<{ files: NamedBlob[] }> {
  const files: NamedBlob[] = [];
  for (const p of photos) {
    const blob = await repo().getBlob(p.blobKey);
    if (blob) files.push({ blob, name: photoName(p) });
  }
  return { files };
}

interface Group {
  key: string;
  title: string;
  items: Photo[];
  downloadName?: string;
}

/** A small round icon button for the title row; 40px to look at, 44px to tap. */
function RoundButton({ icon, label, onClick, pressed, dot }: { icon: IconName | ReactNode; label: string; onClick: () => void; pressed?: boolean; dot?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        "press relative w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors before:absolute before:-inset-0.5 before:content-['']",
        pressed ? "bg-hero dark:bg-orbit-600 text-white" : "bg-card text-ink shadow-xs border border-line",
      )}
    >
      {typeof icon === "string" ? <Icon name={icon as IconName} className="w-[18px] h-[18px]" strokeWidth={2.2} /> : icon}
      {dot && <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-gold-400 ring-2 ring-warmbg" aria-hidden />}
    </button>
  );
}

/** Two sliders: "sort and filter" */
function SlidersIcon() {
  return (
    <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

/** "Sort & filter" lines that are on, each with its own × to turn it off. */
function ActiveChip({ children, onClear, label }: { children: ReactNode; onClear: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={label}
      className="relative shrink-0 min-h-8 pl-3 pr-2 rounded-full bg-orbit-50 dark:bg-surface text-orbit-700 dark:text-ink t-caption font-semibold inline-flex items-center gap-1 before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
    >
      {children}
      <Icon name="x" className="w-3.5 h-3.5" strokeWidth={2.6} />
    </button>
  );
}

export function PhotosTab() {
  const { trip, user, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en] = usePlanEnglish(trip);
  const stops = useStopIndex();
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [tagging, setTagging] = useState<string[] | null>(null);
  const [lightbox, setLightbox] = useState<{ id: string; list: string[] } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The place tile that's picked lives in the trip's view state, so another screen can open Photos on one stop
  const place = ui.photoStop;
  const setPlace = (k: string | null) => setUI({ photoStop: k });
  const searchRef = useRef<HTMLInputElement>(null);

  const untagged = useMemo(() => photos.filter((p) => p.day === null).sort(byCapture), [photos]);

  /** The stop a photo is shown under: only when the stop is on the photo's own day */
  const stopOf = useMemo(
    () => (p: Photo) => {
      const at = p.stopId ? stops.get(p.stopId) : undefined;
      return at && at.day === p.day ? at.stop : undefined;
    },
    [stops],
  );
  const placeName = (p: Photo) => {
    const s = stopOf(p);
    return s ? stopPlace(s, en) : "";
  };

  const q = query.trim().toLowerCase();
  // Tagged photos after the sheet's filters and the search, before the place tiles
  const base = useMemo(() => {
    let list = photos.filter((p) => p.day !== null);
    if (ui.photoDay !== "all") list = list.filter((p) => p.day === ui.photoDay);
    if (ui.photoBy) list = list.filter((p) => p.uploaderMemberId === ui.photoBy);
    if (q) {
      list = list.filter((p) => {
        const s = stopOf(p);
        const up = trip.members.find((m) => m.id === p.uploaderMemberId)?.name ?? "";
        return [p.caption ?? "", s?.place ?? "", s?.placeEn ?? "", up, `day ${p.day}`].some((t) => t.toLowerCase().includes(q));
      });
    }
    return list.sort(byCapture);
  }, [photos, ui.photoDay, ui.photoBy, q, stopOf, trip.members]);

  const tiles: PlaceTile[] = useMemo(() => {
    const map = new Map<string, PlaceTile & { order: number }>();
    for (const p of base) {
      const s = stopOf(p);
      if (!s) continue;
      const t = map.get(s.id);
      if (t) t.count++;
      else map.set(s.id, { key: s.id, label: shortPlace(stopPlace(s, en)), count: 1, photo: p, order: p.day! * 10_000 + minutesOf(s.time) });
    }
    return [...map.values()].sort((a, b) => a.order - b.order);
  }, [base, stopOf, en]);
  const allStops = useMemo(() => new Set(photos.filter((p) => stopOf(p)).map((p) => p.stopId)).size, [photos, stopOf]);
  const pick = place && tiles.some((t) => t.key === place) ? place : null;

  const groups: Group[] = useMemo(() => {
    const list = pick ? base.filter((p) => p.stopId === pick && stopOf(p)) : base;
    if (ui.photoView === "liked") {
      const ranked = [...list].sort((a, b) => likesOf(b) - likesOf(a) || byCapture(a, b));
      return ranked.length ? [{ key: "liked", title: "Most liked first", items: ranked }] : [];
    }
    // One wall a day; the place tiles above pick a stop
    const map = new Map<number, Group>();
    for (const p of list) {
      const d = p.day!;
      if (!map.has(d)) map.set(d, { key: `day-${d}`, title: `Day ${d} · ${fmtMonthDay(dayDate(trip, d))}`, items: [], downloadName: `${trip.name}-Day-${d}`.replace(/[^\w-]+/g, "-") });
      map.get(d)!.items.push(p);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);
  }, [base, pick, ui.photoView, stopOf, trip]);

  const visibleIds = groups.flatMap((g) => g.items.map((p) => p.id));
  const shownCount = visibleIds.length;

  const lastTap = useRef<{ id: string; at: number; timer: ReturnType<typeof setTimeout> | null }>({ id: "", at: 0, timer: null });
  const [burst, setBurst] = useState<string | null>(null);

  /** One tap opens the photo; a quick second tap likes it instead, with a heart burst. */
  function tap(p: Photo, list: string[]) {
    if (selectMode) {
      setSelected((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]));
      return;
    }
    const t = lastTap.current;
    const now = Date.now();
    if (t.id === p.id && now - t.at < 320) {
      if (t.timer) clearTimeout(t.timer);
      lastTap.current = { id: "", at: 0, timer: null };
      if (!p.favBy?.includes(user.id)) void toggleFavorite(p, user.id);
      setBurst(p.id);
      setTimeout(() => setBurst((b) => (b === p.id ? null : b)), 750);
      return;
    }
    if (t.timer) clearTimeout(t.timer);
    lastTap.current = { id: p.id, at: now, timer: setTimeout(() => openViewer(p.id, list), 280) };
  }

  /** The tapped photo grows from its place in the wall into the viewer (lib/router viewMorph); a plain open where that can't run */
  function openViewer(id: string, list: string[]) {
    const t0 = performance.now();
    const ok = viewMorph({
      from: document.querySelector(`[data-photo-id="${id}"]`),
      name: "trip-viewer",
      update: () => flushSync(() => setLightbox({ id, list })),
      // The full photo if it loads quickly, else its placeholder
      to: () => document.querySelector(`[data-viewer-photo="${id}"] img`) ?? (performance.now() - t0 > 250 ? document.querySelector(`[data-viewer-photo="${id}"] > *`) : null),
      wait: 400,
    });
    if (!ok) setLightbox({ id, list });
  }
  /** Closing: the photo shrinks back into its tile when that tile is on screen */
  function closeViewer() {
    const id = lightbox?.id;
    const tile = id ? document.querySelector(`[data-photo-id="${id}"]`) : null;
    const r = tile?.getBoundingClientRect();
    const onScreen = !!r && r.bottom > 0 && r.top < window.innerHeight;
    const from = id ? (document.querySelector(`[data-viewer-photo="${id}"] img`) ?? document.querySelector(`[data-viewer-photo="${id}"] > *`)) : null;
    if (!onScreen || !viewMorph({ from, name: "trip-viewer", update: () => flushSync(() => setLightbox(null)), to: () => tile, wait: 0 })) setLightbox(null);
  }

  function endSelect() {
    setSelectMode(false);
    setSelected([]);
  }

  async function download(list: Photo[], name: string) {
    if (!list.length) return;
    toast(`Preparing ${plural(list.length, "photo")}…`);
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
    if (small && r !== "failed") toast(`${small === list.length && small === 1 ? "Its original hasn't" : `${plural(small, "original")} ${small === 1 ? "hasn't" : "haven't"}`} been uploaded yet, so you got a smaller copy`);
    else if (r === "downloaded") toast(list.length > 1 ? `Downloaded ${list.length} photos (.zip)` : "Photo downloaded");
    if (r === "failed") toastError("Couldn't save the photos");
  }

  async function share(list: Photo[]) {
    if (!list.length) return;
    const r = await shareFiles((await blobsOf(list)).files, `${trip.name} photos`);
    if (r === "failed") toastError("Couldn't share the photos");
    if (r === "downloaded") toast("Sharing isn't available here — downloaded instead");
  }

  function toggleSearch() {
    if (searchOpen) {
      setSearchOpen(false);
      setQuery("");
    } else {
      setSearchOpen(true);
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }

  const byMember = ui.photoBy ? trip.members.find((m) => m.id === ui.photoBy) : undefined;
  const filtered = ui.photoView === "liked" || ui.photoDay !== "all" || !!ui.photoBy;
  const countLine = q
    ? `${plural(shownCount, "match", "matches")} for “${query.trim()}”`
    : `${plural(photos.length, "photo")}${allStops ? ` from ${plural(allStops, "stop")}` : ""}`;

  const tileLabel = (p: Photo) => {
    const likes = likesOf(p);
    const where = placeName(p);
    return `${p.caption || (where ? `Photo at ${where}` : p.fileName)}${likes ? `, ${plural(likes, "like")}` : ""}${p.favBy?.includes(user.id) ? ", you liked it" : ""}`;
  };
  const tileOverlay = (p: Photo) => {
    const sel = selected.includes(p.id);
    return (
      <>
        {!selectMode && <LikeBadge count={likesOf(p)} mine={p.favBy?.includes(user.id)} className="absolute top-2 right-2" />}
        {burst === p.id && (
          <span className="absolute inset-0 flex items-center justify-center text-white animate-pop motion-reduce:animate-none pointer-events-none drop-shadow-lg">
            <Icon name="heart" className="w-12 h-12 fill-current" />
          </span>
        )}
        {selectMode && (
          <span className={cn("absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center shadow-sm", sel ? "bg-orbit-600 text-white" : "bg-black/25 border-2 border-white")}>
            {sel && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} />}
          </span>
        )}
      </>
    );
  };

  return (
    <>
      {/* In select mode the action bar sits over the bottom of the list: room for it too */}
      <TabBody bottom={selectMode ? "13rem" : "6rem"}>
        {/* An empty album has its own big "Add photos" button, so the header's is left off there */}
        <TripHeader title="Photos" action={photos.length > 0 ? <AddButton onClick={() => setUploadOpen(true)} label="Add photos" /> : undefined} />
        <div className="px-4 pt-2 space-y-4">
          {photos.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 pt-0.5">
                  <h2 className="t-headline text-ink">Trip photos</h2>
                  <p className="t-caption text-muted mt-0.5" aria-live="polite">
                    {countLine}
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <RoundButton icon="search" label={searchOpen ? "Close search" : "Search photos"} onClick={toggleSearch} pressed={searchOpen} />
                  <RoundButton icon={<SlidersIcon />} label="Sort and filter" onClick={() => setFiltersOpen(true)} dot={filtered} />
                  <RoundButton icon="check" label={selectMode ? "Stop selecting" : "Select photos"} onClick={() => (selectMode ? endSelect() : setSelectMode(true))} pressed={selectMode} />
                </div>
              </div>

              {searchOpen && (
                <div className="relative animate-fade-up motion-reduce:animate-none">
                  <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-placeholder" />
                  <input
                    ref={searchRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && toggleSearch()}
                    placeholder="Search places, captions, people"
                    aria-label="Search photos"
                    className="w-full h-11 pl-10 pr-16 rounded-full bg-card border border-line text-base text-ink placeholder:text-placeholder outline-none focus:border-orbit-500 [&::-webkit-search-cancel-button]:hidden"
                  />
                  {query && (
                    <button type="button" onClick={() => setQuery("")} className="absolute right-1 top-1/2 -translate-y-1/2 min-h-11 px-3 t-caption font-semibold text-muted">
                      Clear
                    </button>
                  )}
                </div>
              )}

              {filtered && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {ui.photoView === "liked" && (
                    <ActiveChip onClear={() => setUI({ photoView: "day-stop" })} label="Most liked first. Sort by day instead">
                      Most liked
                    </ActiveChip>
                  )}
                  {ui.photoDay !== "all" && (
                    <ActiveChip onClear={() => setUI({ photoDay: "all" })} label={`Day ${ui.photoDay} only. Show all days`}>
                      Day {ui.photoDay} · {fmtMonthDay(dayDate(trip, ui.photoDay))}
                    </ActiveChip>
                  )}
                  {ui.photoBy && (
                    <ActiveChip onClear={() => setUI({ photoBy: null })} label={`Only ${byMember?.name ?? "one person"}'s photos. Show everyone's`}>
                      {byMember?.userId === user.id ? "Yours" : `${byMember?.name.split(" ")[0] ?? "One person"}'s`}
                    </ActiveChip>
                  )}
                </div>
              )}

              {tiles.length > 0 && <PlaceTiles tiles={tiles} total={base.length + (q || ui.photoDay !== "all" || ui.photoBy ? 0 : untagged.length)} value={pick} onChange={setPlace} />}
            </div>
          )}

          {photos.length > 0 && <AlbumStatus />}
          <QueueBanner />
          <WaitingCard />
          <CloudNote />

          {untagged.length > 0 && !q && !pick && (
            <div className="rounded-2xl p-3 bg-card border border-line shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="t-label font-semibold text-ink flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-gold-400 shrink-0" aria-hidden />{plural(untagged.length, "photo")} need{untagged.length === 1 ? "s" : ""} a day</p>
                  <p className="t-caption text-muted">No date in the photo, or taken outside the trip dates.</p>
                </div>
                <button type="button" onClick={() => setTagging(untagged.map((p) => p.id))} className="press shrink-0 min-h-11 px-4 rounded-full bg-orbit-600 hover:bg-primary-hover text-white t-label font-semibold transition-colors">
                  {untagged.length > 1 ? `Tag all ${untagged.length}` : "Tag now"}
                </button>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {untagged.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => (selectMode ? tap(p, []) : setTagging([p.id]))}
                    aria-pressed={selectMode ? selected.includes(p.id) : undefined}
                    aria-label={`${p.caption || p.fileName}. Pick a day`}
                    className={cn("press relative shrink-0 w-12 h-12 rounded-xl overflow-hidden outline-2 outline-offset-2", selected.includes(p.id) ? "outline outline-orbit-600" : "outline-transparent")}
                  >
                    <PhotoThumb photo={p} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {photos.length === 0 ? (
            <div className="bg-card rounded-3xl border border-line shadow-xs px-5 pt-5 pb-6 text-center">
              <PhotosArt />
              <h2 className="mt-3.5 t-headline text-ink">Shared trip album</h2>
              <p className="t-body text-muted mt-1.5 mx-auto max-w-[290px]">Everyone&apos;s photos in one place. Orbit sorts them by day from the date in each photo, and the group&apos;s favourites rise to the top.</p>
              <button type="button" onClick={() => setUploadOpen(true)} className={buttonCls({ variant: "primary", size: "lg", className: "mt-5 px-6" })}>
                <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
                Add photos
              </button>
            </div>
          ) : groups.length === 0 ? (
            <EmptyCard
              title={q ? "No photos match" : "No photos here yet"}
              hint={q ? "Try a place name, a caption or someone's name." : ui.photoBy ? "Nothing from this person yet. Clear the filter to see everyone's photos." : "Clear a filter or tap Add photos."}
            />
          ) : (
            <div className="space-y-5">
              {groups.map((g) => (
                <section key={g.key} aria-label={g.title} className="space-y-2">
                  {(groups.length > 1 || ui.photoView === "day-stop") && (
                    <div className="flex items-center justify-between gap-2 pl-0.5">
                      <h3 className="min-w-0 t-label font-semibold text-ink truncate">
                        {g.title} <span className="font-medium text-muted">· {g.items.length}</span>
                      </h3>
                      {g.downloadName && (
                        <button
                          type="button"
                          onClick={() => download(g.items, g.downloadName!)}
                          aria-label={`Download ${g.title}, ${plural(g.items.length, "photo")}`}
                          title="Download"
                          className="shrink-0 w-11 h-11 -my-2.5 -mr-2 rounded-full text-muted hover:text-orbit-700 flex items-center justify-center transition-colors"
                        >
                          <Icon name="download" className="w-[18px] h-[18px]" />
                        </button>
                      )}
                    </div>
                  )}
                  <PhotoMasonry photos={g.items} onTap={(p) => tap(p, visibleIds)} label={tileLabel} overlay={tileOverlay} selected={(p) => (selectMode ? selected.includes(p.id) : undefined)} />
                </section>
              ))}
            </div>
          )}
        </div>
      </TabBody>

      {selectMode && (
        <div className="absolute bottom-[calc(4.75rem+var(--safe-b)+var(--share-bar,0rem))] inset-x-3 z-30 bg-hero text-white rounded-2xl px-3 py-2.5 shadow-2xl shadow-orbit-900/40 flex flex-wrap items-center justify-between gap-x-1.5 gap-y-2 animate-fade-up motion-reduce:animate-none">
          <span className="t-label font-semibold text-gold-400 pl-1 shrink-0">{selected.length} selected</span>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
            <button type="button" disabled={!selected.length} onClick={() => setTagging(selected)} className="min-h-11 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-45 t-label font-semibold transition">
              Tag
            </button>
            <button
              type="button"
              disabled={!selected.length}
              onClick={async () => {
                await download(photos.filter((p) => selected.includes(p.id)), `${trip.name}-photos`);
                endSelect();
              }}
              className="min-h-11 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-45 t-label font-semibold transition"
            >
              Download
            </button>
            <button
              type="button"
              disabled={!selected.length}
              onClick={async () => {
                await share(photos.filter((p) => selected.includes(p.id)));
                endSelect();
              }}
              className="min-h-11 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-45 t-label font-semibold transition"
            >
              Share
            </button>
            <button type="button" onClick={endSelect} className="min-h-11 px-3 rounded-full bg-gold-400 text-ongold t-label font-semibold transition">
              Cancel
            </button>
          </div>
        </div>
      )}

      {filtersOpen && <FilterSheet onClose={() => setFiltersOpen(false)} />}
      {uploadOpen && <UploadSheet onClose={() => setUploadOpen(false)} />}
      {tagging && (
        <TagSheet
          ids={tagging}
          onClose={() => setTagging(null)}
          onDone={() => {
            if (selectMode) endSelect();
          }}
        />
      )}
      {lightbox && (
        <Lightbox
          photoId={lightbox.id}
          list={lightbox.list}
          onNavigate={(id) => setLightbox({ ...lightbox, id })}
          onClose={closeViewer}
          onRetag={(id) => setTagging([id])}
          onShare={(p) => share([p])}
          onDownload={(p) => download([p], photoName(p))}
        />
      )}
    </>
  );
}

/** Sort and filter: by day or most liked, one day, and whose photos. */
function FilterSheet({ onClose }: { onClose: () => void }) {
  const { trip, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const dayPills: { val: number | "all"; label: string; day?: number; has?: boolean }[] = [
    { val: "all", label: "All days" },
    ...trip.days.map((_, i) => ({ val: i + 1, label: fmtMonthDay(dayDate(trip, i + 1)), day: i + 1, has: photos.some((p) => p.day === i + 1) })),
  ];
  return (
    <Sheet open onClose={onClose} title="Sort and filter">
      <div className="space-y-4 pb-1">
        <div className="space-y-2">
          <p className="t-label font-semibold text-muted">Order</p>
          <Segmented options={VIEWS} value={ui.photoView} onChange={(v) => setUI({ photoView: v })} />
        </div>
        <div className="space-y-2">
          <p className="t-label font-semibold text-muted">Day</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
            {dayPills.map((p) => (
              <FilterPill key={String(p.val)} active={ui.photoDay === p.val} onClick={() => setUI({ photoDay: p.val })}>
                <span>
                  {p.day && <span className="sr-only">Day {p.day}, </span>}
                  {p.label}
                </span>
                {p.has && (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-gold-400 shrink-0" aria-hidden />
                    <span className="sr-only">, has photos</span>
                  </>
                )}
              </FilterPill>
            ))}
          </div>
        </div>
        <Uploaders />
        <button type="button" onClick={onClose} className={buttonCls({ variant: "primary", size: "lg", full: true })}>
          Show photos
        </button>
      </div>
    </Sheet>
  );
}

/** Files that are saved here but haven't reached the group's phones yet. */
function CloudNote() {
  const pending = usePendingUploads();
  const online = useOnline();
  if (!pending.count) return null;
  const moving = pending.count - pending.held;
  if (!online || moving) return <p className="t-label text-muted px-1">{online ? `Sharing ${plural(moving, "file")} with the group…` : `${plural(pending.count, "file")} will reach the group when you're back online`}</p>;
  return (
    <div className="flex items-center justify-between gap-3 px-1">
      <p className="t-label text-muted">
        Everyone can see your photos. {plural(pending.held, "original")} will upload on Wi-Fi.
      </p>
      <button type="button" onClick={() => repo().sendHeld()} className="press shrink-0 min-h-11 px-4 rounded-full bg-card border border-line t-label font-semibold text-orbit-700">
        Send now
      </button>
    </div>
  );
}

function QueueBanner() {
  const { trip } = useTripData();
  const q = useUploadQueue();
  useEffect(() => {
    if (!q.finished) return;
    const s = q.finished;
    toast(
      s.added
        ? `Added ${plural(s.added, "photo")}${s.noRoom ? ` · ${s.noRoom} only on your phone` : ""}${s.untagged ? ` · ${s.untagged} need${s.untagged === 1 ? "s" : ""} tagging` : ""}`
        : `Couldn't read ${s.failed} file${s.failed === 1 ? "" : "s"} — try JPEG or PNG photos`,
    );
    const t = setTimeout(dismissQueue, 2500);
    return () => clearTimeout(t);
  }, [q.finished]);
  if (q.tripId !== trip.id || q.total === 0) return null;
  const pct = Math.max(6, Math.round((q.done / q.total) * 100));
  const done = !!q.finished;
  return (
    <div className={cn("rounded-2xl p-3 border space-y-2 animate-fade-up", done ? "bg-success-tint border-success-line" : "bg-orbit-50 border-orbit-200")}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={cn("t-label truncate", done ? "text-ink" : "text-ink")}>
            {done ? `Done · ${q.done - q.failed} of ${q.total} added` : q.paused ? `Paused (${q.done} of ${q.total})` : `Adding ${Math.min(q.done + 1, q.total)} of ${q.total}`}
          </p>
          <p className={cn("t-label truncate", done ? "text-success" : "text-orbit-700")}>
            {done ? "Sorted into days and stops" : "Sorting into days and stops…"}
          </p>
        </div>
        {!done && (
          <button type="button" onClick={() => setQueuePaused(!q.paused)} className="shrink-0 px-2.5 py-1 rounded-xl bg-card border border-orbit-200 text-orbit-700 t-label shadow-xs transition">
            {q.paused ? "Resume" : "Pause"}
          </button>
        )}
      </div>
      <div className={cn("w-full h-1.5 rounded-full overflow-hidden", done ? "bg-success-line/70" : "bg-orbit-200/70")}>
        <div className={cn("h-full rounded-full transition-all duration-300", done ? "bg-success" : "bg-orbit-600")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function UploadSheet({ onClose }: { onClose: () => void }) {
  const { trip, me, photos } = useTripData();

  function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    enqueueUploads(trip, me, files);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Add trip photos</span>
          <span className="block t-label font-semibold text-muted">Sorted into days and stops by when and where each was taken</span>
        </span>
      }
    >
      <p className="t-label font-semibold text-ink">{albumLine(trip, photos.length)}</p>
      <div className="space-y-2">
        <label className={buttonCls({ variant: "primary", size: "lg", full: true })}>
          <input type="file" accept="image/*" multiple className="sr-only" onChange={onFiles} />
          <Icon name="image" className="w-[18px] h-[18px]" />
          Choose from your gallery
        </label>
      </div>
      <p className="t-label text-muted">Everyone on the trip sees these photos, in original quality (up to 15 MB each). A quick copy goes first so the group sees them right away; originals follow on Wi-Fi.</p>
    </Sheet>
  );
}

function TagSheet({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const { trip, photos } = useTripData();
  const single = ids.length === 1 ? photos.find((p) => p.id === ids[0]) : undefined;
  const uploader = single ? trip.members.find((m) => m.id === single.uploaderMemberId) : undefined;

  async function assign(day: number | null, stopId: string | null, label: string) {
    await tagPhotos(trip.id, ids, day, stopId);
    toast(ids.length > 1 ? `Tagged ${ids.length} photos to ${label}` : `Moved to ${label}`);
    onDone();
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">{ids.length > 1 ? `Tag ${ids.length} photos together` : "Assign a day & stop"}</span>
          <span className="block t-label font-semibold text-muted">Tap a stop to sort {ids.length > 1 ? "them" : "it"} immediately</span>
        </span>
      }
    >
      {single && (
        <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-well border border-line">
          <span className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
            <PhotoThumb photo={single} />
          </span>
          <div className="min-w-0">
            <p className="t-label font-semibold text-ink truncate">{single.caption || single.fileName}</p>
            <p className="t-label font-semibold text-gold-800">
              {uploader?.name ?? "Former member"} · {single.takenAt ? fmtDateTime(single.takenAt) : "No date in photo"}
            </p>
          </div>
        </div>
      )}
      <div className="space-y-3 max-h-[50vh] overflow-y-auto no-scrollbar">
        {trip.days.map((d, i) => {
          const n = i + 1;
          return (
            <div key={n} className="space-y-1.5">
              <p className="t-label font-semibold text-muted">
                Day {n} · {fmtMonthDay(dayDate(trip, n))}
              </p>
              {sortStops(d.stops).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => assign(n, s.id, `Day ${n} · ${s.place}`)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-well hover:bg-orbit-50 border border-line hover:border-orbit-400 text-left flex items-center justify-between gap-2 transition"
                >
                  <span className="t-label font-semibold text-ink truncate">
                    {s.place} <span className="font-semibold text-muted">· {fmtTime(s.time)}</span>
                  </span>
                  <span className="t-label font-semibold text-orbit-600 shrink-0 inline-flex items-center gap-0.5">
                    Assign
                    <Icon name="chevronRight" className="w-3.5 h-3.5" />
                  </span>
                </button>
              ))}
              <button type="button" onClick={() => assign(n, null, `Day ${n}`)} className="w-full px-3.5 py-2 rounded-xl border border-dashed border-line text-left t-label font-semibold text-muted hover:border-orbit-400 hover:text-orbit-600">
                Day {n} — no specific stop
              </button>
            </div>
          );
        })}
      </div>
      {single?.day !== null && single && (
        <button type="button" onClick={() => assign(null, null, "Needs tagging")} className="w-full py-2 t-label font-semibold text-muted">
          Move back to Needs tagging
        </button>
      )}
    </Sheet>
  );
}

function Lightbox({
  photoId,
  list,
  onNavigate,
  onClose,
  onRetag,
  onShare,
  onDownload,
}: {
  photoId: string;
  list: string[];
  onNavigate: (id: string) => void;
  onClose: () => void;
  onRetag: (id: string) => void;
  onShare: (p: Photo) => void;
  onDownload: (p: Photo) => void;
}) {
  const { trip, photos, user } = useTripData();
  const stops = useStopIndex();
  const photo = photos.find((p) => p.id === photoId);
  const full = useBlobUrl(photo?.blobKey);
  const thumb = useBlobUrl(photo?.thumbKey);
  const [editCaption, setEditCaption] = useState(false);
  const [caption, setCaption] = useState("");
  const [reporting, setReporting] = useState(false);
  useOverlayStatusIcons("light");
  const idx = list.indexOf(photoId);
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editCaption || reporting) return; // the open sheet handles Escape / back itself
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && prev) onNavigate(prev);
      if (e.key === "ArrowRight" && next) onNavigate(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, onNavigate, onClose, editCaption, reporting]);

  useEffect(() => {
    if (!photo) onClose();
  }, [photo, onClose]);
  if (!photo) return null;

  const uploader = trip.members.find((m) => m.id === photo.uploaderMemberId);
  const at = photo.stopId ? stops.get(photo.stopId) : undefined;
  const pill = photo.day ? `Day ${photo.day} · ${at && at.day === photo.day ? shortPlace(at.stop.place) : trip.days[photo.day - 1]?.title ?? ""}` : "Needs tagging";
  const fav = !!photo.favBy?.includes(user.id);
  const src = full ?? thumb;

  async function saveCaption() {
    setEditCaption(false);
    if (!photo) return;
    await repo().update(trip.id, "photos", photo.id, { caption: caption.trim().slice(0, 80) });
  }

  async function remove() {
    if (!photo || !mayDeletePhoto(trip, user.id, photo)) return;
    const target = next ?? prev;
    const undo = await deletePhoto(photo);
    toast("Photo deleted", { label: "Undo", run: () => void undo() });
    if (target) onNavigate(target);
    else onClose();
  }

  return (
    <Overlay>
      <div role="dialog" aria-modal="true" aria-label={photo.caption || "Photo"} className="absolute inset-0 bg-obsidian flex flex-col px-4 pt-[calc(var(--safe-t)+0.75rem)] pb-[calc(var(--safe-b)+1rem)] text-white animate-fade-up motion-reduce:animate-none [animation-duration:0.15s]">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={onClose} aria-label="Close" className="press w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0">
            <Icon name="x" className="w-5 h-5" />
          </button>
          <span className="min-w-0 px-3 py-1.5 rounded-2xl bg-white/10 text-white/90 t-caption font-semibold text-center text-balance">{pill}</span>
          {/* Only the person who added it, or whoever runs the trip (lib/whose.ts) */}
          {mayDeletePhoto(trip, user.id, photo) ? (
            <button type="button" onClick={remove} aria-label="Delete photo" className="press w-11 h-11 rounded-full bg-white/10 hover:bg-danger-solid flex items-center justify-center transition-colors shrink-0">
              <Icon name="trash" className="w-[18px] h-[18px]" />
            </button>
          ) : (
            <span className="w-11 shrink-0" aria-hidden />
          )}
        </div>

        <div className="relative flex-1 min-h-0 flex items-center justify-center my-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div data-viewer-photo={photo.id} className="contents">
            {src ? <img src={src} alt={photo.caption || photo.fileName} className="max-h-full max-w-full rounded-2xl object-contain" /> : <div className="w-64 h-64 rounded-2xl bg-white/10 animate-pulse motion-reduce:animate-none" />}
          </div>
          {prev && (
            <button type="button" onClick={() => onNavigate(prev)} aria-label="Previous photo" className="absolute -left-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/35 backdrop-blur-sm hover:bg-black/55 flex items-center justify-center">
              <Icon name="chevronLeft" />
            </button>
          )}
          {next && (
            <button type="button" onClick={() => onNavigate(next)} aria-label="Next photo" className="absolute -right-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/35 backdrop-blur-sm hover:bg-black/55 flex items-center justify-center">
              <Icon name="chevronRight" />
            </button>
          )}
        </div>

        <div className="space-y-4">
          <div className="px-1">
            {editCaption ? (
              <input
                autoFocus
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                onBlur={saveCaption}
                onKeyDown={(e) => e.key === "Enter" && saveCaption()}
                maxLength={80}
                placeholder="Add a caption"
                aria-label="Caption"
                className="w-full px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-base font-semibold text-white placeholder:text-white/50"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCaption(photo.caption ?? "");
                  setEditCaption(true);
                }}
                className="min-h-9 text-left t-title text-white flex items-center gap-1.5"
              >
                {photo.caption || <span className="text-white/60">Add a caption</span>}
                <Icon name="pencil" className="w-3.5 h-3.5 text-white/45" />
              </button>
            )}
            <p className="t-caption text-white/65">
              {uploader?.name ?? "Former member"} · {photo.takenAt ? fmtDateTime(photo.takenAt) : "No date in photo"}
              {likesOf(photo) > 0 && <> · {likedLine(photo, trip.members, user.id)}</>}
            </p>
            <p className="t-caption text-success-bright mt-0.5">
              {photo.originalKey || !photo.compressed ? `Download for the original, ${formatBytes(photo.originalBytes)}` : photo.originalTooBig ? "The original was over 15 MB, so a smaller copy is shared" : `Shared as a smaller copy, ${formatBytes(photo.storedBytes)}`}
            </p>
            {uploader?.userId !== user.id && (
              <button type="button" onClick={() => setReporting(true)} className="min-h-9 t-caption font-semibold text-white/65 underline underline-offset-2 inline-flex items-center gap-1.5">
                <Icon name="flag" className="w-3.5 h-3.5" />
                Report this photo
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-2">
            <ViewerAction icon="heart" label={likesOf(photo) ? String(likesOf(photo)) : "Like"} ariaLabel={`${fav ? "Unlike" : "Like"}${likesOf(photo) ? `, ${plural(likesOf(photo), "like")}` : ""}`} pressed={fav} onClick={() => void toggleFavorite(photo, user.id)} filled={fav} />
            <ViewerAction icon="tag" label="Re-tag" onClick={() => onRetag(photo.id)} />
            <ViewerAction icon="download" label="Download" onClick={() => onDownload(photo)} />
            <ViewerAction icon="share" label="Share" onClick={() => onShare(photo)} primary />
          </div>
        </div>
      </div>
      {reporting && (
        <ReportSheet
          target={{ kind: "photo", tripId: trip.id, targetId: photo.id, targetUserId: uploader?.userId ?? null, targetName: uploader?.name, summary: photo.caption || photo.fileName, title: "Report this photo" }}
          onClose={() => setReporting(false)}
          onSent={onClose}
        />
      )}
    </Overlay>
  );
}

/** One of the viewer's four actions: a round button with its name under it. */
function ViewerAction({ icon, label, ariaLabel, onClick, pressed, filled, primary }: { icon: IconName; label: string; ariaLabel?: string; onClick: () => void; pressed?: boolean; filled?: boolean; primary?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed} aria-label={ariaLabel} className="press min-h-11 flex flex-col items-center gap-1.5">
      <span className={cn("w-12 h-12 rounded-full flex items-center justify-center transition-colors", primary ? "bg-gold-400 text-ongold" : filled ? "bg-white/15 text-danger-bright" : "bg-white/10 hover:bg-white/20")}>
        <Icon name={icon} className={cn("w-5 h-5", filled && "fill-current")} />
      </span>
      <span className="t-caption font-semibold text-white/85">{label}</span>
    </button>
  );
}

/** "Liked by Asha, Rahul and 2 others" */
function likedLine(photo: Photo, members: Member[], userId: string): string {
  const names = (photo.favBy ?? []).map((u) => (u === userId ? "you" : members.find((m) => m.userId === u)?.name.split(" ")[0] ?? "a former member"));
  if (names.length <= 2) return `Liked by ${names.join(" and ")}`;
  return `Liked by ${names.slice(0, 2).join(", ")} and ${names.length - 2} other${names.length - 2 === 1 ? "" : "s"}`;
}

/** Filter by who added the photos: Everyone, then each person who has added any. */
function Uploaders() {
  const { trip, me, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const tagged = photos.filter((p) => p.day !== null);
  const people = trip.members.filter((m) => tagged.some((p) => p.uploaderMemberId === m.id));
  if (people.length < 2) return null;
  // Whose photos: one compact row of chips, each with a face and a count
  const chip = (key: string | null, label: string, count: number, face: ReactNode) => {
    const on = (ui.photoBy ?? null) === key;
    return (
      <button
        key={key ?? "all"}
        type="button"
        onClick={() => setUI({ photoBy: key })}
        aria-pressed={on}
        className={cn("shrink-0 min-h-10 pl-1 pr-3 rounded-full border inline-flex items-center gap-1.5 t-label transition", on ? "bg-orbit-600 border-orbit-600 text-white" : "bg-card border-line text-ink")}
      >
        {face}
        <span className="font-semibold max-w-24 truncate">{label}</span>
        <span className={cn("t-label font-semibold", on ? "text-white/75" : "text-muted")}>{count}</span>
      </button>
    );
  };
  return (
    <div className="space-y-2">
    <p className="t-label font-semibold text-muted">Whose photos</p>
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Whose photos">
      {chip(
        null,
        "Everyone",
        tagged.length,
        <span className="w-8 h-8 rounded-full bg-orbit-50 text-orbit-700 flex items-center justify-center">
          <Icon name="users" className="w-4 h-4" />
        </span>,
      )}
      {people.map((m) => chip(m.id, m.id === me.id ? "You" : m.name.split(" ")[0], tagged.filter((p) => p.uploaderMemberId === m.id).length, <Avatar member={m} className="w-8 h-8 t-label" />))}
    </div>
    </div>
  );
}
