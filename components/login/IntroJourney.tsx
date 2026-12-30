"use client";

import { useOverlayStatusIcons } from "../ui/statusIcons";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { setAgencyIntent } from "@/lib/agency";
import { WHO, homePlace, leadsToAgency, WIDE_WELCOME, type WhoId } from "@/lib/intro";
import { opensAt, worldView } from "@/lib/littleWorld";
import { useBack } from "@/lib/backButton";
import { cn } from "../ui/cn";
import { LittleWorld, type LittleWorldHandle } from "./LittleWorld";

/**
 * The first-run welcome: the gold world in the Orbit mark grows into a small painted one, and four
 * friends set out round it. One short question at a time slides up under them, and they walk on to
 * the next place between questions.
 *
 *   0  the welcome: get started · I have a code · sign in
 *   1  who do you travel with? (an organiser's answer leads to the agency set-up after sign-in)
 *   2  what's the hardest part?
 *   3  what Orbit does about it, then sign-in
 *
 * The world opens on a place from the person's own part of the world where it has one (lib/intro.ts).
 * It can be spun with a finger. On a laptop it turns on the right, with the words and questions on the
 * left (app/globals.css, .ij-*).
 *
 * Shown once per device (see introSeen). A tap during the opening skips it, and Skip leaves the
 * questions at any point. With "reduce motion" on, it is one still picture from the first moment.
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

/** The drawing beside each "who do you travel with" answer (the answers themselves: WHO in lib/intro.ts) */
const WHO_GLYPH: Record<WhoId, string> = {
  friends: "M9 11.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM17 11.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zM3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M14.5 14.6c.8-.4 1.6-.6 2.5-.6 2.2 0 3.8 1.500 4.3 4.200",
  family: "M8 9.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600zM16 9.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600zM12 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM3 20c.4-3.600 2.400-5.600 5-5.600M21 20c-.4-3.600-2.400-5.600-5-5.600M9 21c.3-2 1.400-3 3-3s2.700 1 3 3",
  partner: "M12 20s-7-4.400-7-10a4 4 0 0 1 7-2.600A4 4 0 0 1 19 10c0 5.600-7 10-7 10z",
  work: "M5.500 7h13A2.500 2.500 0 0 1 21 9.500v8a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 17.500v-8A2.500 2.500 0 0 1 5.500 7zM9 7V5.500A1.500 1.500 0 0 1 10.500 4h3A1.500 1.500 0 0 1 15 5.500V7M3 12.500h18",
  // An office building, as on the sign-in screen's "Are you a travel agency?" row
  clients: "M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M2.5 21h19M8 8h3M8 12h3M8 16h3M18 13v.01M18 17v.01",
};

/** Each "hard part" has the Orbit feature that answers it */
const PAINS = [
  { id: "plan", ask: "One plan for everyone", t: "One live plan for everyone", s: "Changes reach the whole group at once", d: "M6.500 5h11A2.500 2.500 0 0 1 20 7.500v10a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500v-10A2.500 2.500 0 0 1 6.500 5zM4 10h16M9 3v4M15 3v4" },
  { id: "split", ask: "Splitting costs fairly", t: "Split costs fairly", s: "", d: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" },
  { id: "import", ask: "Retyping a PDF or chat plan", t: "Turn a PDF or chat into a plan", s: "Import a travel agent's PDF or a WhatsApp plan", d: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 11.500v5.500M9.500 14.500L12 17l2.500-2.500" },
  { id: "tickets", ask: "Tickets at the gate", t: "Tickets ready at the gate", s: "Saved on your phone, even with no signal", d: "M4 8a2 2 0 0 0 2-2h12a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H6a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z" },
  { id: "photos", ask: "Everyone's photos", t: "One album, sorted for you", s: "Everyone's photos by day and stop", d: "M5.500 5h13A2.500 2.500 0 0 1 21 7.500v9a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 16.500v-9A2.500 2.500 0 0 1 5.500 5zM9 11.800a1.800 1.800 0 1 0 0-3.600 1.800 1.800 0 0 0 0 3.600zM21 15l-5-5-8 9" },
  { id: "prep", ask: "Who's booked what", t: "Bookings and packing lists", s: "See what's booked and what's left to do", d: "M10 6h10M10 12h10M10 18h10M4 6l1.200 1.200L7.500 5M4 12l1.200 1.200L7.500 11M4 18l1.200 1.200L7.500 17" },
] as const;

const inIndia = () => /Kolkata|Calcutta/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || "");
function Glyph({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** From the mark on navy to the walk, in ms. The mark waits for the painting, but not for long on a slow connection. */
const HOLD = 1300;
const HOLD_AT_MOST = 3500;
const LAST = 3;

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const change = () => setOn(m.matches);
    change();
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, [query]);
  return on;
}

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
  const [stage, setStage] = useState(0);
  /** The question's panel is down while the friends walk on to the next place */
  const [up, setUp] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [panelH, setPanelH] = useState(0);
  const [who, setWho] = useState<WhoId | null>(null);
  const [pains, setPains] = useState<string[]>([]);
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
  const sheet = useRef<HTMLDivElement>(null);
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

  // How much of the screen the question covers, so the friends stay in view above it
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const measure = () => setPanelH(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [stage]);

  const leave = useCallback(
    (code: boolean) => {
      if (left.current) return;
      left.current = true;
      calm();
      markIntroSeen();
      setUp(false);
      setLeaving(true);
      world.current?.hurry(1);
      if (still) onDone({ code });
      else later(() => onDone({ code }), 420);
    },
    [calm, later, onDone, still],
  );

  /** On to a question, or back to the one before: the friends walk there first */
  const goTo = (to: number) => {
    if (left.current) return;
    if (to > LAST) return leave(false);
    calm();
    world.current?.hurry(to > stage ? 1 : -1);
    if (still) {
      setStage(to);
      setUp(to > 0);
      return;
    }
    setUp(false);
    later(
      () => {
        setStage(to);
        setUp(to > 0);
      },
      stage === 0 ? 120 : 420,
    );
  };
  const next = () => goTo(stage + 1);
  const back = () => goTo(stage - 1);
  // The phone's Back button: the question before, as the arrow at the top. On the welcome itself it leaves the app.
  useBack(() => {
    if (left.current || stage === 0) return false;
    back();
    return true;
  });

  const whoAs = WHO.find((w) => w.id === who)?.as;
  const picked = PAINS.filter((p) => pains.includes(p.id));
  const covered = [...picked.slice(0, 3)];
  for (const id of ["import", "plan", "split"] as const) if (covered.length < 3 && !covered.some((p) => p.id === id)) covered.push(PAINS.find((p) => p.id === id)!);


  const cta = "w-full min-h-[52px] rounded-full t-body font-semibold transition active:scale-[0.98] flex items-center justify-center gap-2";

  // A finger across the picture spins the world; it rolls on when let go
  const onControl = (e: PointerEvent) => !!(e.target as Element).closest("button, .ij-panel");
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
    <div className={cn("ij-stage", still && "ij-still", phase >= 1 && "ij-grow", (phase >= 2 || still) && "ij-day", opened && "ij-out", stage > 0 && "ij-asking", leaving && "ij-leave")} {...spin} onPointerCancel={spin.onPointerUp} onFocus={() => !opened && openNow()}>
      <LittleWorld ref={world} start={start} day={phase >= 2 || still} out={opened} panel={stage > 0 && !leaving ? panelH : 0} wide={wide} still={still} onReady={() => setReady(true)} />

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

      <div className="ij-hello" inert={stage > 0}>
        <h1 className="ij-title">Every trip, its own little world</h1>
        <div className="ij-ways">
          <button type="button" onClick={next} className={cn(cta, "ij-go")}>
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

      {/* Back, where you are, skip: from the first question on */}
      {stage > 0 && (
        <div className="absolute top-0 inset-x-0 px-4 pt-[calc(var(--safe-t)+0.75rem)] flex items-center gap-3 z-10">
          <button type="button" onClick={back} aria-label="Back" className="w-11 h-11 rounded-full ij-round flex items-center justify-center transition">
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <div className="flex-1 flex items-center justify-center gap-1.5" aria-hidden>
            {[1, 2, 3].map((k) => (
              <i key={k} className={cn("h-1.5 rounded-full transition-all duration-300 ij-dot", k === stage ? "w-5" : "w-1.5", k <= stage && "ij-dot-on")} />
            ))}
          </div>
          <button type="button" onClick={() => leave(false)} className="min-h-11 px-3 rounded-full t-label font-semibold ij-round">
            Skip
          </button>
        </div>
      )}

      <div ref={sheet} className={cn("ij-panel", up && "ij-show")} aria-live="polite">
        {stage === 1 && (
          <>
            <h2 className="t-display leading-tight font-extrabold tracking-tight">Who do you usually travel with?</h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {WHO.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={who === w.id}
                  onClick={() => {
                    // An organiser lands on the agency set-up once signed in; a changed answer takes that back
                    if (leadsToAgency(w.id) !== leadsToAgency(who)) setAgencyIntent(leadsToAgency(w.id));
                    setWho(w.id);
                    later(next, still ? 0 : 420); // picking an answer moves on
                  }}
                  className={cn("min-h-[58px] px-3 rounded-2xl border-[1.5px] flex items-center gap-2.5 text-left t-body font-semibold transition", "ij-pick", leadsToAgency(w.id) && "col-span-2")}
                >
                  <Glyph d={WHO_GLYPH[w.id]} className="w-5 h-5 shrink-0 ij-glyph" />
                  {w.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={next} className={cn(cta, "mt-2 min-h-11 ij-quiet font-bold")}>
              Skip this
            </button>
          </>
        )}

        {stage === 2 && (
          <>
            <h2 className="t-display leading-tight font-extrabold tracking-tight">What&apos;s the hardest part of a group trip?</h2>
            <p className="mt-1 t-label ij-quiet">Pick as many as you like</p>
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              {PAINS.map((p) => {
                const on = pains.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPains((x) => (on ? x.filter((id) => id !== p.id) : [...x, p.id]))}
                    className={"min-h-[54px] px-2.5 rounded-2xl border-[1.5px] flex items-center gap-2 text-left t-label font-semibold transition ij-pick"}
                  >
                    <Glyph d={p.d} className="w-[18px] h-[18px] shrink-0 ij-glyph" />
                    {p.ask}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={next} className={cn(cta, "mt-4 ij-go")}>
              Continue
            </button>
          </>
        )}

        {stage === 3 && (
          <>
            <h2 className="t-display leading-tight font-extrabold tracking-tight">{whoAs ? `Made for trips with ${whoAs}` : "Orbit has it covered"}</h2>
            <p className="mt-1 t-label ij-quiet">{leadsToAgency(who) ? "Sign in next, then set up your agency" : picked.length ? "What you picked comes first" : "Here's what it does for your group"}</p>
            <ul className="mt-3.5 flex flex-col gap-2">
              {covered.map((p) => (
                <li key={p.id} className="px-3 py-2.5 rounded-2xl ij-row flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl ij-tile flex items-center justify-center shrink-0">
                    <Glyph d={p.d} className="w-[18px] h-[18px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block t-body font-semibold">{p.t}</span>
                    <span className="block t-label ij-quiet">{p.id === "split" ? (inIndia() ? "Settle up by UPI in one tap" : "See who owes whom, in any currency") : p.s}</span>
                  </span>
                </li>
              ))}
            </ul>
            {picked.length > 3 && <p className="mt-2 t-label ij-quiet">Plus {picked.length - 3} more you picked, ready when you need them.</p>}
            <button type="button" onClick={next} className={cn(cta, "mt-4 ij-go")}>
              Continue
            </button>
          </>
        )}
      </div>
    </div>
  );
}
