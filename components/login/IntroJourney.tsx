"use client";

import { useOverlayStatusIcons } from "../ui/statusIcons";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { homePlace, WIDE_WELCOME } from "@/lib/intro";
import { opensAt } from "@/lib/littleWorld";
import { useMedia } from "@/lib/hooks";
import { cn } from "../ui/cn";
import { LittleWorld, type LittleWorldHandle } from "./LittleWorld";
import { fetchVanScene } from "./VanScene";

/**
 * The first-run welcome: a small painted world at night, with four friends out walking round it. The ring of
 * the Orbit mark grows into the edge of that world, and its gold heart comes up again as the sun. It asks
 * nothing: Get started and Sign in both lead to sign-in, where somebody who runs trips for clients can say so,
 * and "I have a code" opens it at the code.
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

/** The sun comes up by now whatever happens to the picture, in ms, and the words and buttons a little later: nobody is kept waiting by it */
const OPEN_AT_LAST = 7000;
const WORDS_AT_LAST = 8500;

/** `onLeave`: sign-in can come in under it. `onGone`: it has faded away over that. */
export function IntroJourney({ onLeave, onGone }: { onLeave: (next: { code: boolean }) => void; onGone: () => void }) {
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const wide = useMedia(WIDE_WELCOME);
  const [light, setLight] = useState(false);
  const [words, setWords] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [start] = useState(() => {
    try {
      return opensAt(homePlace(Intl.DateTimeFormat().resolvedOptions().timeZone));
    } catch {
      return opensAt("palace"); // no time zone
    }
  });
  // White on the night sky, dark once it is morning, which is light in the dark theme too
  useOverlayStatusIcons(light || still ? "dark" : "light");

  const world = useRef<LittleWorldHandle>(null);
  const left = useRef(false);
  const finger = useRef<{ x: number; t: number } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((run: () => void, ms: number) => void timers.current.push(setTimeout(run, ms)), []);
  const calm = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);

  const opened = words || still;
  // The words are dark, so they still wait for the sky behind them to be light (onWords)
  const openNow = useCallback(() => world.current?.skip(), []);
  useEffect(() => {
    later(openNow, OPEN_AT_LAST);
    later(() => {
      setLight(true);
      setWords(true);
    }, WORDS_AT_LAST);
    return calm;
  }, [calm, later, openNow]);

  // By now the welcome has all it opens with
  useEffect(() => {
    if (opened) fetchVanScene();
  }, [opened]);

  const leave = useCallback(
    (code: boolean) => {
      if (left.current) return;
      left.current = true;
      calm();
      markIntroSeen();
      setLeaving(true);
      world.current?.hurry();
      onLeave({ code });
      if (still) onGone();
      else later(onGone, 300);
    },
    [calm, later, onLeave, onGone, still],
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
    <div inert={leaving} className={cn("ij-stage", opened && "ij-out", leaving && "ij-leave")} {...spin} onPointerCancel={spin.onPointerUp} onFocus={() => !opened && openNow()}>
      <LittleWorld ref={world} start={start} wide={wide} still={still} onLight={() => setLight(true)} onWords={() => setWords(true)} />

      <div className="ij-hello">
        <div className="ij-title">
          <div className="ij-lock">
            <svg viewBox="0 0 40 40" aria-hidden>
              <path d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" fill="none" stroke="#14213d" strokeWidth="3.84" strokeLinecap="round" />
              <circle cx="20" cy="20" r="10.17" fill="#d79a2b" />
              <circle cx="29.04" cy="4.34" r="3.39" fill="#14213d" />
            </svg>
            Orbit
          </div>
          <h1>
            Every trip, its own <b>little world</b>
          </h1>
        </div>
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
