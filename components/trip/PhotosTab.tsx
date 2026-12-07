"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { dayDate, fmtDateTime, fmtMonthDay, fmtTime, minutesOf, sortStops } from "@/lib/dates";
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
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Overlay, Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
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
  const url = useBlobUrl(photo.thumbKey);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={photo.caption || ""} draggable={false} className="w-full h-full object-cover" /> : <div className="w-full h-full bg-well animate-pulse" />;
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
    lastTap.current = { id: p.id, at: now, timer: setTimeout(() => setLightbox({ id: p.id, list }), 280) };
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
    if (r === "failed") toast("Couldn't save the photos");
  }

  async function share(list: Photo[]) {
    if (!list.length) return;
    const r = await shareFiles(await blobsOf(list), `${trip.name} photos`);
    if (r === "failed") toast("Couldn't share the photos");
    if (r === "downloaded") toast("Sharing isn't available here — downloaded instead");
  }

  const dayPills: { val: number | "all"; label: string; has?: boolean }[] = [
    { val: "all", label: "All" },
    ...trip.days.map((_, i) => ({ val: i + 1, label: `D${i + 1} · ${dayDate(trip, i + 1).getDate()}`, has: photos.some((p) => p.day === i + 1) })),
  ];

  return (
    <>
      <TripHeader
        title="Photos"
        action={<AddButton onClick={() => setUploadOpen(true)} label="Add photos" />}
      >
        {photos.length > 0 && (
          <>
            <Uploaders />
            <div className="flex items-center justify-between gap-2">
              <Segmented options={VIEWS} value={ui.photoView} onChange={(v) => setUI({ photoView: v })} className="w-[230px] max-w-[65%]" />
              <button
                type="button"
                onClick={() => (selectMode ? endSelect() : setSelectMode(true))}
                aria-pressed={selectMode}
                className={cn("shrink-0 min-h-10 px-4 rounded-full t-label font-bold border transition", selectMode ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-orbit-700 border-line")}
              >
                {selectMode ? "Done" : "Select"}
              </button>
            </div>
            {ui.photoView === "day-stop" && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-4 px-4" role="group" aria-label="Days">
                {dayPills.map((p) => (
                  <FilterPill key={String(p.val)} active={ui.photoDay === p.val} onClick={() => setUI({ photoDay: p.val })}>
                    <span>{p.label}</span>
                    {p.has && (
                      <>
                        <span className="w-1.5 h-1.5 rounded-full bg-gold-400 shrink-0" aria-hidden />
                        <span className="sr-only">, has photos</span>
                      </>
                    )}
                  </FilterPill>
                ))}
              </div>
            )}
          </>
        )}
      </TripHeader>

      <TabBody>
        <div className="px-3.5 pt-3 space-y-3.5">
          <QueueBanner />
          <CloudNote />

          {untagged.length > 0 && (
            <div className="rounded-2xl p-3 bg-terracotta-50 border border-terracotta-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-terracotta-600/20 text-terracotta-700 flex items-center justify-center t-label shrink-0">!</span>
                  <div className="min-w-0">
                    <p className="t-label text-ink truncate">Needs tagging ({untagged.length})</p>
                    <p className="t-caption font-medium text-muted">No date in the photo, or taken outside the trip dates. Pick a day for each.</p>
                  </div>
                </div>
                <button type="button" onClick={() => setTagging([untagged[0].id])} className="shrink-0 px-2.5 py-1.5 rounded-xl bg-terracotta-600 hover:bg-terracotta-700 text-white t-caption shadow-xs transition">
                  Tag now
                </button>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
                {untagged.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => (selectMode ? tap(p, []) : setTagging([p.id]))}
                    className={cn("shrink-0 flex items-center gap-1.5 bg-card pr-2.5 pl-1 py-1 rounded-xl border transition", selected.includes(p.id) ? "border-orbit-600 ring-2 ring-orbit-500/30" : "border-terracotta-200 hover:border-terracotta-600")}
                  >
                    <span className="w-8 h-8 rounded-lg overflow-hidden">
                      <PhotoThumb photo={p} />
                    </span>
                    <span className="t-caption text-ink max-w-[92px] truncate">{p.caption || p.fileName.replace(/\.\w+$/, "")}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {photos.length === 0 ? (
            <div className="bg-card rounded-3xl border border-line shadow-xs p-7 text-center">
              <svg className="w-24 h-20 mx-auto mb-4" viewBox="0 0 96 80" fill="none" aria-hidden>
                <rect x="10" y="14" width="54" height="44" rx="10" transform="rotate(-10 10 14)" fill="#FBF4DF" stroke="#E9C46A" strokeWidth="2" />
                <rect x="28" y="10" width="56" height="46" rx="10" transform="rotate(6 28 10)" fill="#1F3A68" />
                <circle cx="44" cy="28" r="5" fill="#E9C46A" />
                <path d="M32 48 L48 34 L60 44 L68 38 L78 50 L32 50 Z" fill="#E9C46A" opacity="0.85" />
              </svg>
              <h2 className="t-title font-extrabold text-ink">Shared trip album</h2>
              <p className="t-label font-medium text-muted mt-1.5 leading-relaxed">Everyone&apos;s photos in one place. Orbit sorts them by day from the date in each photo.</p>
              <button type="button" onClick={() => setUploadOpen(true)} className="mt-5 min-h-12 px-6 rounded-full bg-orbit-600 hover:bg-orbit-700 text-white t-body font-bold shadow-md shadow-orbit-600/20 active:scale-95 transition inline-flex items-center gap-2">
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
                <div key={g.key} className="bg-card rounded-3xl p-3.5 border border-line shadow-xs space-y-3">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="min-w-0">
                      <h2 className="t-label text-ink truncate">{g.title}</h2>
                      <p className="t-caption font-medium text-muted">
                        {g.items.length} {g.items.length === 1 ? "photo" : "photos"}
                      </p>
                    </div>
                    {g.downloadName && (
                      <button type="button" onClick={() => download(g.items, g.downloadName!)} className="shrink-0 px-2.5 py-1 rounded-xl bg-well hover:bg-orbit-50 text-muted hover:text-orbit-700 t-caption transition">
                        Download day
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {g.items.map((p) => {
                      const up = trip.members.find((m) => m.id === p.uploaderMemberId);
                      const sel = selected.includes(p.id);
                      const fav = p.favBy?.includes(user.id);
                      const likes = likesOf(p);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => tap(p, visibleIds)}
                          aria-pressed={selectMode ? sel : undefined}
                          aria-label={`${p.caption || p.fileName}${likes ? `, ${likes} like${likes === 1 ? "" : "s"}` : ""}${fav ? ", you liked it" : ""}`}
                          className={cn("relative aspect-square rounded-2xl overflow-hidden bg-well border transition", sel ? "border-orbit-600 ring-2 ring-orbit-500/40 scale-[0.96]" : "border-line")}
                        >
                          <PhotoThumb photo={p} />
                          {up && <Avatar member={up} ring className="absolute bottom-1.5 left-1.5 w-6 h-6 text-xs shadow-xs" />}
                          {likes > 0 && !selectMode && (
                            <span className="absolute bottom-1.5 right-1.5 h-6 px-2 rounded-full bg-black/55 text-white text-[11px] font-extrabold flex items-center gap-1">
                              <Icon name="heart" className={cn("w-3 h-3 fill-current", fav ? "text-rose-300" : "text-white")} />
                              {likes}
                            </span>
                          )}
                          {burst === p.id && (
                            <span className="absolute inset-0 flex items-center justify-center text-white animate-pop pointer-events-none drop-shadow-lg">
                              <Icon name="heart" className="w-12 h-12 fill-current" />
                            </span>
                          )}
                          {selectMode && (
                            <span className={cn("absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-xs font-extrabold shadow-sm", sel ? "bg-orbit-600 text-white" : "bg-black/45 text-white border border-white/80")}>
                              {sel ? <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} /> : ""}
                            </span>
                          )}
                        </button>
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
          <span className="text-xs font-extrabold text-gold-400 pl-1 shrink-0">{selected.length} selected</span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={!selected.length} onClick={() => setTagging(selected)} className="min-h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-extrabold transition">
              Tag
            </button>
            <button
              type="button"
              disabled={!selected.length}
              onClick={async () => {
                await download(photos.filter((p) => selected.includes(p.id)), `${trip.name}-photos`);
                endSelect();
              }}
              className="min-h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-extrabold transition"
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
              className="min-h-9 px-3 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 text-xs font-extrabold transition"
            >
              Share
            </button>
            <button type="button" onClick={endSelect} className="min-h-9 px-3 rounded-full bg-gold-400 text-ongold text-xs font-extrabold transition">
              Cancel
            </button>
          </div>
        </div>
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
    <div className={cn("rounded-2xl p-3 border space-y-2 animate-fade-up", done ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30" : "bg-orbit-50 border-orbit-200")}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={cn("t-label truncate", done ? "text-emerald-900 dark:text-emerald-200" : "text-ink")}>
            {done ? `Done · ${q.done - q.failed} of ${q.total} added` : q.paused ? `Paused (${q.done} of ${q.total})` : `Compressing & saving ${Math.min(q.done + 1, q.total)} of ${q.total}`}
          </p>
          <p className={cn("t-caption font-medium truncate", done ? "text-emerald-700 dark:text-emerald-300" : "text-orbit-700")}>
            {q.done > 0 ? `${formatBytes(q.originalBytes)} → ${formatBytes(q.storedBytes)} (${saved}% saved)` : "Sorting into days and stops…"}
          </p>
        </div>
        {!done && (
          <button type="button" onClick={() => setQueuePaused(!q.paused)} className="shrink-0 px-2.5 py-1 rounded-xl bg-card border border-orbit-200 text-orbit-700 t-caption shadow-xs transition">
            {q.paused ? "Resume" : "Pause"}
          </button>
        )}
      </div>
      <div className={cn("w-full h-1.5 rounded-full overflow-hidden", done ? "bg-emerald-200/70" : "bg-orbit-200/70")}>
        <div className={cn("h-full rounded-full transition-all duration-300", done ? "bg-emerald-600" : "bg-orbit-600")} style={{ width: `${pct}%` }} />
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
      toast(`Couldn't make demo photos: ${(err as Error).message}`);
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
          <span className="block text-xs font-semibold text-muted">Sorted into days and stops by when and where each was taken</span>
        </span>
      }
    >
      <label className="flex items-center justify-between p-3 rounded-2xl bg-emerald-50 border border-emerald-200/80 cursor-pointer">
        <span>
          <span className="block text-xs font-bold text-emerald-800">Smaller uploads</span>
          <span className="block text-xs font-semibold text-emerald-700/80">
            {compressed.length ? `Uses less data: about ${formatBytes(avgStored)} a photo instead of ${formatBytes(avgOrig)}` : "Uses less data: about 420 KB a photo instead of 4.5 MB"}
          </span>
        </span>
        <input
          type="checkbox"
          checked={compress}
          onChange={(e) => {
            setCompress(e.target.checked);
            setPrefs({ compression: e.target.checked });
          }}
          className="w-5 h-5 accent-emerald-600 shrink-0"
        />
      </label>
      <div className="space-y-2">
        <label className="w-full min-h-12 px-4 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white t-body font-bold flex items-center justify-center gap-2 shadow-sm transition">
          <input type="file" accept="image/*" multiple className="sr-only" onChange={onFiles} />
          <Icon name="image" className="w-[18px] h-[18px]" />
          Choose from your gallery
        </label>
        {SHOW_DEMO_TOOLS && (
          <button type="button" onClick={demo} disabled={demoBusy} className="w-full py-3 px-4 rounded-2xl bg-card hover:bg-well disabled:opacity-60 border border-line text-ink text-xs font-bold transition flex items-center justify-between">
            <span>{demoBusy ? "Drawing demo photos…" : "Add 6 demo photos"}</span>
            <span className="text-xs font-extrabold text-gold-800">4 sorted · 2 to tag</span>
          </button>
        )}
      </div>
      <p className="text-xs text-muted leading-relaxed">Everyone on the trip sees these photos. They upload in the background, so you can keep using the app.</p>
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
          <span className="block text-xs font-semibold text-muted">Tap a stop to sort {ids.length > 1 ? "them" : "it"} immediately</span>
        </span>
      }
    >
      {single && (
        <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-well border border-line">
          <span className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
            <PhotoThumb photo={single} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-ink truncate">{single.caption || single.fileName}</p>
            <p className="text-xs font-semibold text-gold-800">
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
                  <span className="text-xs font-bold text-ink truncate">
                    {s.place} <span className="font-semibold text-muted">· {fmtTime(s.time)}</span>
                  </span>
                  <span className="text-xs font-extrabold text-orbit-600 shrink-0 inline-flex items-center gap-0.5">
                    Assign
                    <Icon name="chevronRight" className="w-3.5 h-3.5" />
                  </span>
                </button>
              ))}
              <button type="button" onClick={() => assign(n, null, `Day ${n}`)} className="w-full px-3.5 py-2 rounded-xl border border-dashed border-line text-left text-xs font-bold text-muted hover:border-orbit-400 hover:text-orbit-600">
                Day {n} — no specific stop
              </button>
            </div>
          );
        })}
      </div>
      {single?.day !== null && single && (
        <button type="button" onClick={() => assign(null, null, "Needs tagging")} className="w-full py-2 text-xs font-bold text-muted">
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
    const ok = await confirmAction({ title: "Delete this photo?", message: "It will be removed from this trip for everyone.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    const target = next ?? prev;
    await deletePhoto(photo);
    toast("Photo deleted");
    if (target) onNavigate(target);
    else onClose();
  }

  return (
    <Overlay>
      <div role="dialog" aria-modal="true" className="absolute inset-0 bg-slate-950/[0.97] flex flex-col justify-between p-4 safe-top text-white animate-fade-up [animation-duration:0.15s]">
        <div className="flex items-center justify-between gap-2 pt-2">
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition">
            <Icon name="x" className="w-5 h-5" />
          </button>
          <span className={cn("px-3 py-1 rounded-full text-white text-xs font-extrabold truncate max-w-[230px]", photo.day ? "bg-orbit-600" : "bg-orbit-600")}>{pill}</span>
          <button type="button" onClick={remove} aria-label="Delete photo" className="w-11 h-11 rounded-full bg-white/10 hover:bg-rose-600 flex items-center justify-center transition">
            <Icon name="trash" className="w-[18px] h-[18px]" />
          </button>
        </div>

        <div className="relative flex-1 min-h-0 flex items-center justify-center my-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src ? <img src={src} alt={photo.caption || photo.fileName} className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl border border-white/10" /> : <div className="w-64 h-64 rounded-3xl bg-white/10 animate-pulse" />}
          {prev && (
            <button type="button" onClick={() => onNavigate(prev)} aria-label="Previous photo" className="absolute left-0 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center">
              <Icon name="chevronLeft" />
            </button>
          )}
          {next && (
            <button type="button" onClick={() => onNavigate(next)} aria-label="Next photo" className="absolute right-0 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center">
              <Icon name="chevronRight" />
            </button>
          )}
        </div>

        <div className="bg-slate-800/90 rounded-3xl p-4 border border-white/15 space-y-3 mb-[env(safe-area-inset-bottom)]">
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
                className="w-full px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-base md:text-sm font-bold text-white placeholder:text-white/50"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCaption(photo.caption ?? "");
                  setEditCaption(true);
                }}
                className="text-left text-sm font-extrabold text-white flex items-center gap-1.5"
              >
                {photo.caption || <span className="text-white/60">Add a caption</span>}
                <Icon name="pencil" className="w-3 h-3 text-white/50" />
              </button>
            )}
            {likesOf(photo) > 0 && <p className="text-xs font-bold text-white mt-1">{likedLine(photo, trip.members, user.id)}</p>}
            <p className="text-xs text-slate-300 mt-0.5">
              Uploaded by {uploader?.name ?? "Former member"} · {photo.takenAt ? fmtDateTime(photo.takenAt) : "No date in photo"}
            </p>
            {uploader?.userId !== user.id && (
              <button type="button" onClick={() => setReporting(true)} className="min-h-9 mt-0.5 text-xs font-bold text-white/80 underline underline-offset-2 inline-flex items-center gap-1.5">
                <Icon name="flag" className="w-3.5 h-3.5" />
                Report this photo
              </button>
            )}
            <p className="text-xs font-bold text-emerald-300 mt-1">
              {photo.compressed ? `Smaller upload: ${formatBytes(photo.storedBytes)} instead of ${formatBytes(photo.originalBytes)}` : `Original quality: ${formatBytes(photo.storedBytes)}`}
            </p>
          </div>
          <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => void toggleFavorite(photo, user.id)}
              aria-pressed={fav}
              aria-label={fav ? "Unlike" : "Like"}
              className={cn("min-h-11 rounded-xl text-xs font-bold transition inline-flex items-center justify-center gap-1", fav ? "bg-rose-500/30 text-rose-100" : "bg-white/15 hover:bg-white/25")}
            >
              <Icon name="heart" className={cn("w-4 h-4", fav && "fill-current")} />
              {likesOf(photo) || "Like"}
            </button>
            <button type="button" onClick={() => onRetag(photo.id)} className="min-h-11 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold transition">
              Re-tag
            </button>
            <button type="button" onClick={() => onDownload(photo)} className="min-h-11 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold transition">
              Download
            </button>
            <button type="button" onClick={() => onShare(photo)} className="py-2 rounded-xl bg-orbit-600 hover:bg-orbit-500 text-xs font-bold transition">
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
        <span className="font-bold max-w-24 truncate">{label}</span>
        <span className={cn("t-caption font-semibold", on ? "text-white/75" : "text-muted")}>{count}</span>
      </button>
    );
  };
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 py-0.5" role="group" aria-label="Whose photos">
      {chip(
        null,
        "Everyone",
        tagged.length,
        <span className="w-8 h-8 rounded-full bg-orbit-50 text-orbit-700 flex items-center justify-center">
          <Icon name="users" className="w-4 h-4" />
        </span>,
      )}
      {people.map((m) => chip(m.id, m.id === me.id ? "You" : m.name.split(" ")[0], tagged.filter((p) => p.uploaderMemberId === m.id).length, <Avatar member={m} className="w-8 h-8 text-xs" />))}
    </div>
  );
}
