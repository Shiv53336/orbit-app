"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { dayDate, fmtDateTime, fmtMonthDay, fmtTime, fmtWeekdayDay, minutesOf, sortStops } from "@/lib/dates";
import { useBlobUrl, useOnline, usePendingUploads } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { saveFiles, shareFiles, type NamedBlob } from "@/lib/native";
import { deletePhoto, dismissQueue, enqueueUploads, photoName, setQueuePaused, tagPhotos, toggleFavorite, useUploadQueue } from "@/lib/photos";
import { repo } from "@/lib/repo";
import { demoPhotoBatch } from "@/lib/seed";
import { getPrefs, setPrefs } from "@/lib/storage";
import type { Member, Photo } from "@/lib/types";
import { useTripUI, type PhotoView } from "@/lib/ui-state";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { Button, IconButton, buttonCls } from "../ui/Button";
import { SwitchRow } from "../ui/Toggle";
import { Overlay, Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PhotosArt } from "../ui/EmptyArt";
import { AddButton, EmptyCard, FilterPill, Segmented, TabBody, TripHeader, useStopIndex } from "./parts";
import { ReportSheet } from "../safety/ReportSheet";
import { useTripData } from "./TripContext";

// "Add 6 demo photos" is for local testing only: set NEXT_PUBLIC_DEMO_TOOLS=1 to show it.
const SHOW_DEMO_TOOLS = process.env.NEXT_PUBLIC_DEMO_TOOLS === "1";

const VIEWS: { key: PhotoView; label: string }[] = [
  { key: "day-stop", label: "By day" },
  { key: "liked", label: "Most liked" },
];

/** A like is shared with the group: the count shows on every photo and drives "Most liked" and the trip video. */
const likesOf = (p: Photo) => p.favBy?.length ?? 0;

const byCapture = (a: Photo, b: Photo) => (a.takenAt ?? a.uploadedAt) - (b.takenAt ?? b.uploadedAt);

export function PhotoThumb({ photo }: { photo: Photo }) {
  // Loads only once it's near the screen, so a long trip doesn't read every thumbnail at once
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  const url = useBlobUrl(near ? photo.thumbKey : null);
  return (
    <div ref={box} className="w-full h-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={photo.caption || ""} draggable={false} className="w-full h-full object-cover" /> : <div className="w-full h-full bg-well animate-pulse" />}
    </div>
  );
}

async function blobsOf(photos: Photo[]): Promise<NamedBlob[]> {
  const out: NamedBlob[] = [];
  for (const p of photos) {
    const blob = await repo().getBlob(p.blobKey);
    if (blob) out.push({ blob, name: photoName(p) });
  }
  return out;
}

interface Group {
  key: string;
  title: string;
  items: Photo[];
  downloadName?: string;
}

export function PhotosTab() {
  const { trip, me, user, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const stops = useStopIndex();
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [tagging, setTagging] = useState<string[] | null>(null);
  const [lightbox, setLightbox] = useState<{ id: string; list: string[] } | null>(null);

  const untagged = useMemo(() => photos.filter((p) => p.day === null).sort(byCapture), [photos]);

  const groups: Group[] = useMemo(() => {
    let list = photos.filter((p) => p.day !== null);
    if (ui.photoDay !== "all") list = list.filter((p) => p.day === ui.photoDay);
    if (ui.photoBy) list = list.filter((p) => p.uploaderMemberId === ui.photoBy);
    list.sort(byCapture);
    if (ui.photoView === "liked") {
      const ranked = [...list].sort((a, b) => likesOf(b) - likesOf(a) || byCapture(a, b));
      return ranked.length ? [{ key: "liked", title: "Most liked first", items: ranked }] : [];
    }
    const map = new Map<string, Group & { order: number }>();
    for (const p of list) {
      const at = p.stopId ? stops.get(p.stopId) : undefined;
      const sameDay = at && at.day === p.day;
      const key = `${p.day}|${sameDay ? p.stopId : ""}`;
      if (!map.has(key)) {
        const place = sameDay ? at.stop.place : "Other moments";
        map.set(key, {
          key,
          title: `Day ${p.day} · ${place}`,
          items: [],
          downloadName: `Day-${p.day}-${place}`.replace(/[^\w-]+/g, "-"),
          order: p.day! * 10_000 + (sameDay ? minutesOf(at.stop.time) : 9_999),
        });
      }
      map.get(key)!.items.push(p);
    }
    return [...map.values()].sort((a, b) => a.order - b.order);
  }, [photos, ui.photoDay, ui.photoView, ui.photoBy, stops]);

  const visibleIds = groups.flatMap((g) => g.items.map((p) => p.id));

  /** One tap opens the photo at once; liking is the heart on the tile or in the photo. */
  function tap(p: Photo, list: string[]) {
    if (selectMode) {
      setSelected((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]));
      return;
    }
    setLightbox({ id: p.id, list });
  }

  function endSelect() {
    setSelectMode(false);
    setSelected([]);
  }

  async function download(list: Photo[], name: string) {
    if (!list.length) return;
    toast(`Preparing ${list.length} photo${list.length === 1 ? "" : "s"}…`);
    const r = await saveFiles(await blobsOf(list), name, `${trip.name} photos`);
    if (r === "downloaded") toast(list.length > 1 ? `Downloaded ${list.length} photos (.zip)` : "Photo downloaded");
    if (r === "failed") toastError("Couldn't save the photos");
  }

  async function share(list: Photo[]) {
    if (!list.length) return;
    const r = await shareFiles(await blobsOf(list), `${trip.name} photos`);
    if (r === "failed") toastError("Couldn't share the photos");
    if (r === "downloaded") toast("Sharing isn't available here — downloaded instead");
  }

  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = (ui.photoView === "liked" ? 1 : 0) + (ui.photoBy ? 1 : 0);

  const dayPills: { val: number | "all"; label: string; day?: number; has?: boolean }[] = [
    { val: "all", label: "All" },
    ...trip.days.map((_, i) => ({ val: i + 1, label: fmtWeekdayDay(dayDate(trip, i + 1)), day: i + 1, has: photos.some((p) => p.day === i + 1) })),
  ];

  return (
    <>
      <TripHeader
        title="Photos"
        action={<AddButton onClick={() => setUploadOpen(true)} label="Add photos" />}
      >
        {photos.length > 0 && (
          // One row: days to scroll, then Filter (who added, most liked) and Select
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -ml-4 pl-4" role="group" aria-label="Days">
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
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              aria-label={activeFilters ? `Filter, ${activeFilters} on` : "Filter"}
              className={cn("relative w-11 h-11 rounded-full border flex items-center justify-center shrink-0 transition", activeFilters ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-ink border-line")}
            >
              <Icon name="filter" className="w-[18px] h-[18px]" strokeWidth={2.2} />
              {activeFilters > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-gold-400 text-ongold t-caption font-bold flex items-center justify-center" aria-hidden>{activeFilters}</span>}
            </button>
            <button
              type="button"
              onClick={() => (selectMode ? endSelect() : setSelectMode(true))}
              aria-pressed={selectMode}
              className={cn("shrink-0 min-h-11 px-4 rounded-full t-label font-bold border transition", selectMode ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-orbit-700 border-line")}
            >
              {selectMode ? "Done" : "Select"}
            </button>
          </div>
        )}
      </TripHeader>

      <TabBody>
        <div className="px-3.5 pt-3 space-y-3.5">
          <QueueBanner />
          <CloudNote />

          {untagged.length > 0 && (
            // One compact row, so the album starts near the top
            <div className="rounded-2xl pl-2 pr-1.5 py-1.5 bg-gold-50 border border-gold-200 flex items-center gap-2.5">
              <span className="flex -space-x-3 shrink-0" aria-hidden>
                {untagged.slice(0, 3).map((p) => (
                  <span key={p.id} className="w-9 h-9 rounded-lg overflow-hidden ring-2 ring-gold-50">
                    <PhotoThumb photo={p} />
                  </span>
                ))}
              </span>
              <p className="flex-1 min-w-0 t-label text-gold-800">
                {untagged.length} photo{untagged.length === 1 ? " needs" : "s need"} a day
              </p>
              <Button size="sm" onClick={() => setTagging([untagged[0].id])} className="shrink-0 min-h-11">
                Tag now
              </Button>
            </div>
          )}

          {photos.length === 0 ? (
            <div className="bg-card rounded-[26px] border border-line shadow-xs px-5 pt-5 pb-6 text-center">
              <PhotosArt />
              <h2 className="mt-3.5 t-headline leading-tight font-extrabold tracking-tight text-ink">Shared trip album</h2>
              <p className="t-body font-medium text-muted mt-1.5 mx-auto max-w-[290px] leading-relaxed">Everyone&apos;s photos in one place. Orbit sorts them by day from the date in each photo, and the group&apos;s favourites rise to the top.</p>
              <button type="button" onClick={() => setUploadOpen(true)} className={buttonCls({ variant: "primary", size: "lg", className: "mt-5 px-6" })}>
                <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
                Add photos
              </button>
            </div>
          ) : groups.length === 0 ? (
            <EmptyCard
              title="No photos here yet"
              hint={ui.photoBy ? "Nothing from this person yet. Tap Everyone to see all photos." : "Switch the day filter or tap Add photos."}
            />
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <div key={g.key} className="bg-card rounded-3xl px-3 pb-3 pt-1.5 border border-line shadow-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-1 pl-0.5">
                    <h2 className="min-w-0 t-label text-ink flex items-baseline gap-1.5">
                      <span className="truncate">{g.title}</span>
                      <span className="t-caption text-muted shrink-0">
                        {g.items.length} {g.items.length === 1 ? "photo" : "photos"}
                      </span>
                    </h2>
                    {g.downloadName && <IconButton icon="download" tone="plain" label={`Download ${g.items.length === 1 ? "this photo" : `these ${g.items.length} photos`}`} iconClassName="w-[18px] h-[18px]" className="-mr-1.5" onClick={() => download(g.items, g.downloadName!)} />}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {g.items.map((p) => {
                      const up = trip.members.find((m) => m.id === p.uploaderMemberId);
                      const sel = selected.includes(p.id);
                      const fav = p.favBy?.includes(user.id);
                      const likes = likesOf(p);
                      return (
                        <div key={p.id} className={cn("relative aspect-square rounded-2xl overflow-hidden bg-well border transition", sel ? "border-orbit-600 ring-2 ring-orbit-500/40 scale-[0.96]" : "border-line")}>
                          <button
                            type="button"
                            onClick={() => tap(p, visibleIds)}
                            aria-pressed={selectMode ? sel : undefined}
                            aria-label={`${p.caption || p.fileName}${up ? `, added by ${up.id === me.id ? "you" : up.name}` : ""}`}
                            className="absolute inset-0"
                          >
                            <PhotoThumb photo={p} />
                          </button>
                          {up && <Avatar member={up} ring className="absolute bottom-1.5 left-1.5 w-6 h-6 t-caption shadow-xs pointer-events-none" />}
                          {!selectMode && (
                            // The like button: a small pill to see, a 44 px corner to tap
                            <button
                              type="button"
                              onClick={() => void toggleFavorite(p, user.id)}
                              aria-pressed={!!fav}
                              aria-label={`${fav ? "Unlike" : "Like"} ${p.caption || "this photo"}${likes ? `, ${likes} like${likes === 1 ? "" : "s"}` : ""}`}
                              className="absolute bottom-0 right-0 min-w-11 min-h-11 p-1.5 flex items-end justify-end"
                            >
                              <span className={cn("h-6 px-1.5 rounded-full t-caption font-bold flex items-center gap-1 shadow-xs", fav ? "bg-white text-danger" : "bg-black/55 text-white")}>
                                <Icon name="heart" className={cn("w-3.5 h-3.5", fav && "fill-current")} strokeWidth={2.2} />
                                {likes > 0 && likes}
                              </span>
                            </button>
                          )}
                          {selectMode && (
                            <span className={cn("absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center t-caption font-bold shadow-sm pointer-events-none", sel ? "bg-orbit-600 text-white" : "bg-black/45 text-white border border-white/80")}>
                              {sel ? <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} /> : ""}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </TabBody>

      {selectMode && (
        <div className="absolute bottom-[calc(4.75rem+env(safe-area-inset-bottom))] inset-x-3 z-30 bg-hero text-white rounded-2xl px-3 py-2.5 shadow-2xl shadow-orbit-900/40 flex items-center justify-between gap-1.5 animate-fade-up">
          <span className="t-caption font-bold text-gold-400 pl-1 shrink-0">{selected.length} selected</span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={!selected.length} onClick={() => setTagging(selected)} className="min-h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-45 t-caption font-bold transition">
              Tag
            </button>
            <button
              type="button"
              disabled={!selected.length}
              onClick={async () => {
                await download(photos.filter((p) => selected.includes(p.id)), `${trip.name}-photos`);
                endSelect();
              }}
              className="min-h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-45 t-caption font-bold transition"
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
              className="min-h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-45 t-caption font-bold transition"
            >
              Share
            </button>
            <button type="button" onClick={endSelect} className="min-h-9 px-3 rounded-full bg-gold-400 text-ongold t-caption font-bold transition">
              Cancel
            </button>
          </div>
        </div>
      )}

      {filtersOpen && (
        <Sheet open onClose={() => setFiltersOpen(false)} title="Filter photos" footer={<Button full size="lg" onClick={() => setFiltersOpen(false)}>Show {visibleIds.length} photo{visibleIds.length === 1 ? "" : "s"}</Button>}>
          <div>
            <p className="t-eyebrow text-muted mb-1.5">Order</p>
            <Segmented options={VIEWS} value={ui.photoView} onChange={(v) => setUI({ photoView: v })} label="Order" />
          </div>
          <div>
            <p className="t-eyebrow text-muted mb-1.5">Added by</p>
            <Uploaders wrap />
          </div>
          {activeFilters > 0 && (
            <Button variant="ghost" full onClick={() => setUI({ photoView: "day-stop", photoBy: null })}>
              Clear filters
            </Button>
          )}
        </Sheet>
      )}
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
          onClose={() => setLightbox(null)}
          onRetag={(id) => setTagging([id])}
          onShare={(p) => share([p])}
          onDownload={(p) => download([p], photoName(p))}
        />
      )}
    </>
  );
}

/** Files that are saved here but haven't reached the group's phones yet. */
function CloudNote() {
  const pending = usePendingUploads();
  const online = useOnline();
  if (!pending) return null;
  const files = `${pending} file${pending === 1 ? "" : "s"}`;
  return <p className="t-caption font-medium text-muted px-1">{online ? `☁️ Sharing ${files} with the group…` : `☁️ ${files} will reach the group when you're back online`}</p>;
}

function QueueBanner() {
  const { trip } = useTripData();
  const q = useUploadQueue();
  useEffect(() => {
    if (!q.finished) return;
    const s = q.finished;
    const saved = s.originalBytes > 0 ? Math.round((1 - s.storedBytes / s.originalBytes) * 100) : 0;
    toast(
      s.added
        ? `Uploaded ${s.added} photo${s.added === 1 ? "" : "s"} · saved ${saved}%${s.untagged ? ` · ${s.untagged} need${s.untagged === 1 ? "s" : ""} tagging` : ""}`
        : `Couldn't read ${s.failed} file${s.failed === 1 ? "" : "s"} — try JPEG or PNG photos`,
    );
    const t = setTimeout(dismissQueue, 2500);
    return () => clearTimeout(t);
  }, [q.finished]);
  if (q.tripId !== trip.id || q.total === 0) return null;
  const pct = Math.max(6, Math.round((q.done / q.total) * 100));
  const saved = q.originalBytes > 0 ? Math.round((1 - q.storedBytes / q.originalBytes) * 100) : 0;
  const done = !!q.finished;
  return (
    <div className={cn("rounded-2xl p-3 border space-y-2 animate-fade-up", done ? "bg-success-tint border-success-line" : "bg-orbit-50 border-orbit-200")}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={cn("t-label truncate", done ? "text-ink" : "text-ink")}>
            {done ? `Done · ${q.done - q.failed} of ${q.total} added` : q.paused ? `Paused (${q.done} of ${q.total})` : `Compressing & saving ${Math.min(q.done + 1, q.total)} of ${q.total}`}
          </p>
          <p className={cn("t-caption font-medium truncate", done ? "text-success" : "text-orbit-700")}>
            {q.done > 0 ? `${formatBytes(q.originalBytes)} → ${formatBytes(q.storedBytes)} (${saved}% saved)` : "Sorting into days and stops…"}
          </p>
        </div>
        {!done && (
          <button type="button" onClick={() => setQueuePaused(!q.paused)} className="shrink-0 px-2.5 py-1 rounded-xl bg-card border border-orbit-200 text-orbit-700 t-caption shadow-xs transition">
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
  const [compress, setCompress] = useState(() => getPrefs().compression);
  const [demoBusy, setDemoBusy] = useState(false);
  const compressed = photos.filter((p) => p.compressed);
  const avgOrig = compressed.length ? compressed.reduce((s, p) => s + p.originalBytes, 0) / compressed.length : 0;
  const avgStored = compressed.length ? compressed.reduce((s, p) => s + p.storedBytes, 0) / compressed.length : 0;

  function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    enqueueUploads(trip, me, files, compress);
    onClose();
  }

  async function demo() {
    setDemoBusy(true);
    try {
      const { files, exif } = await demoPhotoBatch(trip);
      enqueueUploads(trip, me, files, compress, exif);
      onClose();
    } catch (err) {
      toastError(`Couldn't make demo photos: ${(err as Error).message}`);
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span>
          <span className="block">Add trip photos</span>
          <span className="block t-caption font-semibold text-muted">Sorted into days and stops by when and where each was taken</span>
        </span>
      }
    >
      <div className="p-3 rounded-2xl bg-well border border-line">
        <SwitchRow
          id="upload-compress"
          title="Smaller uploads"
          description={compressed.length ? `Uses less data: about ${formatBytes(avgStored)} a photo instead of ${formatBytes(avgOrig)}` : "Uses less data: about 420 KB a photo instead of 4.5 MB"}
          checked={compress}
          onChange={(on) => {
            setCompress(on);
            setPrefs({ compression: on });
          }}
        />
      </div>
      <div className="space-y-2">
        <label className={buttonCls({ variant: "primary", size: "lg", full: true })}>
          <input type="file" accept="image/*" multiple className="sr-only" onChange={onFiles} />
          <Icon name="image" className="w-[18px] h-[18px]" />
          Choose from your gallery
        </label>
        {SHOW_DEMO_TOOLS && (
          <button type="button" onClick={demo} disabled={demoBusy} className="w-full py-3 px-4 rounded-2xl bg-card hover:bg-well disabled:opacity-45 border border-line text-ink t-caption font-bold transition flex items-center justify-between">
            <span>{demoBusy ? "Drawing demo photos…" : "Add 6 demo photos"}</span>
            <span className="t-caption font-bold text-gold-800">4 sorted · 2 to tag</span>
          </button>
        )}
      </div>
      <p className="t-caption text-muted leading-relaxed">Everyone on the trip sees these photos. They upload in the background, so you can keep using the app.</p>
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
          <span className="block">{ids.length > 1 ? `Tag ${ids.length} selected photos` : "Assign a day & stop"}</span>
          <span className="block t-caption font-semibold text-muted">Tap a stop to sort {ids.length > 1 ? "them" : "it"} immediately</span>
        </span>
      }
    >
      {single && (
        <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-well border border-line">
          <span className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
            <PhotoThumb photo={single} />
          </span>
          <div className="min-w-0">
            <p className="t-caption font-bold text-ink truncate">{single.caption || single.fileName}</p>
            <p className="t-caption font-semibold text-gold-800">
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
              <p className="t-eyebrow text-muted">
                Day {n} · {fmtMonthDay(dayDate(trip, n))}
              </p>
              {sortStops(d.stops).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => assign(n, s.id, `Day ${n} · ${s.place}`)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-well hover:bg-orbit-50 border border-line hover:border-orbit-400 text-left flex items-center justify-between gap-2 transition"
                >
                  <span className="t-caption font-bold text-ink truncate">
                    {s.place} <span className="font-semibold text-muted">· {fmtTime(s.time)}</span>
                  </span>
                  <span className="t-caption font-bold text-orbit-600 shrink-0 inline-flex items-center gap-0.5">
                    Assign
                    <Icon name="chevronRight" className="w-3.5 h-3.5" />
                  </span>
                </button>
              ))}
              <button type="button" onClick={() => assign(n, null, `Day ${n}`)} className="w-full px-3.5 py-2 rounded-xl border border-dashed border-line text-left t-caption font-bold text-muted hover:border-orbit-400 hover:text-orbit-600">
                Day {n} — no specific stop
              </button>
            </div>
          );
        })}
      </div>
      {single?.day !== null && single && (
        <button type="button" onClick={() => assign(null, null, "Needs tagging")} className="w-full py-2 t-caption font-bold text-muted">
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
  const idx = list.indexOf(photoId);
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  // Swipe left or right for the next photo, down to close; a double tap likes it
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const lastTap = useRef(0);
  const [burst, setBurst] = useState(false);
  const gesture = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest("button")) return;
      swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s0 = swipe.current;
      if (!s0 || s0.id !== e.pointerId) return;
      const dx = e.clientX - s0.x;
      const dy = e.clientY - s0.y;
      setDrag(Math.abs(dx) > Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy: Math.max(0, dy) });
    },
    onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => {
      const s0 = swipe.current;
      if (!s0 || s0.id !== e.pointerId) return;
      swipe.current = null;
      const dx = e.clientX - s0.x;
      const dy = e.clientY - s0.y;
      setDrag({ dx: 0, dy: 0 });
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0 && next) onNavigate(next);
        if (dx > 0 && prev) onNavigate(prev);
        return;
      }
      if (dy > 90 && dy > Math.abs(dx)) {
        onClose();
        return;
      }
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && photo) {
        const now = e.timeStamp;
        if (now - lastTap.current < 320) {
          lastTap.current = 0;
          if (!photo.favBy?.includes(user.id)) void toggleFavorite(photo, user.id);
          setBurst(true);
          setTimeout(() => setBurst(false), 750);
        } else lastTap.current = now;
      }
    },
    onPointerCancel: () => {
      swipe.current = null;
      setDrag({ dx: 0, dy: 0 });
    },
  };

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
  const pill = photo.day ? `Day ${photo.day} · ${at && at.day === photo.day ? at.stop.place : trip.days[photo.day - 1]?.title ?? ""}` : "Needs tagging";
  const fav = !!photo.favBy?.includes(user.id);
  const saved = photo.originalBytes > 0 ? Math.round((1 - photo.storedBytes / photo.originalBytes) * 100) : 0;
  const src = full ?? thumb;

  async function saveCaption() {
    setEditCaption(false);
    if (!photo) return;
    await repo().update(trip.id, "photos", photo.id, { caption: caption.trim().slice(0, 80) });
  }

  async function remove() {
    if (!photo) return;
    const target = next ?? prev;
    const undo = await deletePhoto(photo);
    toast("Photo deleted", { label: "Undo", run: () => void undo() });
    if (target) onNavigate(target);
    else onClose();
  }

  return (
    <Overlay>
      <div role="dialog" aria-modal="true" className="absolute inset-0 bg-obsidian/[0.97] flex flex-col justify-between p-4 safe-top text-white animate-fade-up [animation-duration:0.15s]">
        <div className="flex items-center justify-between gap-2 pt-2">
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition">
            <Icon name="x" className="w-5 h-5" />
          </button>
          <span className={cn("px-3 py-1 rounded-full text-white t-caption font-bold truncate max-w-[230px]", photo.day ? "bg-orbit-600" : "bg-orbit-600")}>{pill}</span>
          <button type="button" onClick={remove} aria-label="Delete photo" className="w-11 h-11 rounded-full bg-white/10 hover:bg-danger-solid flex items-center justify-center transition">
            <Icon name="trash" className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="relative flex-1 min-h-0 flex items-center justify-center my-3 touch-none select-none" {...gesture}>
          <div
            className="max-h-full max-w-full flex items-center justify-center"
            style={{ transform: `translate(${drag.dx}px, ${drag.dy}px)`, opacity: drag.dy ? Math.max(0.4, 1 - drag.dy / 400) : 1, transition: drag.dx || drag.dy ? "none" : "transform 0.2s ease, opacity 0.2s ease" }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {src ? <img src={src} alt={photo.caption || photo.fileName} draggable={false} className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl border border-white/10" /> : <div className="w-64 h-64 rounded-3xl bg-white/10 animate-pulse" />}
          </div>
          {burst && (
            <span className="absolute inset-0 flex items-center justify-center text-white animate-pop pointer-events-none drop-shadow-lg" aria-hidden>
              <Icon name="heart" className="w-20 h-20 fill-current" />
            </span>
          )}
          {prev && (
            <button type="button" onClick={() => onNavigate(prev)} aria-label="Previous photo" className="absolute left-0 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center">
              <Icon name="chevronLeft" />
            </button>
          )}
          {next && (
            <button type="button" onClick={() => onNavigate(next)} aria-label="Next photo" className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center">
              <Icon name="chevronRight" />
            </button>
          )}
        </div>

        <div className="bg-hero/90 rounded-3xl p-4 border border-white/15 space-y-3 mb-[env(safe-area-inset-bottom)]">
          <div>
            {editCaption ? (
              <input
                autoFocus
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                onBlur={saveCaption}
                onKeyDown={(e) => e.key === "Enter" && saveCaption()}
                maxLength={80}
                placeholder="Add a caption"
                className="w-full px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-base font-bold text-white placeholder:text-white/50"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCaption(photo.caption ?? "");
                  setEditCaption(true);
                }}
                className="text-left t-body font-bold text-white flex items-center gap-1.5"
              >
                {photo.caption || <span className="text-white/60">Add a caption</span>}
                <Icon name="pencil" className="w-3 h-3 text-white/50" />
              </button>
            )}
            {likesOf(photo) > 0 && <p className="t-caption font-bold text-white mt-1">{likedLine(photo, trip.members, user.id)}</p>}
            <p className="t-caption text-white/80 mt-0.5">
              Uploaded by {uploader?.name ?? "Former member"} · {photo.takenAt ? fmtDateTime(photo.takenAt) : "No date in photo"}
            </p>
            {uploader?.userId !== user.id && (
              <button type="button" onClick={() => setReporting(true)} className="min-h-9 mt-0.5 t-caption font-bold text-white/80 underline underline-offset-2 inline-flex items-center gap-1.5">
                <Icon name="flag" className="w-3.5 h-3.5" />
                Report this photo
              </button>
            )}
            <p className="t-caption font-bold text-success-bright mt-1">
              {photo.compressed ? `Smaller upload: ${formatBytes(photo.storedBytes)} instead of ${formatBytes(photo.originalBytes)}` : `Original quality: ${formatBytes(photo.storedBytes)}`}
            </p>
          </div>
          <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => void toggleFavorite(photo, user.id)}
              aria-pressed={fav}
              aria-label={fav ? "Unlike" : "Like"}
              className={cn("min-h-11 rounded-xl t-caption font-bold transition inline-flex items-center justify-center gap-1", fav ? "bg-danger-bright/30 text-white" : "bg-white/15 hover:bg-white/25")}
            >
              <Icon name="heart" className={cn("w-4 h-4", fav && "fill-current")} />
              {likesOf(photo) || "Like"}
            </button>
            <button type="button" onClick={() => onRetag(photo.id)} className="min-h-11 rounded-xl bg-white/15 hover:bg-white/25 t-caption font-bold transition">
              Re-tag
            </button>
            <button type="button" onClick={() => onDownload(photo)} className="min-h-11 rounded-xl bg-white/15 hover:bg-white/25 t-caption font-bold transition">
              Download
            </button>
            <button type="button" onClick={() => onShare(photo)} className="py-2 rounded-xl bg-orbit-600 hover:bg-orbit-500 t-caption font-bold transition">
              Share
            </button>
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

/** "Liked by Asha, Rahul and 2 others" */
function likedLine(photo: Photo, members: Member[], userId: string): string {
  const names = (photo.favBy ?? []).map((u) => (u === userId ? "you" : members.find((m) => m.userId === u)?.name.split(" ")[0] ?? "a former member"));
  if (names.length <= 2) return `Liked by ${names.join(" and ")}`;
  return `Liked by ${names.slice(0, 2).join(", ")} and ${names.length - 2} other${names.length - 2 === 1 ? "" : "s"}`;
}

/** Filter by who added the photos: Everyone, then each person who has added any. */
function Uploaders({ wrap = false }: { wrap?: boolean }) {
  const { trip, me, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const tagged = photos.filter((p) => p.day !== null);
  const people = trip.members.filter((m) => tagged.some((p) => p.uploaderMemberId === m.id));
  if (people.length < 2) return wrap ? <p className="t-body text-muted">Everyone&apos;s photos are showing. This fills in when more than one person adds photos.</p> : null;
  // Whose photos: one compact row of chips, each with a face and a count
  const chip = (key: string | null, label: string, count: number, face: ReactNode) => {
    const on = (ui.photoBy ?? null) === key;
    return (
      <button
        key={key ?? "all"}
        type="button"
        onClick={() => setUI({ photoBy: key })}
        aria-pressed={on}
        className={cn("shrink-0 min-h-11 pl-1 pr-3 rounded-full border inline-flex items-center gap-1.5 t-label transition", on ? "bg-orbit-600 border-orbit-600 text-white" : "bg-card border-line text-ink")}
      >
        {face}
        <span className="font-bold max-w-24 truncate">{label}</span>
        <span className={cn("t-caption font-semibold", on ? "text-white/75" : "text-muted")}>{count}</span>
      </button>
    );
  };
  return (
    <div className={wrap ? "flex flex-wrap gap-2" : "flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 py-0.5"} role="group" aria-label="Whose photos">
      {chip(
        null,
        "Everyone",
        tagged.length,
        <span className="w-8 h-8 rounded-full bg-orbit-50 text-orbit-700 flex items-center justify-center">
          <Icon name="users" className="w-4 h-4" />
        </span>,
      )}
      {people.map((m) => chip(m.id, m.id === me.id ? "You" : m.name.split(" ")[0], tagged.filter((p) => p.uploaderMemberId === m.id).length, <Avatar member={m} className="w-8 h-8 t-caption" />))}
    </div>
  );
}
