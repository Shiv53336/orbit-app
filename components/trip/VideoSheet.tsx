"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useOnline } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { saveFiles, shareFiles } from "@/lib/native";
import { repo } from "@/lib/repo";
import { VideoRenderer } from "@/lib/video/draw";
import { appFont, encodeVideo, fontsReady, loadImages } from "@/lib/video/encode";
import { buildStory, videoDays } from "@/lib/video/story";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { primaryBtn } from "../ui/form";
import { useTripData } from "./TripContext";

/**
 * Trip Video: pick the whole trip or a day → live preview → MP4 made on the
 * phone → share to WhatsApp / Reels or save.
 */

const PREVIEW_SCALE = 0.36; // 540×960 design → 194×346 px

type Phase = { kind: "setup" } | { kind: "rendering"; done: number; total: number } | { kind: "done"; url: string; blob: Blob } | { kind: "error"; message: string };

function fmtDur(s: number) {
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
}

export function VideoSheet({ onClose, initialDay }: { onClose: () => void; initialDay?: number | null }) {
  const { trip, photos, user } = useTripData();
  const online = useOnline();
  const days = useMemo(() => videoDays(trip), [trip]);
  const [scope, setScope] = useState<"trip" | number>(() => (initialDay && days.includes(initialDay) ? initialDay : days.length > 1 ? "trip" : (days[0] ?? "trip")));
  const [withPhotos, setWithPhotos] = useState(true);
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const [images, setImages] = useState<Map<string, ImageBitmap>>(new Map());
  const preview = useRef<HTMLCanvasElement>(null);
  const run = useRef<AbortController | null>(null);

  const story = useMemo(() => (days.length ? buildStory(trip, photos, { scope, photos: withPhotos, userId: user.id }) : null), [trip, photos, scope, withPhotos, user.id, days.length]);
  const photoCount = useMemo(() => photos.filter((p) => p.day !== null && (scope === "trip" ? days.includes(p.day) : p.day === scope)).length, [photos, scope, days]);
  const straight = story?.days.some((d) => !d.roads && d.stops.filter((s) => s.coords).length > 1) ?? false;
  const pinned = story?.days.some((d) => d.stops.some((s) => s.coords)) ?? false;

  // decode the photos the story shows
  useEffect(() => {
    if (!story) return;
    let alive = true;
    void loadImages(story, (k) => repo().getBlob(k)).then((m) => alive && setImages(m));
    return () => {
      alive = false;
    };
  }, [story]);

  // live preview while setting up
  useEffect(() => {
    if (!story || phase.kind !== "setup") return;
    const canvas = preview.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const font = appFont();
    const r = new VideoRenderer(story, images, font);
    let raf = 0;
    let start = 0;
    let alive = true;
    void fontsReady(font).then(() => {
      const tick = (now: number) => {
        if (!alive) return;
        if (!start) start = now;
        const t = ((now - start) / 1000) % (story.duration + 0.8);
        r.draw(ctx, Math.min(t, story.duration - 0.001), PREVIEW_SCALE * (window.devicePixelRatio || 1));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [story, images, phase.kind]);

  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => () => (phase.kind === "done" ? URL.revokeObjectURL(phase.url) : undefined), [phase]);

  async function make() {
    if (!story) return;
    const ctrl = new AbortController();
    run.current = ctrl;
    const total = Math.ceil(story.duration * 30);
    setPhase({ kind: "rendering", done: 0, total });
    try {
      const blob = await encodeVideo(story, images, {
        signal: ctrl.signal,
        onProgress: (done, tot, frame) => {
          setPhase({ kind: "rendering", done, total: tot });
          const c = preview.current;
          const x = c?.getContext("2d");
          if (c && x) {
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.drawImage(frame, 0, 0, c.width, c.height);
          }
        },
      });
      if (ctrl.signal.aborted) return;
      setPhase({ kind: "done", url: URL.createObjectURL(blob), blob });
    } catch (e) {
      if ((e as Error).name === "AbortError") return setPhase({ kind: "setup" });
      setPhase({ kind: "error", message: (e as Error).message || "Couldn't make the video" });
    }
  }

  const fileName = `orbit-${trip.name.replace(/[^\w]+/g, "-").toLowerCase()}-${scope === "trip" ? "trip" : `day${scope}`}.mp4`;
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;

  return (
    <Sheet
      open
      onClose={() => {
        run.current?.abort();
        onClose();
      }}
      title={
        <span>
          <span className="block">Trip Video 🎬</span>
          <span className="block text-[11px] font-medium text-slate-400 tracking-normal mt-0.5">Vertical video for WhatsApp Status &amp; Reels</span>
        </span>
      }
      footer={
        phase.kind === "done" ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={async () => {
                const r = await saveFiles([{ blob: phase.blob, name: fileName }], fileName, "Trip video");
                if (r === "downloaded") toast("Video saved ✓");
              }}
              className="py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-extrabold"
            >
              Save
            </button>
            <button type="button" onClick={() => void shareFiles([{ blob: phase.blob, name: fileName }], `${trip.name} — trip video`)} className={primaryBtn}>
              Share
            </button>
          </div>
        ) : phase.kind === "rendering" ? (
          <button type="button" onClick={() => run.current?.abort()} className="w-full py-3 rounded-2xl bg-slate-100 text-slate-700 text-sm font-extrabold">
            Cancel
          </button>
        ) : (
          <button type="button" onClick={() => void make()} disabled={!story} className={primaryBtn}>
            {phase.kind === "error" ? "Try Again" : `Make Video${story ? ` • ${fmtDur(story.duration)}` : ""}`}
          </button>
        )
      }
    >
      {!story ? (
        <p className="text-sm text-slate-500 pb-4">Add stops to the itinerary first — the video follows your route and photos.</p>
      ) : (
        <div className="space-y-3.5 pb-3">
          {phase.kind === "setup" || phase.kind === "error" ? (
            <>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-5 px-5" role="radiogroup" aria-label="What to include">
                {(days.length > 1 ? (["trip", ...days] as const) : days).map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={scope === d}
                    onClick={() => setScope(d)}
                    className={cn("shrink-0 px-3 py-1.5 rounded-xl border text-xs font-bold transition", scope === d ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-slate-200 text-slate-600")}
                  >
                    {d === "trip" ? "Whole trip" : `Day ${d}`}
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span>
                  <span className="block text-xs font-bold text-slate-800">Include photos</span>
                  <span className="block text-[10px] font-medium text-slate-500">{photoCount ? `Up to 3 per stop, favourites first • ${photoCount} in ${scope === "trip" ? "the trip" : `Day ${scope}`}` : "No photos in this part of the trip yet"}</span>
                </span>
                <input type="checkbox" checked={withPhotos} disabled={!photoCount} onChange={(e) => setWithPhotos(e.target.checked)} aria-label="Include photos" className="w-4 h-4 accent-indigo-600" />
              </label>
            </>
          ) : null}

          <div className="flex gap-3.5 items-start">
            <div className="relative shrink-0 rounded-2xl overflow-hidden bg-slate-900 shadow-md" style={{ width: 540 * PREVIEW_SCALE, height: 960 * PREVIEW_SCALE }}>
              {phase.kind === "done" ? (
                <video src={phase.url} controls autoPlay muted loop playsInline className="w-full h-full object-cover" aria-label="Trip video" />
              ) : (
                <canvas ref={preview} width={Math.round(540 * PREVIEW_SCALE * dpr)} height={Math.round(960 * PREVIEW_SCALE * dpr)} className="w-full h-full" aria-label="Video preview" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2 text-xs">
              {phase.kind === "rendering" ? (
                <div className="space-y-2" role="status">
                  <p className="font-extrabold text-slate-900">Making your video…</p>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-indigo-600 rounded-full transition-[width]" style={{ width: `${Math.round((phase.done / Math.max(1, phase.total)) * 100)}%` }} />
                  </div>
                  <p className="text-slate-500 font-semibold tabular-nums">{Math.round((phase.done / Math.max(1, phase.total)) * 100)}% • frame {phase.done} of {phase.total}</p>
                  <p className="text-[11px] text-slate-400 font-medium">Made on this phone — nothing is uploaded.</p>
                </div>
              ) : phase.kind === "done" ? (
                <div className="space-y-1.5">
                  <p className="font-extrabold text-emerald-700">Video ready ✓</p>
                  <p className="text-slate-600 font-semibold">
                    {fmtDur(story.duration)} • {formatBytes(phase.blob.size)} • MP4
                  </p>
                  <p className="text-[11px] text-slate-400 font-medium">1080×1920 — fits WhatsApp Status, Reels and Shorts.</p>
                  <button type="button" onClick={() => setPhase({ kind: "setup" })} className="text-[11px] font-bold text-indigo-600 hover:underline">
                    Make another
                  </button>
                </div>
              ) : (
                <>
                  <p className="font-extrabold text-slate-900">{fmtDur(story.duration)} video</p>
                  <ul className="space-y-1 text-slate-600 font-semibold">
                    <li>📍 {story.totals.stops} stops</li>
                    {story.totals.km > 0 && <li>🚗 {story.totals.km.toLocaleString("en-IN")} km</li>}
                    <li>🖼️ {withPhotos ? story.days.reduce((a, d) => a + d.stops.reduce((b, s) => b + s.photos.length, 0), 0) : 0} photos shown</li>
                  </ul>
                  {!pinned && <p className="text-[11px] text-amber-700 font-semibold">Add map locations to stops to get the drive animation.</p>}
                  {pinned && straight && <p className="text-[11px] text-slate-500 font-medium">{online ? "Some drives are still straight lines — road routes are loading." : "Some drives are straight lines — road routes load when you're online."}</p>}
                  {phase.kind === "error" && (
                    <p role="alert" className="text-[11px] text-rose-700 font-semibold">
                      {phase.message}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}
