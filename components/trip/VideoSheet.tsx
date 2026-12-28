"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clock, soFar } from "@/lib/album";
import { dayDate, fmtWeekdayMonthDay } from "@/lib/dates";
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
import { PaperButton, RoundButton, artFor } from "../paper";
import { Overlay, useEscape } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";
import { useOverlayStatusIcons } from "../ui/statusIcons";
import { toast } from "../ui/Toast";
import { useOverPage } from "./info/rows";
import { many } from "./photos/AlbumStatus";
import { useTripData } from "./TripContext";
import "./photos/photos.css";

/**
 * The trip video, full screen: it plays at once. A tap pauses it, and then, in the space it makes under itself, there
 * is the part of the trip to show, photos or not, and "Make the video", which the phone turns into an MP4 to share on
 * WhatsApp, in Reels, or to save.
 */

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
  const run = useRef<AbortController | null>(null);

  const story = useMemo(() => (days.length ? buildStory(scope === "sofar" && part ? part : trip, photos, { scope: scope === "sofar" ? "trip" : scope, photos: withPhotos, userId: user.id }) : null), [trip, part, photos, scope, withPhotos, user.id, days.length]);
  const photoCount = useMemo(() => photos.filter((p) => p.day !== null && (typeof scope === "number" ? p.day === scope : days.includes(p.day))).length, [photos, scope, days]);
  const straight = story?.days.some((d) => !d.roads && d.stops.filter((s) => s.coords).length > 1) ?? false;
  const pinned = story?.days.some((d) => d.stops.some((s) => s.coords)) ?? false;

  // The trip's own drawing, behind the first and the last card
  const cover = artFor(trip);
  // decode the photos the story shows
  useEffect(() => {
    if (!story) return;
    let alive = true;
    void loadImages(story, (k) => repo().getBlob(k), cover).then((m) => alive && setImages(m));
    return () => {
      alive = false;
    };
  }, [story, cover]);

  // ---------- The room there is: the video fills it, and shrinks to what the controls under it leave
  const box = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, panel: 0 });
  const measure = useCallback(() => {
    const r = room.current;
    if (r) setSize((was) => {
      const next = { w: r.clientWidth, h: r.clientHeight, panel: panel.current?.offsetHeight ?? 0 };
      return was.w === next.w && was.h === next.h && was.panel === next.panel ? was : next;
    });
  }, []);
  useLayoutEffect(measure);
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);
  const h = Math.max(0, Math.round(Math.min(size.h, (size.w * 16) / 9)));
  const w = Math.round((h * 9) / 16);
  // Drawn as sharp as the video itself will be, and no sharper than the screen
  const cw = Math.min(720, Math.round(w * (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1)));

  // ---------- Playing
  const t = useRef(0);
  const bar = useRef<HTMLElement>(null);
  const [playing, setPlaying] = useState(true);
  /** The second the controls show; the frames themselves don't wait for React */
  const [at, setAt] = useState(0);
  const film = useMemo(() => (story ? new VideoRenderer(story, images, appFont(), { mark: !pro }) : null), [story, images, pro]);
  const length = story?.duration ?? 0;
  const draw = useCallback(() => {
    const canvas = preview.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas?.width || !ctx || !film) return;
    // Standing at the very start there is only an empty screen: show the title
    film.draw(ctx, Math.min(t.current || 1.4, length - 0.001), canvas.width / 540);
    if (bar.current) bar.current.style.transform = `scaleX(${length ? t.current / length : 0})`;
  }, [film, length]);
  const [fonts, setFonts] = useState(false);
  useEffect(() => {
    let alive = true;
    void fontsReady(appFont()).then(() => alive && setFonts(true));
    return () => {
      alive = false;
    };
  }, []);
  const running = playing && phase.kind === "setup" && !!film && fonts;
  useEffect(() => {
    if (phase.kind !== "setup" && phase.kind !== "error") return;
    if (!running) return draw();
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      // Coming back to the app after a while goes on from where it was
      t.current += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (t.current >= length) {
        t.current = length;
        draw();
        setAt(length);
        setPlaying(false);
        return;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, draw, length, phase.kind, cw]);
  const over = at >= length - 0.05;
  function toggle() {
    if (phase.kind === "rendering") return;
    if (phase.kind === "done") {
      const v = clip.current;
      if (v) void (v.paused ? v.play() : v.pause());
      return;
    }
    if (!playing && over) t.current = 0;
    setAt(t.current);
    setPlaying(!playing);
  }
  function seek(to: number) {
    t.current = to;
    setAt(to);
    draw();
  }
  /** Another part of the trip, or with and without photos: from the start again */
  function restart(change: () => void) {
    change();
    t.current = 0;
    setAt(0);
    setPhase({ kind: "setup" });
  }
  const clip = useRef<HTMLVideoElement>(null);

  useOverPage(box);
  // The button just used often goes with its step ("Make the video", "Stop"): focus stays in the player
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) box.current?.focus({ preventScroll: true });
  }, [phase.kind, playing]);
  useOverlayStatusIcons("light");
  const close = () => {
    run.current?.abort();
    onClose();
  };
  useEscape(true, close);

  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => () => (phase.kind === "done" ? URL.revokeObjectURL(phase.url) : undefined), [phase]);

  async function make() {
    if (!story) return;
    const ctrl = new AbortController();
    run.current = ctrl;
    const total = Math.ceil(story.duration * 30);
    setPlaying(false);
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
  const pct = phase.kind === "rendering" ? Math.round((phase.done / Math.max(1, phase.total)) * 100) : 0;
  const shownPhotos = story && withPhotos ? story.days.reduce((a, d) => a + d.stops.reduce((b, s) => b + s.photos.length, 0), 0) : 0;
  const parts: { key: Scope; label: string }[] = [
    ...(part ? [{ key: "sofar" as const, label: "So far" }] : []),
    ...(days.length > 1 ? [{ key: "trip" as const, label: "Whole trip" }] : []),
    ...days.map((d) => ({ key: d, label: fmtWeekdayMonthDay(dayDate(trip, d)) })),
  ];

  // Paused: the video keeps its shape in what the controls leave of the room
  const open = !story || !playing || phase.kind !== "setup";
  const left = Math.max(120, size.h - size.panel - 10);
  const k = open && size.panel && h ? Math.min(1, left / h) : 1;
  const shift = open && size.panel ? (left - size.h) / 2 : 0;
  const paused = open && !!story && (phase.kind === "setup" || phase.kind === "error");

  return (
    <Overlay>
      <div ref={box} role="dialog" aria-modal="true" aria-label="Trip video" tabIndex={-1} className="ph-player bg-obsidian outline-none">
        <header>
          <p>Your trip video</p>
          <RoundButton label="Close" icon="x" onClick={close} />
        </header>
        <div ref={room} className="ph-room">
          {story && h > 0 && (
            <div className="ph-stage" style={{ width: w, height: h, transform: `translate(-50%, -50%) translateY(${shift}px) scale(${k})` }}>
              {phase.kind === "done" ? (
                <video ref={clip} src={phase.url} autoPlay muted loop playsInline aria-label="Your video" />
              ) : (
                <canvas ref={preview} width={cw} height={Math.round((cw * 16) / 9)} role="img" aria-label="The trip, stop by stop" />
              )}
              {phase.kind !== "rendering" && (
                <button type="button" onClick={toggle} aria-label={phase.kind === "done" ? "Pause or play the video" : playing ? "Pause" : over ? "Play again" : "Play"} className="ph-tap">
                  {paused && !over && (
                    <i>
                      <PlayMark />
                    </i>
                  )}
                </button>
              )}
            </div>
          )}
          {open && (
            <div ref={panel} className={cn("ph-panel", !story && "ph-panel-only")}>
              {!story ? (
                <p className="ph-hint">Add stops to the plan first. The video follows your route and your photos.</p>
              ) : phase.kind === "rendering" ? (
                <>
                  <div role="status" className="ph-made">
                    <b>Making your video, {pct}%</b>
                    <span className="ph-bar" aria-hidden>
                      <i style={{ transform: `scaleX(${pct / 100})` }} />
                    </span>
                    <p className="ph-hint">It is made on this phone. Nothing is uploaded.</p>
                  </div>
                  <PaperButton onClick={() => run.current?.abort()} className="in-full">
                    Stop
                  </PaperButton>
                </>
              ) : phase.kind === "done" ? (
                <>
                  <div role="status" className="ph-made">
                    <b>Your video is ready</b>
                    <p className="ph-hint">
                      {clock(story.duration)}, {formatBytes(phase.blob.size)}, {pro ? "1080 by 1920" : "720 by 1280"}
                    </p>
                  </div>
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
                  <div className="ph-links">
                    <button type="button" onClick={() => restart(() => setPlaying(false))}>
                      Make another
                    </button>
                    {!pro && (
                      <button type="button" onClick={() => openUnlock(trip.id, "video_hd")}>
                        Full HD, no Orbit mark
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="ph-seek">
                    <button type="button" onClick={toggle} aria-label={over ? "Play again" : "Play"}>
                      <PlayMark />
                    </button>
                    <span>{clock(at)}</span>
                    <input type="range" min={0} max={length} step={0.05} value={Math.min(at, length)} onChange={(e) => seek(+e.target.value)} aria-label="Position in the video" aria-valuetext={`${clock(at)} of ${clock(length)}`} />
                    <span>{clock(length)}</span>
                  </div>
                  <div className="ph-parts">
                    <div role="radiogroup" aria-label="Part of the trip">
                      {parts.map((p) => (
                        <button key={p.key} type="button" role="radio" aria-checked={scope === p.key} onClick={(e) => {
                            // Out from under the faded edge
                            const row = e.currentTarget.parentElement!;
                            row.scrollTo({ left: e.currentTarget.offsetLeft - row.offsetLeft - (row.clientWidth - e.currentTarget.offsetWidth) / 2, behavior: reducedMotion() ? "auto" : "smooth" });
                            restart(() => setScope(p.key));
                          }}>
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <button type="button" aria-pressed={withPhotos && photoCount > 0} disabled={!photoCount} onClick={() => restart(() => setWithPhotos((v) => !v))}>
                      Photos {withPhotos && photoCount > 0 ? "on" : "off"}
                    </button>
                  </div>
                  {phase.kind === "error" && (
                    <p role="alert" className="ph-hint ph-fail">
                      {phase.message}
                    </p>
                  )}
                  <PaperButton tone="gold" icon="video" onClick={() => void make()} className="in-full">
                    {phase.kind === "error" ? "Try again" : "Make the video"}
                  </PaperButton>
                  <p className="ph-hint">
                    {!pinned
                      ? "Put your stops on the map to see the drive between them."
                      : straight && !online
                        ? "Some drives are straight lines. Their roads load when you're online."
                        : `${many(story.totals.stops, "stop")}${story.totals.km > 0 ? `, ${fmtWhole(story.totals.km, unit)}` : ""}, ${many(shownPhotos, "photo")}. Upright, ready for Status and Reels`}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
        {!open && (
          <div className="ph-line" aria-hidden>
            <i ref={bar} />
          </div>
        )}
      </div>
    </Overlay>
  );
}

function PlayMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 4l14 8-14 8z" />
    </svg>
  );
}
