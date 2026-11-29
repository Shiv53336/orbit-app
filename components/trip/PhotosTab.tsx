"use client";

import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { dayDate, fmtDateTime, fmtMonthDay } from "@/lib/dates";
import { useBlobUrl, useStorageEstimate } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { saveFile } from "@/lib/native";
import { deletePhoto, uploadPhotos, type UploadSummary } from "@/lib/photos";
import { repo } from "@/lib/repo";
import { simulateBulkUpload } from "@/lib/seed";
import { getPrefs } from "@/lib/storage";
import type { Photo } from "@/lib/types";
import { useTripUI, type PhotoMode } from "@/lib/ui-state";
import { Avatar } from "../ui/Avatar";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { CloseButton, Overlay } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { useTripData } from "./TripContext";

const SHOW_DEMO_TOOLS = process.env.NEXT_PUBLIC_DEMO_TOOLS !== "0";

const byCapture = (a: Photo, b: Photo) => (a.takenAt ?? a.uploadedAt) - (b.takenAt ?? b.uploadedAt);

function summarize(s: UploadSummary): string {
  if (s.added === 0) return `Couldn't read ${s.failed} file${s.failed === 1 ? "" : "s"} — try JPEG or PNG photos.`;
  const saved = s.originalBytes > 0 ? Math.max(0, Math.round((1 - s.storedBytes / s.originalBytes) * 100)) : 0;
  const parts = [`${s.added} photo${s.added === 1 ? "" : "s"} processed on-device: ${formatBytes(s.originalBytes)} → ${formatBytes(s.storedBytes)}`];
  if (saved > 0) parts.push(`saved ${saved}%`);
  const sorted = s.added - s.untagged;
  if (sorted) parts.push(`${sorted} auto-sorted by EXIF date`);
  if (s.untagged) parts.push(`${s.untagged} need${s.untagged === 1 ? "s" : ""} tagging`);
  if (s.failed) parts.push(`${s.failed} skipped`);
  return parts.join(" • ");
}

export function PhotoThumb({ photo }: { photo: Photo }) {
  const url = useBlobUrl(photo.thumbKey);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="" draggable={false} className="w-full h-full object-cover" /> : <div className="w-full h-full bg-slate-200 animate-pulse" />;
}

export function PhotosTab() {
  const { trip, me, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ id: string; list: string[] } | null>(null);
  const est = useStorageEstimate([photos.length]);

  const storedBytes = photos.reduce((s, p) => s + p.storedBytes, 0);
  const originalBytes = photos.reduce((s, p) => s + p.originalBytes, 0);
  const untagged = useMemo(() => photos.filter((p) => p.day === null).sort(byCapture), [photos]);

  const groups = useMemo(() => {
    let list = photos.filter((p) => p.day !== null);
    if (ui.photoMode === "day" && ui.photoVal !== "all") list = list.filter((p) => String(p.day) === ui.photoVal);
    if (ui.photoMode === "uploader" && ui.photoVal !== "all") list = list.filter((p) => p.uploaderMemberId === ui.photoVal);
    const map = new Map<number, Photo[]>();
    for (const p of list) map.set(p.day!, [...(map.get(p.day!) ?? []), p]);
    return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([day, items]) => ({ day, items: items.sort(byCapture) }));
  }, [photos, ui.photoMode, ui.photoVal]);
  const visibleIds = groups.flatMap((g) => g.items.map((p) => p.id));

  async function run(task: (onProgress: (d: number, t: number) => void) => Promise<UploadSummary>, verb: string) {
    setBanner(null);
    setBusy(`${verb}…`);
    try {
      const s = await task((d, t) => setBusy(`${verb} ${Math.min(d + 1, t)}/${t} on-device…`));
      setBanner(summarize(s));
      toast(s.added ? `Added ${s.added} photo${s.added === 1 ? "" : "s"}${s.untagged ? ` (${s.untagged} need${s.untagged === 1 ? "s" : ""} tagging)` : ""}` : "No photos added");
    } catch (err) {
      toast(`Upload failed: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    run((p) => uploadPhotos(trip, me, files, getPrefs().compression, p), "Compressing");
  }

  async function assign(photoId: string, day: number) {
    await repo().update(trip.id, "photos", photoId, { day });
    setSelected(null);
    toast(`Assigned photo to Day ${day}`);
  }

  function setMode(mode: PhotoMode) {
    setUI({ photoMode: mode, photoVal: "all" });
  }

  const chips =
    ui.photoMode === "day"
      ? [{ val: "all", label: "All Days" }, ...trip.days.map((_, i) => ({ val: String(i + 1), label: `Day ${i + 1}` }))]
      : ui.photoMode === "uploader"
        ? [{ val: "all", label: "Everyone" }, ...trip.members.map((m) => ({ val: m.id, label: m.id === me.id ? `${m.name} (you)` : m.name }))]
        : [];

  const barPct = est && est.quota ? (est.usage / est.quota) * 100 : (storedBytes / (500 * 1024 * 1024)) * 100;

  return (
    <>
      <div className={cn("grid gap-2", SHOW_DEMO_TOOLS ? "grid-cols-2" : "grid-cols-1")}>
        <label
          className={cn(
            "py-3 px-3 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white font-semibold text-xs shadow-sm transition flex items-center justify-center gap-1.5 text-center",
            busy && "opacity-60 pointer-events-none",
          )}
        >
          <input type="file" multiple accept="image/*" className="sr-only" onChange={onFiles} disabled={!!busy} />
          <Icon name="upload" className="w-4 h-4 shrink-0" />
          <span>Upload Photos</span>
        </label>
        {SHOW_DEMO_TOOLS && (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => run((p) => simulateBulkUpload(trip, p), "Generating")}
            className="py-3 px-3 rounded-2xl bg-violetacc-600 hover:bg-violetacc-700 disabled:opacity-60 text-white font-semibold text-xs shadow-sm transition flex items-center justify-center gap-1.5"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
            <span>Simulate Bulk</span>
          </button>
        )}
      </div>

      {(busy || banner) && (
        <div className={cn("rounded-2xl p-3 text-xs flex items-center gap-2.5 animate-fade-up border", busy ? "bg-orbit-50 border-orbit-100 text-orbit-900" : "bg-emerald-50 border-emerald-200 text-emerald-900")}>
          <span className={cn("w-7 h-7 rounded-xl text-white flex items-center justify-center shrink-0", busy ? "bg-orbit-600" : "bg-emerald-600")}>
            {busy ? <span className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" /> : <Icon name="check" strokeWidth={2.4} />}
          </span>
          <p className="font-semibold leading-snug flex-1">{busy ?? banner}</p>
          {!busy && (
            <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss" className="text-emerald-700/70 hover:text-emerald-900 px-1">
              ✕
            </button>
          )}
        </div>
      )}

      <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-sm space-y-2">
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="font-bold text-slate-700">
            {photos.length} photo{photos.length === 1 ? "" : "s"} • {formatBytes(storedBytes)} stored
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orbit-50 text-orbit-700 shrink-0">On this device • ₹0</span>
        </div>
        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full bg-linear-to-r from-orbit-500 to-violetacc-500 rounded-full transition-all duration-500" style={{ width: `${Math.min(100, Math.max(3, barPct))}%` }} />
        </div>
        <p className="text-[11px] text-slate-400">
          {originalBytes > storedBytes ? `Compression saved ${formatBytes(originalBytes - storedBytes)} • ` : ""}
          {est?.quota ? `Device: ${formatBytes(est.usage)} of ${formatBytes(est.quota)} used` : "Stored in this browser"}
        </p>
      </div>

      {untagged.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 space-y-2.5">
          <div>
            <h4 className="text-xs font-bold text-amber-900">Needs Tagging ({untagged.length})</h4>
            <p className="text-[11px] text-amber-700">No EXIF date, or taken outside the trip dates • Tap a photo, then a Day</p>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {untagged.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelected(selected === p.id ? null : p.id)}
                onDoubleClick={() => setLightbox({ id: p.id, list: untagged.map((x) => x.id) })}
                className={cn("w-16 h-16 shrink-0 rounded-xl overflow-hidden border-2 transition", selected === p.id ? "border-orbit-600 scale-95 ring-2 ring-orbit-500/30" : "border-white")}
              >
                <PhotoThumb photo={p} />
              </button>
            ))}
          </div>
          {selected && (
            <div className="bg-white rounded-xl p-2 border border-amber-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Assign selected photo to:</p>
                <button type="button" onClick={() => setLightbox({ id: selected, list: untagged.map((x) => x.id) })} className="text-[10px] font-bold text-orbit-600">
                  Preview
                </button>
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {trip.days.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => assign(selected, i + 1)}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg bg-orbit-50 hover:bg-orbit-600 hover:text-white text-orbit-700 text-[11px] font-bold transition"
                  >
                    Day {i + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
          {(["all", "day", "uploader"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn("flex-1 py-1.5 rounded-lg transition", ui.photoMode === m ? "bg-white text-orbit-700 shadow-sm" : "text-slate-500")}
            >
              {m === "all" ? "All" : m === "day" ? "By Day" : "By Uploader"}
            </button>
          ))}
        </div>
        {chips.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {chips.map((c) => (
              <button
                key={c.val}
                type="button"
                onClick={() => setUI({ photoVal: c.val })}
                className={cn(
                  "shrink-0 px-3 py-1 rounded-full text-xs font-semibold border transition",
                  ui.photoVal === c.val ? "bg-orbit-600 text-white border-orbit-600" : "bg-white text-slate-600 border-slate-200",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {groups.length === 0 ? (
        <div className="text-center py-10 text-xs text-slate-400">No photos in this view yet. Upload some{SHOW_DEMO_TOOLS ? " or simulate a bulk upload" : ""}!</div>
      ) : (
        <div className="space-y-4">
          {groups.map(({ day, items }) => (
            <div key={day} className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-xs font-bold text-slate-700">
                  Day {day} • {fmtMonthDay(dayDate(trip, day))} <span className="font-medium text-slate-400">• {trip.days[day - 1]?.title}</span>
                </h4>
                <span className="text-[11px] text-slate-400 shrink-0">{items.length}</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {items.map((p) => {
                  const up = trip.members.find((m) => m.id === p.uploaderMemberId);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setLightbox({ id: p.id, list: visibleIds })}
                      className="relative aspect-square rounded-2xl overflow-hidden shadow-xs hover:scale-[1.02] transition bg-slate-100"
                    >
                      <PhotoThumb photo={p} />
                      {up && <Avatar member={up} ring className="absolute bottom-1.5 right-1.5 w-5 h-5 text-[9px] shadow-sm" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {lightbox && <Lightbox key="lb" photoId={lightbox.id} list={lightbox.list} onNavigate={(id) => setLightbox({ ...lightbox, id })} onClose={() => setLightbox(null)} />}
    </>
  );
}

function Lightbox({ photoId, list, onNavigate, onClose }: { photoId: string; list: string[]; onNavigate: (id: string) => void; onClose: () => void }) {
  const { trip, photos } = useTripData();
  const photo = photos.find((p) => p.id === photoId);
  const full = useBlobUrl(photo?.blobKey);
  const thumb = useBlobUrl(photo?.thumbKey);
  const idx = list.indexOf(photoId);
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && prev) onNavigate(prev);
      if (e.key === "ArrowRight" && next) onNavigate(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, onNavigate, onClose]);

  useEffect(() => {
    if (!photo) onClose();
  }, [photo, onClose]);
  if (!photo) return null;

  const uploader = trip.members.find((m) => m.id === photo.uploaderMemberId);
  const saved = photo.originalBytes > 0 ? Math.round((1 - photo.storedBytes / photo.originalBytes) * 100) : 0;
  const src = full ?? thumb;

  async function savePhoto() {
    if (!photo) return;
    const blob = await repo().getBlob(photo.blobKey);
    if (!blob) {
      toast("Photo file not found on this device");
      return;
    }
    const name = photo.compressed ? photo.fileName.replace(/\.\w+$/, "") + ".jpg" : photo.fileName;
    const r = await saveFile(blob, name, "Save photo");
    if (r === "failed") toast("Couldn't save this photo");
  }

  async function remove() {
    if (!photo) return;
    const ok = await confirmAction({ title: "Delete this photo?", message: "It will be removed from this orbit for everyone.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    const target = next ?? prev;
    await deletePhoto(photo);
    toast("Photo deleted");
    if (target) onNavigate(target);
    else onClose();
  }

  return (
    <Overlay>
      <div className="absolute inset-0 bg-slate-950/95 flex flex-col justify-between p-4 safe-top text-white animate-fade-up [animation-duration:0.15s]">
        <div className="flex items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={cn("text-xs font-bold px-2.5 py-1 rounded-full shrink-0", photo.day ? "bg-orbit-600" : "bg-amber-600")}>{photo.day ? `Day ${photo.day}` : "Untagged"}</span>
            <span className="text-xs font-semibold text-slate-300 truncate">{photo.day ? trip.days[photo.day - 1]?.title : photo.fileName}</span>
          </div>
          <CloseButton onClick={onClose} dark />
        </div>

        <div className="relative flex-1 min-h-0 flex items-center justify-center my-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src ? <img src={src} alt={photo.fileName} className="max-h-full max-w-full rounded-2xl object-contain" /> : <div className="w-64 h-64 rounded-3xl bg-white/10 animate-pulse" />}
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

        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 space-y-3 mb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 text-xs">
            <div>
              <p className="text-[10px] text-slate-400 uppercase">EXIF Timestamp</p>
              <p className="font-semibold">{photo.takenAt ? fmtDateTime(photo.takenAt) : "No EXIF date"}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400 uppercase">Uploaded By</p>
              <p className="font-semibold">{uploader?.name ?? "Former member"}</p>
            </div>
            <div className="col-span-2">
              <p className="text-[10px] text-slate-400 uppercase">Compression Savings</p>
              <p className="font-semibold text-emerald-300">
                {formatBytes(photo.originalBytes)} original → {formatBytes(photo.storedBytes)} stored
                {photo.compressed && saved > 0 ? ` (−${saved}%)` : " (original kept)"} • {photo.width}×{photo.height}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] gap-2">
            <select
              aria-label="Move to day"
              value={photo.day ?? ""}
              onChange={(e) => {
                const v = e.target.value;
                repo().update(trip.id, "photos", photo.id, { day: v ? Number(v) : null });
                toast(v ? `Moved to Day ${v}` : "Moved to Needs Tagging");
              }}
              className="px-3 py-2 rounded-xl bg-white/15 border border-white/10 text-base md:text-xs font-semibold text-white [&>option]:text-slate-900"
            >
              <option value="">Untagged</option>
              {trip.days.map((_, i) => (
                <option key={i} value={i + 1}>
                  Day {i + 1}
                </option>
              ))}
            </select>
            <button type="button" onClick={savePhoto} className="px-3.5 py-2 rounded-xl bg-orbit-600 hover:bg-orbit-500 text-white font-bold text-xs flex items-center gap-1.5">
              <Icon name="download" className="w-3.5 h-3.5" /> Save
            </button>
            <button type="button" onClick={remove} aria-label="Delete photo" className="px-3 py-2 rounded-xl bg-white/10 hover:bg-rose-600 text-white transition">
              <Icon name="trash" className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
