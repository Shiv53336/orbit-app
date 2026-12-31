"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { FIRST_ART, FIRST_STEP, FULL_DAY, HURRY, LAPPED, LIGHT, MARK_AT_REST, MARK_NEARLY, MORNING, NIGHT_ART, REST_AFTER, SHARPEST, STROLL, WORDS, WORLD_ART, artFit, markLeft, nightCopy, openingAfter, paceAfter, paintWorld, sharpnessAfter, strideFor, turnMark, walkOn, worldView, type ArtFit, type Sharpness, type WorldArt } from "@/lib/littleWorld";
import { splashTurn } from "@/lib/splashTurn";

export interface LittleWorldHandle {
  /** A tap during the opening: straight to the sunrise, or to the morning when its pictures are not in. onLight and onWords follow as it gets light */
  skip: () => void;
  /** The friends walk briskly on, as the welcome gives way to sign-in */
  hurry: () => void;
  /** Spin it by hand: a finger's move across, in px, then its let-go */
  drag: (dx: number, ms: number) => void;
  drop: () => void;
}

/**
 * The mark turns on this long for its pictures on a slow connection, in ms. Then there is no opening: the words come in
 * over the morning sky of the styles, and the finished picture joins them once it is all there.
 */
const WAIT_AT_MOST = 3500;

/** Screens that show 90 or 120 pictures a second get every second one once it is day: a stroll needs no more, and the battery lasts. In ms */
const SOONEST = 12;

/** The big pictures of a phone with little memory (in GB, as the browser tells it) are unpacked for this sharpness at most */
const LITTLE_MEMORY = 4;
const SHARP_ENOUGH = 1.5;

type Picture = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

async function fetched(src: string, first: boolean): Promise<Blob | null> {
  try {
    const r = await fetch(src, first ? undefined : { priority: "low" });
    return r.ok ? await r.blob() : null;
  } catch {
    return null; // the plain way, below
  }
}

/** A picture ready to be drawn, only as much of it and as large as `fit` says: unpacked away from the drawing, which stood still while it did that itself */
async function unpacked(src: string, file: Blob | null, fit?: ArtFit): Promise<Picture> {
  if (file && typeof createImageBitmap === "function") {
    try {
      return await (fit ? createImageBitmap(file, ...fit.cut, { resizeWidth: fit.w, resizeHeight: fit.h, resizeQuality: "high" }) : createImageBitmap(file));
    } catch {
      // the plain way, below
    }
  }
  const img = new Image();
  img.src = src;
  await img.decode();
  if (!fit) return img;
  const part = document.createElement("canvas");
  part.width = fit.w;
  part.height = fit.h;
  const c = part.getContext("2d");
  if (!c) throw new Error("no canvas");
  c.imageSmoothingQuality = "high";
  c.drawImage(img, ...fit.cut, 0, 0, fit.w, fit.h);
  return part;
}

/** Let its memory go now, not whenever the browser gets to it */
function close(img?: Picture) {
  if (!img) return;
  if ("close" in img) img.close();
  else if (img instanceof HTMLCanvasElement) img.width = 0;
}

/**
 * The painted world with four friends walking round it, on one canvas (the drawing itself: lib/littleWorld.ts). It runs its
 * own opening, from the Orbit mark at night to the day, and says when it is light and when the words can come in.
 *
 * With nobody touching it for a while it comes gently to rest and is not drawn any more, until the next touch.
 *
 *   still  "reduce motion" is on: one picture of the day, drawn again only when something changes
 */
export function LittleWorld({ ref, start, wide, still, onLight, onWords }: { ref?: Ref<LittleWorldHandle>; start: number; wide: boolean; still: boolean; onLight: () => void; onWords: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ wide, still, onLight, onWords });
  const eng = useRef({ turn: start, speed: 0, rush: 0, held: false, facing: 1 as 1 | -1, skip: false });
  /** Draw again: on from where it was, or one frame when it stands still */
  const redraw = useRef<() => void>(() => {});
  /** Somebody is there: it moves on, or sets off again */
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    now.current = { wide, still, onLight, onWords };
    redraw.current();
  });

  useImperativeHandle(ref, () => ({
    skip: () => {
      eng.current.skip = true;
    },
    hurry: () => {
      if (now.current.still) return;
      eng.current.rush = 0.8;
      wake.current();
    },
    drag: (dx, ms) => {
      const e = eng.current;
      const r = worldView(canvas.current?.clientWidth || 1, canvas.current?.clientHeight || 1, now.current.wide).r || 1;
      const by = (dx / r) * 57.3;
      e.held = true;
      e.turn += by;
      e.speed = e.speed * 0.7 - (by / Math.max(0.008, ms / 1000)) * 0.3;
      wake.current();
    },
    drop: () => {
      const e = eng.current;
      wake.current();
      e.held = false;
      e.speed = Math.max(-160, Math.min(160, e.speed));
    },
  }), []);

  // Before the first frame: the mark of the starting screen has just gone, and this one stands in the same place
  useLayoutEffect(() => {
    const el = canvas.current;
    const c = el?.getContext("2d");
    const told = { light: false, words: false };
    const tell = (opening: number) => {
      if (!told.light && opening >= LIGHT) {
        told.light = true;
        now.current.onLight();
      }
      if (!told.words && opening >= WORDS) {
        told.words = true;
        now.current.onWords();
      }
    };
    if (!el || !c) return tell(FULL_DAY); // no canvas: the sky in the styles stands in
    const e = eng.current;
    const art: Partial<Record<WorldArt, Picture>> = {};
    let friendsNight: HTMLCanvasElement | null = null;
    let gone = false;
    let raf = 0;
    /** When it was last touched, in ms, and how fast everything goes: 1, or less on the way to its rest */
    let touched = performance.now();
    let pace = 1;
    /** Where the opening is, in seconds: it follows the clock, but stands at HOLD until the pictures are in */
    let opening = 0;
    const needed = now.current.still ? WORLD_ART.filter((a) => !NIGHT_ART.includes(a)) : WORLD_ART;
    const awaited = new Set<WorldArt>(FIRST_ART.filter((a) => needed.includes(a)));
    const bringIn = (name: WorldArt, img: Picture) => {
      if (gone) return close(img);
      if (opening >= MORNING && NIGHT_ART.includes(name)) close(img); // too late to be of use
      else art[name] = img;
      if (awaited.delete(name) && !awaited.size) touched = performance.now();
      redraw.current();
    };
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const crisp = Math.min(memory <= LITTLE_MEMORY ? SHARP_ENOUGH : SHARPEST, window.devicePixelRatio || 1);
    // The window can grow to the whole screen
    const screenW = Math.max(window.innerWidth, window.screen.width);
    const screenH = Math.max(window.innerHeight, window.screen.height);
    // One that can't be had is left out. The world without its ground or its friends is no picture: the sky stands in
    const load = async (name: WorldArt, file: Blob | null) => {
      if (gone) return;
      try {
        bringIn(name, await unpacked(`/welcome/${name}.webp`, file, artFit(name, screenW, screenH, crisp)));
      } catch {
        // left out
      }
    };
    const get = (name: WorldArt) => fetched(`/welcome/${name}.webp`, awaited.has(name));
    // Fetched side by side but unpacked one at a time, since each is whole for a moment then. The four it opens with first, as they come in
    let queue: Promise<unknown> = Promise.resolve();
    const inTurn = (name: WorldArt) => get(name).then((file) => (queue = queue.then(() => load(name, file))));
    const opens = Promise.all([...awaited].map(inTurn));
    for (const name of needed.filter((a) => !awaited.has(a))) void get(name).then((file) => opens.then(() => (queue = queue.then(() => load(name, file)))));
    /** The opening was let go: no picture until it is whole, then it fades in as the day (app/globals.css) */
    let missed = false;
    const hide = (yes: boolean) => void (yes ? (el.dataset.away = "") : delete el.dataset.away);
    if (now.current.still) hide(true);

    let steps: number[] = FIRST_STEP;
    let was = e.turn;
    let last = 0;
    let waited = 0;
    let shown = 0;
    let mark = MARK_AT_REST;
    /** How far round the mark was when it came over from the starting screen */
    let came: number | null = null;
    let quality: Sharpness = { sharp: Math.min(SHARPEST, window.devicePixelRatio || 1), late: 0 };
    /** Its own clock, for what moves by itself, in seconds: it slows down with the rest */
    let clock = 0;
    /** The next frame comes after the very first with all its pictures, which takes long everywhere */
    let first = false;
    let whole = false;

    /** Nobody has touched it for a while */
    const alone = (t: number) => !e.held && !e.rush && t - touched > REST_AFTER * 1000;
    const paint = (t: number) => {
      const n = now.current;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      const gap = last ? t - last : 0;
      last = t;
      // The opening goes by the time that has passed, so a slow phone sees fewer frames of it and not a longer one. After a
      // pause, such as another app (see onShow) or its pictures just in, it goes on from where it was
      const passed = Math.min(first ? 0.12 : 0.5, gap / 1000);
      const judged = whole && !first;
      first = false;
      clock = clock ? clock + passed * pace : t / 1000;
      pace = paceAfter(pace, passed, alone(t));
      waited += Math.min(gap, 500);
      const ready = !awaited.size;
      if (!ready && (n.still || missed || e.skip || waited > WAIT_AT_MOST)) {
        missed = true;
        hide(true);
        return tell(FULL_DAY);
      }
      if (ready && !whole) first = whole = true;
      if (missed) hide(false);
      if (ready) shown += passed;
      if (n.still || missed) opening = shown = FULL_DAY;
      else if (opening < FULL_DAY) {
        mark = e.skip ? MARK_AT_REST : turnMark(mark, passed, !ready && opening >= LAPPED);
        opening = openingAfter(opening, passed, ready && markLeft(mark) <= MARK_NEARLY, e.skip);
      }
      missed = false;
      tell(opening);
      // The night's pictures are big, and so is its copy of the friends: let go once the sun is up
      if (opening >= MORNING) {
        if (friendsNight) friendsNight.width = 0;
        friendsNight = null;
        for (const a of NIGHT_ART) {
          close(art[a]);
          delete art[a];
        }
      } else if (!friendsNight && art.friends) friendsNight = nightCopy(art.friends);
      if (!n.still) {
        if (e.rush) {
          e.speed += (HURRY - e.speed) * Math.min(1, dt * 5);
          e.rush = Math.max(0, e.rush - dt);
        } else if (!e.held) e.speed += (STROLL * pace - e.speed) * Math.min(1, dt * 1.6);
        if (!e.held) e.turn -= e.speed * dt;
      }
      const stride = strideFor(e.speed);
      if (!n.still) steps = walkOn(steps, e.turn - was, stride);
      was = e.turn;
      if (Math.abs(e.speed) > 1) e.facing = e.speed < 0 ? -1 : 1;

      const view = worldView(w, h, n.wide);

      // Frames keep coming late: a softer picture is less to draw. Not judged on a pause, such as the app coming back.
      if (!n.still && judged && gap && gap < 1000) quality = sharpnessAfter(quality, gap);
      const { sharp } = quality;
      const pw = Math.round(w * sharp);
      const ph = Math.round(h * sharp);
      if (el.width !== pw || el.height !== ph) {
        el.width = pw;
        el.height = ph;
      }
      c.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      paintWorld(c, art, { ...view, turn: e.turn, start, t: n.still ? 3 : clock, opening, shown, came: (came ??= splashTurn(t)), mark: mark.turn, steps, stride, facing: e.facing }, friendsNight);
    };
    const frame = (t: number) => {
      raf = 0;
      const calm = opening >= MORNING && !e.held && !e.rush;
      if (now.current.still || !calm || !last || t - last >= SOONEST) paint(t);
      const rests = !pace && alone(t) && (Math.abs(e.speed) < 0.1 || !whole);
      if (!now.current.still && !rests) raf = requestAnimationFrame(frame);
    };
    // Standing still or at rest, a frame is drawn only when asked for
    redraw.current = () => {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    wake.current = () => {
      touched = performance.now();
      redraw.current();
    };
    redraw.current();
    const onTouch = () => wake.current();
    /** Back from another app: the time away doesn't count */
    const onShow = () => {
      if (document.hidden) return;
      last = 0;
      wake.current();
    };
    window.addEventListener("resize", onTouch);
    window.addEventListener("pointerdown", onTouch);
    window.addEventListener("keydown", onTouch);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      gone = true;
      Object.values(art).forEach(close);
      cancelAnimationFrame(raf);
      redraw.current = wake.current = () => {};
      window.removeEventListener("resize", onTouch);
      window.removeEventListener("pointerdown", onTouch);
      window.removeEventListener("keydown", onTouch);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [start]);

  return <canvas ref={canvas} className="ij-world" aria-hidden />;
}
