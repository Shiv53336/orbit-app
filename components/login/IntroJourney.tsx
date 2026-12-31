"use client";

import { useOverlayStatusIcons } from "../ui/statusIcons";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { homePlace, WIDE_WELCOME } from "@/lib/intro";
import { opensAt, worldView } from "@/lib/littleWorld";
import { useMedia } from "@/lib/hooks";
import { cn } from "../ui/cn";
import { LittleWorld, type LittleWorldHandle } from "./LittleWorld";

/**
 * The first-run welcome: the gold world in the Orbit mark grows into a small painted one, and four
 * friends set out round it. It asks nothing: Get started and Sign in both lead to sign-in, where
 * somebody who runs trips for clients can say so, and "I have a code" opens it at the code.
 *
 * The world opens on a place from the person's own part of the world where it has one (lib/intro.ts).
 * It can be spun with a finger. On a laptop it turns on the right, with the words on the left
 * (app/globals.css, .ij-*).
 *
 * Shown once per device (see introSeen). A tap during the opening skips it. With "reduce motion" on,
 * it is one still picture from the first moment.
 */

const SEEN_KEY = "orbit.intro.v1";

export function introSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true; // no storage: don't trap the person in the intro on every open
  }
}

export function markIntroSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // nothing to remember it in
  }
}

/** From the mark on navy to the walk, in ms. The mark waits for the painting, but not for long on a slow connection. */
const HOLD = 1300;
const HOLD_AT_MOST = 3500;

/** The gold world of the mark is the painted one, seen from far off: how to shrink the big one onto it */
function fromTheMark(wide: boolean): { box: { left: number; top: number; width: number; height: number }; small: string } {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const v = worldView(w, h, wide);
  const mark = (132 * 20.34) / 40; // the gold disc in a 132 px mark
  return {
    box: { left: v.x - v.r, top: v.ground, width: 2 * v.r, height: 2 * v.r },
    small: `translate(${w / 2 - v.x}px, ${0.46 * h - (v.ground + v.r)}px) scale(${mark / (2 * v.r)})`,
  };
}

export function IntroJourney({ onDone }: { onDone: (next: { code: boolean }) => void }) {
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const wide = useMedia(WIDE_WELCOME);
  /** 0 the mark · 1 the gold world grows · 2 day breaks · 3 the friends set out, with the words and buttons */
  const [phase, setPhase] = useState(0);
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [start] = useState(() => {
    try {
      return opensAt(homePlace(Intl.DateTimeFormat().resolvedOptions().timeZone));
    } catch {
      return opensAt("palace"); // no time zone
    }
  });
  const [gold] = useState(() => fromTheMark(wide));
  // White on the navy opening, dark on the painted sky, which is light in the dark theme too
  useOverlayStatusIcons(phase < 2 && !still ? "light" : "dark");

  const world = useRef<LittleWorldHandle>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const left = useRef(false);
  const finger = useRef<{ x: number; t: number } | null>(null);
  const later = useCallback((run: () => void, ms: number) => void timers.current.push(setTimeout(run, ms)), []);
  const calm = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const opened = phase >= 3 || still;
  const openNow = () => {
    calm();
    setPhase(3);
  };

  // The opening. The clock starts with the screen, and the gold world grows once the painting is in.
  const [held, setHeld] = useState(false);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setHeld(true), HOLD);
    const b = setTimeout(() => setWaited(true), HOLD_AT_MOST);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  const go = (held && ready) || waited;
  useEffect(() => {
    if (!go) return;
    setPhase((p) => Math.max(p, 1));
    const day = setTimeout(() => setPhase((p) => Math.max(p, 2)), 150);
    const out = setTimeout(() => setPhase((p) => Math.max(p, 3)), 1000);
    return () => {
      clearTimeout(day);
      clearTimeout(out);
    };
  }, [go]);
  useEffect(() => calm, [calm]);

  const leave = useCallback(
    (code: boolean) => {
      if (left.current) return;
      left.current = true;
      calm();
      markIntroSeen();
      setLeaving(true);
      world.current?.hurry();
      if (still) onDone({ code });
      else later(() => onDone({ code }), 420);
    },
    [calm, later, onDone, still],
  );

  const cta = "w-full min-h-[52px] rounded-full t-body font-semibold transition active:scale-[0.98] flex items-center justify-center gap-2";

  // A finger across the picture spins the world; it rolls on when let go
  const onControl = (e: PointerEvent) => !!(e.target as Element).closest("button");
  const spin = {
    onPointerDown: (e: PointerEvent) => {
      if (!opened) return openNow();
      if (!onControl(e)) finger.current = { x: e.clientX, t: e.timeStamp };
    },
    onPointerMove: (e: PointerEvent) => {
      const f = finger.current;
      if (!f) return;
      world.current?.drag(e.clientX - f.x, e.timeStamp - f.t);
      finger.current = { x: e.clientX, t: e.timeStamp };
    },
    onPointerUp: () => {
      if (finger.current) world.current?.drop();
      finger.current = null;
    },
  };

  return (
    <div className={cn("ij-stage", still && "ij-still", phase >= 1 && "ij-grow", (phase >= 2 || still) && "ij-day", opened && "ij-out", leaving && "ij-leave")} {...spin} onPointerCancel={spin.onPointerUp} onFocus={() => !opened && openNow()}>
      <LittleWorld ref={world} start={start} day={phase >= 2 || still} out={opened} wide={wide} still={still} onReady={() => setReady(true)} />

      {!still && (
        <div className="ij-opening" aria-hidden>
          <div className="ij-night" />
          <div className="ij-gold" style={{ ...gold.box, transform: phase >= 1 ? undefined : gold.small }} />
          <svg className="ij-mark" viewBox="0 0 40 40">
            <g className="ij-lap">
              <path d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" fill="none" stroke="#E9C46A" strokeWidth="3.84" strokeLinecap="round" />
              <circle cx="29.04" cy="4.34" r="3.39" fill="#fff" />
            </g>
          </svg>
        </div>
      )}

      <div className="ij-hello">
        <h1 className="ij-title">Every trip, its own little world</h1>
        <div className="ij-ways">
          <button type="button" onClick={() => leave(false)} className={cn(cta, "ij-go")}>
            Get started
          </button>
          <div className="flex justify-center gap-6 lg:justify-start">
            <button type="button" onClick={() => leave(true)} className="min-h-11 px-1 t-body font-semibold ij-quiet">
              I have a code
            </button>
            <button type="button" onClick={() => leave(false)} className="min-h-11 px-1 t-body font-semibold ij-quiet">
              Sign in
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
