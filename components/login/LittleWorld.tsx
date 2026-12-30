"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { FIRST_STEP, HURRY, STROLL, WORLD_ART, paintWorld, strideFor, walkOn, worldView, type WorldArt, type WorldView } from "@/lib/littleWorld";

export interface LittleWorldHandle {
  /** Turn the world on to the next place at a brisk walk, or back (-1) */
  hurry: (way: 1 | -1) => void;
  /** Spin it by hand: a finger's move across, in px, then its let-go */
  drag: (dx: number, ms: number) => void;
  drop: () => void;
}

/** On a slow phone the picture gets a little softer before it gets jerky */
const SHARPEST = 2;
const SOFTEST = 1.25;

/**
 * The painted world with four friends walking round it, on one canvas (the drawing itself: lib/littleWorld.ts).
 *
 *   day    the sky is up and the world turns        out   the friends have set out
 *   panel  px covered at the bottom by a question, so the world moves up above it
 *   still  "reduce motion" is on: one picture, drawn again only when something changes
 */
export function LittleWorld({ ref, start, day, out, panel, wide, still, onReady }: { ref?: Ref<LittleWorldHandle>; start: number; day: boolean; out: boolean; panel: number; wide: boolean; still: boolean; onReady: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ day, out, panel, wide, still });
  const eng = useRef({ turn: start, speed: 0, rush: 0, held: false, facing: 1 as 1 | -1 });
  const redraw = useRef<() => void>(() => {});
  const ready = useRef(onReady);

  useEffect(() => {
    now.current = { day, out, panel, wide, still };
    ready.current = onReady;
    redraw.current();
  });

  useImperativeHandle(ref, () => ({
    hurry: (way) => {
      const e = eng.current;
      if (now.current.still) {
        e.turn -= way * 40;
        redraw.current();
      } else e.rush = way * 0.8;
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

  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext("2d");
    if (!el || !c) return ready.current(); // no canvas: the sky in the styles stands in
    const e = eng.current;
    const art: Partial<Record<WorldArt, HTMLImageElement>> = {};
    let gone = false;
    let raf = 0;
    for (const name of WORLD_ART) {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (gone) return;
        art[name] = img;
        if (name === "world") ready.current();
        redraw.current();
      };
      if (name === "world") img.onerror = () => !gone && ready.current();
      img.src = `/welcome/${name}.webp`;
    }

    let view: WorldView | null = null;
    let steps: number[] = FIRST_STEP;
    let was = e.turn;
    let last = 0;
    let dayAt = 0;
    let outAt = 0;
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
      if (n.day && !dayAt) dayAt = t;
      if (n.out && !outAt) outAt = t;
      if (!n.still) {
        if (e.rush) {
          e.speed += (Math.sign(e.rush) * HURRY - e.speed) * Math.min(1, dt * 5);
          const left = Math.abs(e.rush) - dt;
          e.rush = left > 0 ? Math.sign(e.rush) * left : 0;
        } else if (!e.held && n.day) e.speed += (STROLL - e.speed) * Math.min(1, dt * 1.6);
        if (!e.held) e.turn -= e.speed * dt;
      }
      const stride = strideFor(e.speed);
      if (!n.still) steps = walkOn(steps, e.turn - was, stride);
      was = e.turn;
      if (Math.abs(e.speed) > 1) e.facing = e.speed < 0 ? -1 : 1;

      // The world glides up when a question's panel comes in, and is simply there on the first frame and on a new size
      const to = worldView(w, h, n.wide, n.panel);
      const near = view && !n.still && view.w === w && view.h === h && view.wide === to.wide ? 1 - Math.exp(-dt * 6) : 1;
      const from = view ?? to;
      view = { ...to, r: from.r + (to.r - from.r) * near, ground: from.ground + (to.ground - from.ground) * near, x: from.x + (to.x - from.x) * near };

      // Frames keep coming late: a softer picture is less to draw. Not judged on a pause, such as the app coming back.
      if (!n.still && dayAt && gap && gap < 200) {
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
      const since = (at: number) => (!at ? 0 : n.still ? 9 : Math.max(0.001, (t - at) / 1000));
      paintWorld(c, art, { ...view, turn: e.turn, start, t: n.still ? 3 : t / 1000, day: since(dayAt), out: since(outAt), steps, stride, facing: e.facing });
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
      cancelAnimationFrame(raf);
      redraw.current = () => {};
      window.removeEventListener("resize", onResize);
    };
  }, [start]);

  return <canvas ref={canvas} className="ij-world" aria-hidden />;
}
