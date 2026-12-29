"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { clock, soFar } from "@/lib/album";
import { dayDate, fmtWeekdayMonthDay } from "@/lib/dates";
import { useOnline } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { saveFilesOneByOne, shareFiles } from "@/lib/native";
import { usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import { track } from "@/lib/analytics";
import { openUnlock } from "@/lib/paywall";
import { tripHasPro } from "@/lib/plans";
import { COVER_KEY, VideoRenderer } from "@/lib/video/draw";
import { VideoUnsupportedError, appFont, canMakeVideo, encodeVideo, fontsReady, loadCover, loadPhoto, storyPhotos } from "@/lib/video/encode";
import { buildStory, videoDays } from "@/lib/video/story";
import { fmtDistance } from "@/lib/units";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { PaperButton, RoundButton, artFor } from "../paper";
import { Overlay, useEscape } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";
import { useOverlayStatusIcons } from "../ui/statusIcons";
import { confirmAction } from "../ui/Confirm";
import { toast, toastError } from "../ui/Toast";
import { useOverPage } from "./info/rows";
import { many } from "./photos/AlbumStatus";
import { useTripData } from "./TripContext";
import "./photos/photos.css";

/**
 * The trip video, full screen: it plays at once. A tap pauses it, and then, in the space it makes under itself, there
 * is the part of the trip to show, photos or not, and "Make the video", which the phone turns into an MP4 to share on
 * WhatsApp, in Reels, or to save.
 */

/** "sofar": only the stops ticked off and the days with photos, while the trip is on */
type Scope = "sofar" | "trip" | number;

type Phase = { kind: "setup" } | { kind: "rendering"; done: number; total: number } | { kind: "done"; url: string; blob: Blob; kept: boolean } | { kind: "error"; message: string };

export function VideoSheet({ onClose, initialDay }: { onClose: () => void; initialDay?: number | null }) {
  const { trip, photos, user } = useTripData();
  const unit = useDistanceUnit();
  const online = useOnline();
  // Free trips: 720p with "Made with Orbit"; a Trip Pass or Pro gives 1080p without it (lib/plans.ts)
  const pro = tripHasPro(trip);
  const [en] = usePlanEnglish(trip);
  const days = useMemo(() => videoDays(trip, photos), [trip, photos]);
  // Worked out once: a stop ticked off meanwhile doesn't change the film while it plays
  const [part] = useState(() => soFar(trip, new Date(), photos));
  const [scope, setScope] = useState<Scope>(() => (initialDay && days.includes(initialDay) ? initialDay : part ? "sofar" : days.length > 1 ? "trip" : (days[0] ?? "trip")));
  const [withPhotos, setWithPhotos] = useState(true);
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const preview = useRef<HTMLCanvasElement>(null);
  const run = useRef<AbortController | null>(null);

  // ---------- The photos: opened once each, whichever part is shown. One that can't be had is left out of the film.
  const [images, setImages] = useState<Map<string, ImageBitmap>>(new Map());
  const full = useRef(new Set<string>());
  const [opened, setOpened] = useState(0);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const have = useMemo(() => photos.filter((p) => !gone.has(p.blobKey)), [photos, gone]);

  const story = useMemo(
    () => (days.length ? buildStory(scope === "sofar" && part ? part : trip, have, { scope: scope === "sofar" ? "trip" : scope, photos: withPhotos, userId: user.id, plan: trip, en }) : null),
    [trip, part, have, scope, withPhotos, user.id, days.length, en],
  );
  const inScope = (p: { day: number | null }) => p.day !== null && (typeof scope === "number" ? p.day === scope : days.includes(p.day));
  const photoCount = useMemo(() => photos.filter(inScope).length, [photos, scope, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = withPhotos ? photos.filter((p) => gone.has(p.blobKey) && inScope(p)).length : 0;

  // The trip's own drawing, behind the first and the last card
  const cover = artFor(trip);
  useEffect(() => {
    let alive = true;
    if (cover) void loadCover(cover).then((img) => alive && img && setImages((was) => new Map(was).set(COVER_KEY, img)));
    return () => {
      alive = false;
    };
  }, [cover]);
  const wanted = useMemo(() => (story ? storyPhotos(story) : []), [story]);
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const photo of wanted) {
      const { key } = photo;
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      const put = (img: ImageBitmap) => setImages((was) => new Map(was).set(key, img));
      void loadPhoto(photo, (k) => repo().getBlob(k), (small) => !full.current.has(key) && put(small)).then((img) => {
        if (img) {
          full.current.add(key);
          put(img);
          setOpened(full.current.size);
        } else {
          asked.current.delete(key);
          setGone((was) => new Set(was).add(key));
        }
      });
    }
  }, [wanted]);
  // Back online, the ones that were left out are tried again
  useEffect(() => {
    if (online) setGone((was) => (was.size ? new Set() : was));
  }, [online]);
  const toOpen = wanted.filter((p) => !full.current.has(p.key)).length;
  /** Every photo of the film is there: it can be made */
  const ready = opened >= 0 && toOpen === 0;
  // Told before anyone taps, and not after
  const [able, setAble] = useState(true);
  useEffect(() => {
    let alive = true;
    void canMakeVideo(pro).then((ok) => alive && setAble(ok));
    return () => {
      alive = false;
    };
  }, [pro]);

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
  /** A film nobody saved or shared yet is asked about before it goes: making it again takes a while */
  const letGo = async () =>
    phase.kind !== "done" || phase.kept || (await confirmAction({ title: "Leave without saving?", message: "Your video isn't saved yet. If you leave now, it has to be made again.", confirmLabel: "Leave", danger: true }));
  const close = async () => {
    if (!(await letGo())) return;
    run.current?.abort();
    onClose();
  };
  useEscape(true, () => void close());

  useEffect(() => () => run.current?.abort(), []);
  const made = phase.kind === "done" ? phase.url : null;
  useEffect(() => () => (made ? URL.revokeObjectURL(made) : undefined), [made]);

  async function make() {
    if (!story || !ready) return;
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
      setPhase({ kind: "done", url: URL.createObjectURL(blob), blob, kept: false });
    } catch (e) {
      if ((e as Error).name === "AbortError") return setPhase({ kind: "setup" });
      if (e instanceof VideoUnsupportedError) {
        setAble(false);
        return setPhase({ kind: "setup" });
      }
      setPhase({ kind: "error", message: (e as Error).message.startsWith("The video") ? (e as Error).message : "The video couldn't be made. Free some space or close other apps, then try again." });
    }
  }

  const fileName = `orbit-${trip.name.trim().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "video"}-${typeof scope === "number" ? `day${scope}` : "trip"}.mp4`;
  /** Saves or shares the finished film, and says so when that didn't work */
  async function keep(how: "save" | "share") {
    if (phase.kind !== "done") return;
    const file = { blob: phase.blob, name: fileName };
    const r = how === "share" ? await shareFiles([file], `${trip.name}: the trip video`) : (await saveFilesOneByOne([{ load: async () => file }], fileName, "Trip video")).result;
    if (r === "failed") return toastError(how === "share" ? "The video couldn't be shared. Your phone may be low on space." : "The video couldn't be saved. Your phone may be low on space.");
    if (r === "cancelled" || r === "stopped") return;
    setPhase((was) => (was.kind === "done" ? { ...was, kept: true } : was));
    if (r === "saved") toast("Video saved to your gallery");
    else if (r === "downloaded") toast("Video saved");
  }
  const pct = phase.kind === "rendering" ? Math.round((phase.done / Math.max(1, phase.total)) * 100) : 0;
  const parts: { key: Scope; label: string }[] = [
    ...(part ? [{ key: "sofar" as const, label: "So far" }] : []),
    ...(days.length > 1 ? [{ key: "trip" as const, label: "Whole trip" }] : []),
    ...days.map((d) => ({ key: d, label: fmtWeekdayMonthDay(dayDate(trip, d)) })),
  ];

  // What is in the film, and what isn't
  const { totals } = story ?? { totals: null };
  const about = !totals
    ? ""
    : missing > 0 && ready
      ? `${missing === 1 ? "1 photo isn't" : `${missing} photos aren't`} on this phone yet, so the video goes without ${missing === 1 ? "it" : "them"}.`
      : totals.estimated && !online
        ? "Some drives are straight lines. Their roads load when you're online."
        : [
          totals.stops ? many(totals.stops, "stop") : many(totals.days, "day"),
          totals.km >= 1 ? fmtDistance(totals.km, totals.estimated, unit) : "",
          totals.photos ? many(totals.photos, "photo") : "",
        ]
          .filter(Boolean)
          .join(", ") + (totals.stops < totals.planned ? `. ${totals.planned - totals.stops === 1 ? "1 stop isn't" : `${totals.planned - totals.stops} stops aren't`} on the map yet, so the drive leaves ${totals.planned - totals.stops === 1 ? "it" : "them"} out.` : able === false ? "" : ". Upright, ready for Status and Reels");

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
          <RoundButton label="Close" icon="x" onClick={() => void close()} />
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
                    <PaperButton tone="gold" icon="share" onClick={() => void keep("share")}>
                      Share
                    </PaperButton>
                    <PaperButton icon="download" onClick={() => void keep("save")}>
                      Save
                    </PaperButton>
                  </div>
                  <div className="ph-links">
                    <button type="button" onClick={async () => (await letGo()) && restart(() => setPlaying(false))}>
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
                  {able ? (
                    <PaperButton tone="gold" icon="video" disabled={!ready} onClick={() => void make()} className="in-full">
                      {!ready ? "Getting your photos ready" : phase.kind === "error" ? "Try again" : "Make the video"}
                    </PaperButton>
                  ) : (
                    <p className="ph-hint ph-cant">This phone can&apos;t make a video to share. You can watch it here.</p>
                  )}
                  <p className="ph-hint">{about}</p>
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
