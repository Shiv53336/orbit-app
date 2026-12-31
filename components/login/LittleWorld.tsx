"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { FIRST_ART, FIRST_STEP, FULL_DAY, HURRY, LAPPED, LIGHT, MARK_AT_REST, MARK_NEARLY, STROLL, WORDS, WORLD_ART, markLeft, nightCopy, openingAfter, paintWorld, strideFor, turnMark, walkOn, worldView, type WorldArt } from "@/lib/littleWorld";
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

/** On a slow phone the picture gets a little softer before it gets jerky */
const SHARPEST = 2;
const SOFTEST = 1.25;

/**
 * The mark turns on this long for its pictures on a slow connection, in ms. Then there is no opening: the words come in
 * over the morning sky of the styles, and the finished picture joins them once it is all there.
 */
const WAIT_AT_MOST = 3500;

/** A picture ready to be drawn: unpacked away from the drawing, which stood still while it did that itself */
async function picture(src: string): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      const r = await fetch(src);
      if (r.ok) return await createImageBitmap(await r.blob());
    } catch {
      // the plain way, below
    }
  }
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/**
 * The painted world with four friends walking round it, on one canvas (the drawing itself: lib/littleWorld.ts). It runs its
 * own opening, from the Orbit mark at night to the day, and says when it is light and when the words can come in.
 *
 *   still  "reduce motion" is on: one picture of the day, drawn again only when something changes
 */
export function LittleWorld({ ref, start, wide, still, onLight, onWords }: { ref?: Ref<LittleWorldHandle>; start: number; wide: boolean; still: boolean; onLight: () => void; onWords: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ wide, still, onLight, onWords });
  const eng = useRef({ turn: start, speed: 0, rush: 0, held: false, facing: 1 as 1 | -1, skip: false });
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    now.current = { wide, still, onLight, onWords };
    redraw.current();
  });

  useImperativeHandle(ref, () => ({
    skip: () => {
      eng.current.skip = true;
    },
    hurry: () => {
      if (!now.current.still) eng.current.rush = 0.8;
    },
    drag: (dx, ms) => {
      const e = eng.current;
      const r = worldView(canvas.current?.clientWidth || 1, canvas.current?.clientHeight || 1, now.current.wide).r || 1;
      const by = (dx / r) * 57.3;
      e.held = true;
      e.turn += by;
      e.speed = e.speed * 0.7 - (by / Math.max(0.008, ms / 1000)) * 0.3;
      if (now.current.still) redraw.current();
    },
    drop: () => {
      const e = eng.current;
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
    const art: Partial<Record<WorldArt, ImageBitmap | HTMLImageElement>> = {};
    let friendsNight: HTMLCanvasElement | null = null;
    let gone = false;
    let raf = 0;
    const awaited = new Set<WorldArt>(FIRST_ART);
    const close = (img?: ImageBitmap | HTMLImageElement) => img && "close" in img && img.close();
    for (const name of WORLD_ART) {
      picture(`/welcome/${name}.webp`).then(
        (img) => {
          if (gone) return close(img);
          art[name] = img;
          awaited.delete(name);
          redraw.current();
        },
        // One that can't be had is left out. The world without its ground or its friends is no picture: the sky stands in
        () => undefined,
      );
    }
    /** The opening was let go: no picture until it is whole, then it fades in as the day (app/globals.css) */
    let missed = false;
    const hide = (yes: boolean) => void (yes ? (el.dataset.away = "") : delete el.dataset.away);
    if (now.current.still) hide(true);

    let steps: number[] = FIRST_STEP;
    let was = e.turn;
    let last = 0;
    /** Where the opening is, in seconds: it follows the clock, but stands at HOLD until the pictures are in */
    let opening = 0;
    let waited = 0;
    let shown = 0;
    let mark = MARK_AT_REST;
    /** How far round the mark was when it came over from the starting screen */
    let came: number | null = null;
    let sharp = Math.min(SHARPEST, window.devicePixelRatio || 1);
    let late = 0;

    const paint = (t: number) => {
      const n = now.current;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      const gap = last ? t - last : 0;
      last = t;
      // The opening goes by the time that has passed, so a slow phone sees fewer frames of it and not a longer one. After a
      // pause, such as another app or a big picture arriving, it goes on from where it was
      const passed = Math.min(0.12, gap / 1000);
      waited += Math.min(gap, 500);
      const ready = !awaited.size;
      if (!ready && (n.still || missed || e.skip || waited > WAIT_AT_MOST)) {
        missed = true;
        hide(true);
        return tell(FULL_DAY);
      }
      if (missed) hide(false);
      if (ready) shown += passed;
      if (n.still || missed) opening = shown = FULL_DAY;
      else if (opening < FULL_DAY) {
        mark = e.skip ? MARK_AT_REST : turnMark(mark, passed, !ready && opening >= LAPPED);
        opening = openingAfter(opening, passed, ready && markLeft(mark) <= MARK_NEARLY, e.skip);
      }
      missed = false;
      tell(opening);
      // The night's copy of the friends is a big picture: made for the opening, and let go once the sun is up
      if (opening > WORDS + 1) friendsNight = null;
      else if (!friendsNight && art.friends) friendsNight = nightCopy(art.friends);
      if (!n.still) {
        if (e.rush) {
          e.speed += (HURRY - e.speed) * Math.min(1, dt * 5);
          e.rush = Math.max(0, e.rush - dt);
        } else if (!e.held) e.speed += (STROLL - e.speed) * Math.min(1, dt * 1.6);
        if (!e.held) e.turn -= e.speed * dt;
      }
      const stride = strideFor(e.speed);
      if (!n.still) steps = walkOn(steps, e.turn - was, stride);
      was = e.turn;
      if (Math.abs(e.speed) > 1) e.facing = e.speed < 0 ? -1 : 1;

      const view = worldView(w, h, n.wide);

      // Frames keep coming late: a softer picture is less to draw. Not judged on a pause, such as the app coming back.
      if (!n.still && !awaited.size && gap && gap < 200) {
        late = late * 0.95 + (gap > 24 ? 0.05 : 0);
        if (late > 0.6 && sharp > SOFTEST) {
          sharp = Math.max(SOFTEST, sharp - 0.25);
          late = 0;
        }
      }
      const pw = Math.round(w * sharp);
      const ph = Math.round(h * sharp);
      if (el.width !== pw || el.height !== ph) {
        el.width = pw;
        el.height = ph;
      }
      c.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      paintWorld(c, art, { ...view, turn: e.turn, start, t: n.still ? 3 : t / 1000, opening, shown, came: (came ??= splashTurn(t)), mark: mark.turn, steps, stride, facing: e.facing }, friendsNight);
    };
    const frame = (t: number) => {
      paint(t);
      if (!now.current.still) raf = requestAnimationFrame(frame);
    };
    // Standing still, a frame is drawn only when asked for
    redraw.current = () => {
      if (!now.current.still) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(frame);
    const onResize = () => redraw.current();
    window.addEventListener("resize", onResize);
    return () => {
      gone = true;
      Object.values(art).forEach(close);
      cancelAnimationFrame(raf);
      redraw.current = () => {};
      window.removeEventListener("resize", onResize);
    };
  }, [start]);

  return <canvas ref={canvas} className="ij-world" aria-hidden />;
}
