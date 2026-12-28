"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clock, soFar } from "@/lib/album";
import { fmtWeekdayMonthDay, dayDate, tripPhase } from "@/lib/dates";
import { useOnline } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { saveFiles, shareFiles } from "@/lib/native";
import { repo } from "@/lib/repo";
import { track } from "@/lib/analytics";
import { openUnlock } from "@/lib/paywall";
import { tripHasPro } from "@/lib/plans";
import { VideoRenderer } from "@/lib/video/draw";
import { appFont, encodeVideo, fontsReady, loadImages } from "@/lib/video/encode";
import { buildStory, videoDays } from "@/lib/video/story";
import { fmtWhole } from "@/lib/units";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { PaperButton } from "../paper";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { SheetTitle } from "./info/rows";
import { many } from "./photos/AlbumStatus";
import { useTripData } from "./TripContext";
import "./photos/photos.css";

/**
 * Trip video: it plays at once. Pick what has happened so far, the whole trip or one day, with or without photos;
 * then the phone makes an MP4 to share on WhatsApp, in Reels, or to save.
 */

/** The video is drawn 540 by 960; the preview takes about half the height of the screen */
const previewHeight = () => Math.round(Math.max(250, Math.min(460, (typeof window === "undefined" ? 700 : window.innerHeight) * 0.44)));

/** "sofar": only the stops ticked off, while the trip is on */
type Scope = "sofar" | "trip" | number;

type Phase = { kind: "setup" } | { kind: "rendering"; done: number; total: number } | { kind: "done"; url: string; blob: Blob } | { kind: "error"; message: string };

export function VideoSheet({ onClose, initialDay }: { onClose: () => void; initialDay?: number | null }) {
  const { trip, photos, user } = useTripData();
  const unit = useDistanceUnit();
  const online = useOnline();
  // Free trips: 720p with "Made with Orbit"; a Trip Pass or Pro gives 1080p without it (lib/plans.ts)
  const pro = tripHasPro(trip);
  const days = useMemo(() => videoDays(trip), [trip]);
  // Worked out once: a stop ticked off meanwhile doesn't change the film while it plays
  const [part] = useState(() => soFar(trip, new Date()));
  const [scope, setScope] = useState<Scope>(() => (initialDay && days.includes(initialDay) ? initialDay : part ? "sofar" : days.length > 1 ? "trip" : (days[0] ?? "trip")));
  const [withPhotos, setWithPhotos] = useState(true);
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const [images, setImages] = useState<Map<string, ImageBitmap>>(new Map());
  const preview = useRef<HTMLCanvasElement>(null);
  const [height] = useState(previewHeight);
  const scale = height / 960;
  const run = useRef<AbortController | null>(null);

  const story = useMemo(() => (days.length ? buildStory(scope === "sofar" && part ? part : trip, photos, { scope: scope === "sofar" ? "trip" : scope, photos: withPhotos, userId: user.id }) : null), [trip, part, photos, scope, withPhotos, user.id, days.length]);
  const photoCount = useMemo(() => photos.filter((p) => p.day !== null && (typeof scope === "number" ? p.day === scope : days.includes(p.day))).length, [photos, scope, days]);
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
    const r = new VideoRenderer(story, images, font, { mark: !pro });
    let raf = 0;
    let start = 0;
    let alive = true;
    void fontsReady(font).then(() => {
      const tick = (now: number) => {
        if (!alive) return;
        if (!start) start = now;
        const t = ((now - start) / 1000) % (story.duration + 0.8);
        r.draw(ctx, Math.min(t, story.duration - 0.001), scale * (window.devicePixelRatio || 1));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [story, images, phase.kind, pro, scale]);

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
        hd: pro,
        mark: !pro,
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
      track("video_made", { hd: pro, scope: typeof scope === "number" ? "day" : "trip" });
      setPhase({ kind: "done", url: URL.createObjectURL(blob), blob });
    } catch (e) {
      if ((e as Error).name === "AbortError") return setPhase({ kind: "setup" });
      setPhase({ kind: "error", message: (e as Error).message || "Couldn't make the video" });
    }
  }

  const fileName = `orbit-${trip.name.replace(/[^\w]+/g, "-").toLowerCase()}-${typeof scope === "number" ? `day${scope}` : "trip"}.mp4`;
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;

  const w = Math.round(540 * scale);
  const pct = phase.kind === "rendering" ? Math.round((phase.done / Math.max(1, phase.total)) * 100) : 0;
  const shownPhotos = story && withPhotos ? story.days.reduce((a, d) => a + d.stops.reduce((b, s) => b + s.photos.length, 0), 0) : 0;
  const over = tripPhase(trip, new Date()).phase === "done";
  const parts: { key: Scope; label: string }[] = [
    ...(part ? [{ key: "sofar" as const, label: "So far" }] : []),
    ...(days.length > 1 ? [{ key: "trip" as const, label: "Whole trip" }] : []),
    ...days.map((d) => ({ key: d, label: fmtWeekdayMonthDay(dayDate(trip, d)) })),
  ];

  return (
    <Sheet
      open
      onClose={() => {
        run.current?.abort();
        onClose();
      }}
      title={<SheetTitle sub="Upright, ready for Status and Reels">Your trip video</SheetTitle>}
      footer={
        !story ? undefined : phase.kind === "done" ? (
          <div className="pp-acts">
            <PaperButton tone="gold" icon="share" onClick={() => void shareFiles([{ blob: phase.blob, name: fileName }], `${trip.name}: the trip video`)}>
              Share
            </PaperButton>
            <PaperButton
              icon="download"
              onClick={async () => {
                const r = await saveFiles([{ blob: phase.blob, name: fileName }], fileName, "Trip video");
                if (r === "downloaded") toast("Video saved");
              }}
            >
              Save
            </PaperButton>
          </div>
        ) : phase.kind === "rendering" ? (
          <PaperButton onClick={() => run.current?.abort()} className="in-full">
            Stop
          </PaperButton>
        ) : (
          <PaperButton tone="gold" icon="video" onClick={() => void make()} className="in-full">
            {phase.kind === "error" ? "Try again" : "Make the video to share"}
          </PaperButton>
        )
      }
    >
      {!story ? (
        <p className="in-p pb-4">Add stops to the plan first. The video follows your route and your photos.</p>
      ) : (
        <div className="ph-video">
          <div className="ph-stage" style={{ width: w, height }}>
            {phase.kind === "done" ? (
              <video src={phase.url} controls autoPlay muted loop playsInline className="w-full h-full object-cover" aria-label="Trip video" />
            ) : (
              <canvas ref={preview} width={Math.round(540 * scale * dpr)} height={Math.round(960 * scale * dpr)} className="w-full h-full" role="img" aria-label="The video, playing" />
            )}
          </div>
          {phase.kind === "rendering" ? (
            <div role="status" className="ph-making">
              <b>Making your video, {pct}%</b>
              <span className="ph-bar" aria-hidden>
                <i style={{ transform: `scaleX(${pct / 100})` }} />
              </span>
              <p className="in-p">It is made on this phone. Nothing is uploaded.</p>
            </div>
          ) : phase.kind === "done" ? (
            <div className="ph-making">
              <b>Your video is ready</b>
              <p className="in-p">
                {clock(story.duration)}, {formatBytes(phase.blob.size)}, {pro ? "1080 by 1920" : "720 by 1280"}
              </p>
              <div className="flex flex-wrap justify-center">
                {!pro && (
                  <button type="button" onClick={() => openUnlock(trip.id, "video_hd")} className="ph-link">
                    Full HD without the Orbit mark
                  </button>
                )}
                <button type="button" onClick={() => setPhase({ kind: "setup" })} className="ph-link">
                  Make another
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="ph-facts">
                <Icon name="pin" className="w-4 h-4" strokeWidth={1.9} />
                {many(story.totals.stops, "stop")}
                {story.totals.km > 0 && (
                  <>
                    <Icon name="car" className="w-4 h-4" strokeWidth={1.9} />
                    {fmtWhole(story.totals.km, unit)}
                  </>
                )}
                <Icon name="image" className="w-4 h-4" strokeWidth={1.9} />
                {many(shownPhotos, "photo")}
                <Icon name="clock" className="w-4 h-4" strokeWidth={1.9} />
                {clock(story.duration)}
              </p>
              <div className="ph-parts">
                <div className="ph-days" role="radiogroup" aria-label="Part of the trip">
                  {parts.map((p) => (
                    <button key={p.key} type="button" role="radio" aria-checked={scope === p.key} onClick={() => setScope(p.key)}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" role="switch" aria-checked={withPhotos && photoCount > 0} disabled={!photoCount} onClick={() => setWithPhotos((v) => !v)} className="in-row in-switch pp-card">
                <span>
                  <b>Photos</b>
                  <small>{photoCount ? "Up to 3 at each stop, the most loved first" : over ? "No photos in this part of the trip" : "No photos in this part of the trip yet"}</small>
                </span>
                <i aria-hidden />
              </button>
              {!pinned && <p className="in-p text-center">Put your stops on the map to see the drive between them.</p>}
              {pinned && straight && <p className="in-p text-center">{online ? "Some drives are straight lines while their roads load." : "Some drives are straight lines. Their roads load when you're online."}</p>}
              {phase.kind === "error" && (
                <p role="alert" className="in-err text-center font-semibold">
                  {phase.message}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
