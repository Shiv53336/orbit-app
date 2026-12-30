"use client";

import { useOverlayStatusIcons } from "../ui/statusIcons";
import { useCallback, useEffect, useRef, useState } from "react";
import { setAgencyIntent } from "@/lib/agency";
import { LANDMARKS, WHO, homeLandmark, landmarkOrder, leadsToAgency, openingLayout, routeLayout, WIDE_WELCOME, type WhoId } from "@/lib/intro";
import { useBack } from "@/lib/backButton";
import { cn } from "../ui/cn";

/**
 * The first-run welcome: the Orbit mark draws itself and says hello, then a
 * dotted route carries the person past four landmarks, one short question at
 * each, and rises into the mark before sign-in.
 *
 *   Taj Mahal   welcome: get started · invite code · already have an account
 *   Eiffel      who do you travel with? (an organiser's answer leads to the agency set-up after sign-in)
 *   Pyramids    what's the hardest part?
 *   Great Wall  what Orbit does about it
 *   the O       hand over to sign-in
 *
 * The welcome panel and its "Get started" button are there from the first moment: the opening plays
 * above them and never has to be waited for. The first landmark is one from the person's own part of
 * the world where the journey has one (lib/intro.ts), the Taj Mahal otherwise.
 *
 * On a laptop the route runs down the left and the questions stand in a card beside it (app/globals.css, .ij-panel).
 *
 * Shown once per device (see introSeen). A tap during the opening skips it, and
 * Skip leaves at any point. With "reduce motion" on, nothing glides or pulses.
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

interface Stop {
  img?: string;
  h: number;
  x: number;
  name?: string;
  place?: string;
}

/** Where each stop stands across the screen; the last is the Orbit mark */
const SLOT_X = [0.36, 0.64, 0.38, 0.62, 0.5];
const FINAL = LANDMARKS.length;

/** The four landmarks, the one nearest the person first (by the browser's time zone), then the Orbit mark */
function journeyStops(): Stop[] {
  let zone = "";
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    /* no time zone: the usual order */
  }
  return [...landmarkOrder(homeLandmark(zone)).map((l, k) => ({ img: l.id, h: l.h, x: SLOT_X[k], name: l.name, place: l.place })), { h: 116, x: SLOT_X[FINAL] }];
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
const ease = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;

function Glyph({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const MARK = (
  <>
    <path d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" fill="none" stroke="#E9C46A" strokeWidth="3.84" strokeLinecap="round" />
    <circle cx="20" cy="20" r="10.17" fill="#E9C46A" />
    <circle cx="29.04" cy="4.34" r="3.39" fill="#fff" />
  </>
);

interface Geo {
  W: number;
  H: number;
  sc: number;
  pinAt: number;
  L: number;
  cum: number[];
  pts: { x: number; y: number }[];
  height: number;
}

export function IntroJourney({ onDone }: { onDone: (next: { code: boolean }) => void }) {
  // Navy to the top edge: the phone's clock and battery are white on it
  useOverlayStatusIcons("light");
  const stage = useRef<HTMLDivElement>(null);
  const cam = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const routePath = useRef<SVGPathElement>(null);
  const revealPath = useRef<SVGPathElement>(null);
  const head = useRef<SVGGElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  const [STOPS] = useState(journeyStops);
  const [geo, setGeo] = useState<Geo | null>(null);
  /** 0 the O draws · 1 hello · 2 lifting · 3 on the route */
  const [phase, setPhase] = useState(0);
  const [cur, setCur] = useState(-1);
  // The welcome panel is up from the start: nobody waits for the opening to reach "Get started"
  const [panel, setPanel] = useState<number | null>(0);
  const [who, setWho] = useState<WhoId | null>(null);
  const [pains, setPains] = useState<string[]>([]);

  // The moving parts live outside React state: they change every frame
  const eng = useRef({ drawn: 0, camY: 0, cur: -1, journey: false, anim: null as ((now: number) => void) | null, geo: null as Geo | null, timers: [] as ReturnType<typeof setTimeout>[], still: false, left: false });

  const layout = useCallback(() => {
    const el = stage.current;
    const rp = routePath.current;
    const mp = revealPath.current;
    if (!el || !rp || !mp) return;
    // On a laptop the journey has the part of the window beside the card, not all of it
    const area = cam.current ?? el;
    const wide = window.matchMedia?.(WIDE_WELCOME).matches ?? false;
    const W = area.clientWidth;
    const H = el.clientHeight;
    // The opening plays in the space above the welcome panel
    const open = openingLayout(H, wide ? 0 : (sheet.current?.offsetHeight ?? 0), wide ? 1.35 : 1);
    el.style.setProperty("--y0", `${open.y0}px`);
    el.style.setProperty("--y1", `${open.y1}px`);
    el.style.setProperty("--y2", "96px");
    el.style.setProperty("--os", String(open.scale));
    el.style.setProperty("--oy", `${open.mid}px`);
    el.style.setProperty("--ox", `${area.offsetLeft + W / 2}px`);
    const { start: y0, first, gap, pinAt, scale: sc } = routeLayout(H, wide, 234 * (wide ? open.scale : 1));
    const pts = STOPS.map((s, k) => ({ x: s.x * W, y: first + k * gap }));
    const side = (x: number) => (x < W / 2 ? -1 : 1);
    const segs = [`C ${W / 2} ${y0 + 160} ${pts[0].x - side(pts[0].x) * 0.5 * W} ${pts[0].y + 30} ${pts[0].x} ${pts[0].y}`];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1];
      const b = pts[k];
      segs.push(
        k === FINAL
          ? `C ${a.x + side(a.x) * 0.3 * W} ${a.y + 40} ${b.x} ${b.y + 220} ${b.x} ${b.y}` // rises into the O
          : `C ${a.x + side(a.x) * 0.3 * W} ${a.y + 34} ${b.x - side(b.x) * 0.5 * W} ${b.y + 34} ${b.x} ${b.y}`,
      );
    }
    const start = `M ${W / 2} ${y0}`;
    // How far along the route each stop is
    const cum = segs.map((_, k) => {
      rp.setAttribute("d", `${start} ${segs.slice(0, k + 1).join(" ")}`);
      return rp.getTotalLength();
    });
    const d = `${start} ${segs.join(" ")}`;
    rp.setAttribute("d", d);
    mp.setAttribute("d", d);
    const L = cum[cum.length - 1];
    mp.style.strokeDasharray = `${L} ${L}`;
    const g: Geo = { W, H, sc, pinAt, L, cum, pts, height: pts[FINAL].y + 600 };
    const e = eng.current;
    // Keep the dot at its stop when the screen is resized or rotated
    if (e.cur >= 0 && !e.anim) e.drawn = cum[e.cur];
    e.geo = g;
    setGeo(g);
  }, [STOPS]);

  const arrive = useCallback((k: number) => {
    const e = eng.current;
    e.cur = k;
    setCur(k);
    if (k === FINAL) e.timers.push(setTimeout(() => leave(false), e.still ? 0 : 900));
    // Unless the person has already moved on ("Get started" pressed just as the dot arrived)
    else e.timers.push(setTimeout(() => e.cur === k && !e.anim && setPanel(k), e.still ? 0 : 180));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Move the dot along the route to stop k (forwards or backwards), then show that stop's panel.
   * `now`: don't wait for a move already under way ("Get started" pressed during the opening).
   */
  const travelTo = useCallback(
    (k: number, now = false) => {
      const e = eng.current;
      const g = e.geo;
      if (!g || (e.anim && !now)) return;
      e.anim = null;
      // The welcome panel stays up while the opening carries the dot to the first landmark
      if (k > 0 || e.cur >= 0) setPanel(null);
      const from = e.drawn;
      const to = g.cum[k];
      if (e.still) {
        e.drawn = to;
        return arrive(k);
      }
      const dur = Math.min(now ? 1100 : 1900, Math.max(850, Math.abs(to - from) * 1.15));
      const t0 = performance.now();
      if (to < from) {
        e.cur = k;
        setCur(k);
      }
      e.anim = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        e.drawn = from + (to - from) * ease(p);
        // Light up each landmark as the dot passes it
        if (to > from) {
          const reached = g.cum.findIndex((c) => c > e.drawn + 1) - 1;
          if (reached > e.cur && reached < k) {
            e.cur = reached;
            setCur(reached);
          }
        }
        if (p >= 1) {
          e.anim = null;
          e.drawn = to;
          arrive(k);
        }
      };
    },
    [arrive],
  );

  const startJourney = useCallback(() => {
    const e = eng.current;
    if (e.journey) return;
    e.timers.forEach(clearTimeout);
    e.timers = [];
    setPhase(2);
    e.timers.push(
      setTimeout(
        () => {
          e.journey = true;
          setPhase(3);
          travelTo(0);
        },
        e.still ? 0 : 700,
      ),
    );
  }, [travelTo]);

  const leave = useCallback(
    (code: boolean) => {
      const e = eng.current;
      if (e.left) return;
      e.left = true;
      markIntroSeen();
      onDone({ code });
    },
    [onDone],
  );

  useEffect(() => {
    const e = eng.current;
    e.still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    layout();
    let raf = 0;
    const frame = (now: number) => {
      const g = e.geo;
      const rp = routePath.current;
      if (g && rp && revealPath.current && cam.current) {
        e.anim?.(now);
        revealPath.current.style.strokeDashoffset = String(g.L - e.drawn);
        const p = rp.getPointAtLength(Math.max(0.01, e.drawn));
        head.current?.setAttribute("transform", `translate(${p.x} ${p.y})`);
        head.current?.setAttribute("opacity", e.journey ? "1" : "0");
        const target = e.journey ? Math.min(0, g.H * g.pinAt - p.y) : 0;
        e.camY = e.still ? target : e.camY + (target - e.camY) * 0.11;
        cam.current.style.transform = `translateY(${e.camY.toFixed(1)}px)`;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    if (e.still) startJourney();
    else {
      // Hello comes in while the O finishes its lap, so the first screen arrives sooner
      e.timers.push(setTimeout(() => setPhase((p) => Math.max(p, 1)), 2200));
      e.timers.push(setTimeout(startJourney, 3300));
    }
    const onResize = () => {
      if (!e.anim) layout();
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      e.timers.forEach(clearTimeout);
      window.removeEventListener("resize", onResize);
    };
  }, [layout, startJourney]);

  const next = () => travelTo(Math.min(FINAL, eng.current.cur + 1));
  /** The main button works from the first moment: pressed during the opening, the route starts from there */
  const getStarted = () => {
    const e = eng.current;
    if (!e.journey) {
      e.timers.forEach(clearTimeout);
      e.timers = [];
      e.journey = true;
      setPhase(3);
    }
    travelTo(1, true);
  };
  const back = () => {
    if (eng.current.cur > 0) travelTo(eng.current.cur - 1);
  };
  // The phone's Back button: the question before, as the arrow at the top. On the welcome panel it leaves the app.
  useBack(() => {
    const e = eng.current;
    if (e.left || (e.cur <= 0 && !e.anim)) return false;
    if (!e.anim) back();
    return true;
  });
  const whoAs = WHO.find((w) => w.id === who)?.as;
  const picked = PAINS.filter((p) => pains.includes(p.id));
  const covered = [...picked.slice(0, 3)];
  for (const id of ["import", "plan", "split"] as const) if (covered.length < 3 && !covered.some((p) => p.id === id)) covered.push(PAINS.find((p) => p.id === id)!);

  // While a panel slides away its content stays, so the sheet doesn't empty mid-move
  const lastPanel = useRef(0);
  if (panel !== null) lastPanel.current = panel;
  const view = panel ?? lastPanel.current;

  const cta = "w-full min-h-[52px] rounded-full t-body font-semibold transition active:scale-[0.98] flex items-center justify-center gap-2";
  const sc = geo?.sc ?? 1;

  return (
    <div ref={stage} className={cn("ij-stage", phase >= 1 && "ij-hello", phase >= 2 && "ij-lift", phase >= 3 && "ij-journey")} onClick={() => phase < 3 && startJourney()}>
      <div className="ij-halo" aria-hidden />

      <div ref={cam} className="ij-cam" style={geo ? { height: geo.height } : undefined}>
        <div ref={intro} className="ij-intro">
          <svg className="ij-o" viewBox="0 0 40 40" role="img" aria-label="Orbit">
            <path className="ij-o-ring" pathLength={1} d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" />
            <circle className="ij-o-core" cx="20" cy="20" r="10.17" fill="#E9C46A" />
            <g className="ij-o-moon">
              <g className="ij-o-lap">
                <circle cx="29.04" cy="4.34" r="3.39" fill="#fff" />
              </g>
            </g>
          </svg>
          <h1 className="ij-hl">
            <span>Hello!</span>
            <span>I&apos;m Orbit</span>
          </h1>
        </div>

        <svg className="ij-route" width={geo?.W ?? 0} height={geo?.height ?? 0} aria-hidden>
          <defs>
            <mask id="ij-reveal" maskUnits="userSpaceOnUse">
              <path ref={revealPath} fill="none" stroke="#fff" strokeWidth="16" strokeLinecap="round" />
            </mask>
            <radialGradient id="ij-head-glow">
              <stop offset="0" stopColor="#E9C46A" stopOpacity=".6" />
              <stop offset="1" stopColor="#E9C46A" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path ref={routePath} className="ij-route-line" mask="url(#ij-reveal)" />
          <g ref={head} opacity="0">
            <circle r="20" fill="url(#ij-head-glow)" />
            <circle r="5.5" fill="#FBF3DC" />
          </g>
        </svg>

        {geo &&
          STOPS.map((s, k) => {
            const state = cn(k <= cur && "ij-on", k < cur && "ij-past", k === cur && "ij-here");
            const h = s.h * sc;
            return s.img ? (
              <div key={k} className={cn("ij-lm", state)} style={{ left: geo.pts[k].x, top: geo.pts[k].y - h - 17 }}>
                <span className="ij-glow" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/intro/${s.img}.svg`} alt="" style={{ height: h }} />
                <span className="ij-pin" />
                <span className="ij-lbl">
                  <b>{s.name}</b>
                  <small>{s.place}</small>
                </span>
              </div>
            ) : (
              <div key={k} className={cn("ij-lm ij-final", state)} style={{ left: geo.pts[k].x, top: geo.pts[k].y - h + 6 }}>
                <span className="ij-glow" />
                <svg className="ij-lm-mark" style={{ width: h, height: h }} viewBox="0 0 40 40" aria-hidden>
                  {MARK}
                </svg>
              </div>
            );
          })}
      </div>

      {/* Top bar: back, where you are, skip */}
      <div className="absolute top-0 inset-x-0 px-4 pt-[calc(var(--safe-t)+0.75rem)] flex items-center gap-3 z-10">
        <button type="button" onClick={(e) => (e.stopPropagation(), back())} aria-label="Back" disabled={!(cur > 0 && cur < FINAL && panel !== null)} className={cn("w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center transition", cur > 0 && cur < FINAL && panel !== null ? "opacity-100" : "opacity-0 pointer-events-none")}>
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <div className={cn("flex-1 flex items-center justify-center gap-1.5 transition-opacity", phase >= 3 ? "opacity-100" : "opacity-0")} aria-hidden>
          {STOPS.map((_, k) => (
            <i key={k} className={cn("h-1.5 rounded-full transition-all duration-300", k === cur ? "w-5 bg-gold-400" : k < cur ? "w-1.5 bg-gold-400/70" : "w-1.5 bg-white/25")} />
          ))}
        </div>
        <button type="button" onClick={(e) => (e.stopPropagation(), leave(false))} className="min-h-10 px-3 rounded-full t-label font-semibold text-hero-muted hover:text-white transition">
          Skip
        </button>
      </div>

      {/* One panel per landmark */}
      <div ref={sheet} className={cn("ij-panel", panel !== null && "ij-show")} onClick={(e) => e.stopPropagation()} aria-live="polite">
        {view === 0 && (
          <>
            <h2 className="t-hero leading-[1.1] font-extrabold tracking-tight">
              Let&apos;s travel, <span className="text-gold-400">together.</span>
            </h2>
            <p className="mt-2 t-body text-hero-muted">Plan together, split costs, and keep tickets and photos in one place for your group.</p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button type="button" onClick={getStarted} className={cn(cta, "bg-gold-400 text-ongold")}>
                Get started
              </button>
              <button type="button" onClick={() => leave(true)} className={cn(cta, "border-[1.5px] border-gold-400/55 text-white")}>
                I have an invite code
              </button>
              <button type="button" onClick={() => leave(false)} className={cn(cta, "min-h-11 text-hero-muted font-bold")}>
                I already have an account
              </button>
            </div>
          </>
        )}

        {view === 1 && (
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
                    eng.current.timers.push(setTimeout(next, eng.current.still ? 0 : 420)); // picking an answer moves the dot on
                  }}
                  className={cn("min-h-[58px] px-3 rounded-2xl border-[1.5px] flex items-center gap-2.5 text-left t-body font-semibold transition", leadsToAgency(w.id) && "col-span-2", who === w.id ? "border-gold-400 bg-gold-400/15" : "border-white/15 bg-white/5")}
                >
                  <Glyph d={WHO_GLYPH[w.id]} className="w-5 h-5 shrink-0 text-gold-400" />
                  {w.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={next} className={cn(cta, "mt-2 min-h-11 text-hero-muted font-bold")}>
              Skip this
            </button>
          </>
        )}

        {view === 2 && (
          <>
            <h2 className="t-display leading-tight font-extrabold tracking-tight">What&apos;s the hardest part of a group trip?</h2>
            <p className="mt-1 t-label text-hero-muted">Pick as many as you like</p>
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              {PAINS.map((p) => {
                const on = pains.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPains((x) => (on ? x.filter((id) => id !== p.id) : [...x, p.id]))}
                    className={cn("min-h-[54px] px-2.5 rounded-2xl border-[1.5px] flex items-center gap-2 text-left t-label font-semibold transition", on ? "border-gold-400 bg-gold-400/15" : "border-white/15 bg-white/5")}
                  >
                    <Glyph d={p.d} className="w-[18px] h-[18px] shrink-0 text-gold-400" />
                    {p.ask}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={next} className={cn(cta, "mt-4 bg-gold-400 text-ongold")}>
              Continue
            </button>
          </>
        )}

        {view === 3 && (
          <>
            <h2 className="t-display leading-tight font-extrabold tracking-tight">{whoAs ? `Made for trips with ${whoAs}` : "Orbit has it covered"}</h2>
            <p className="mt-1 t-label text-hero-muted">{leadsToAgency(who) ? "Sign in next, then set up your agency" : picked.length ? "What you picked comes first" : "Here's what it does for your group"}</p>
            <ul className="mt-3.5 flex flex-col gap-2">
              {covered.map((p) => (
                <li key={p.id} className="px-3 py-2.5 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-gold-400/15 text-gold-400 flex items-center justify-center shrink-0">
                    <Glyph d={p.d} className="w-[18px] h-[18px]" />
                  </span>
                  <span className="min-w-0">
                    <span className="block t-body font-semibold">{p.t}</span>
                    <span className="block t-label text-hero-muted">{p.id === "split" ? (inIndia() ? "Settle up by UPI in one tap" : "See who owes whom, in any currency") : p.s}</span>
                  </span>
                </li>
              ))}
            </ul>
            {picked.length > 3 && <p className="mt-2 t-label text-hero-muted">Plus {picked.length - 3} more you picked, ready when you need them.</p>}
            <button type="button" onClick={next} className={cn(cta, "mt-4 bg-gold-400 text-ongold")}>
              Continue
            </button>
          </>
        )}
      </div>
    </div>
  );
}
