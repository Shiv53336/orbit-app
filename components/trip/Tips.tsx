"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { agencyTrips } from "@/lib/agency";
import { hasDates, tripPhase } from "@/lib/dates";
import { useMyTrips } from "@/lib/hooks";
import { endTips, friendAt, LAST_WORDS, tipDone, tipsDone, tipsFor, tipsSeen, type Box, type Tip, type TipSet } from "@/lib/tips";
import type { TabKey } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { reducedMotion } from "../ui/motion";
import { OVERLAY_ROOT_ID } from "../ui/Sheet";
import { useTripData } from "./TripContext";
import "./tips.css";

/** The friend, the words and Skip, in px */
const FRIEND = 142;
const LOOK_MS = 160;
/** A thing that is not on the screen after this long is left out */
const GIVE_UP_MS = 2600;
/** As long as tp-bye in tips.css */
const BYE_MS = 3200;

/**
 * Tips on a person's first trip (lib/tips.ts). One real button is lit at a time and tapping it does what it always does;
 * the next tip waits until whatever that opened is closed again. Skip ends them, and nobody gets them twice.
 */
export function Tips({ tab }: { tab: TabKey }) {
  const { trip, user } = useTripData();
  // Tour leaders help on somebody else's trip: the agency's own person gets the agency's tips
  const set: TipSet | null = !trip.agency ? "trip" : trip.agency.ownerId === user.id ? "agency" : trip.agency.leaders?.includes(user.id) ? null : "trip";
  const over = hasDates(trip) && tripPhase(trip, new Date()).phase === "done";
  const [seen, setSeen] = useState(() => !set || tipsSeen(user.id, set));
  const end = useCallback(() => setSeen(true), []);
  if (!set || over || seen) return null;
  return <FirstTrip set={set} tab={tab} onEnd={end} />;
}

/** Follows the person's trips only until it is known whether this is their first */
function FirstTrip({ set, tab, onEnd }: { set: TipSet; tab: TabKey; onEnd: () => void }) {
  const { user } = useTripData();
  const trips = useMyTrips(user.id);
  const [first, setFirst] = useState(false);
  useEffect(() => {
    if (first || !trips) return;
    const run = agencyTrips(trips, user.id).length;
    if ((set === "agency" ? run : trips.length - run) <= 1) return setFirst(true);
    endTips(user.id, set);
    onEnd();
  }, [trips, first, set, user.id, onEnd]);
  return first ? <Pointing set={set} tab={tab} onEnd={onEnd} /> : null;
}

/** A sheet or a page is over the trip, or Orbit is not on the screen */
const covered = () => (document.getElementById(OVERLAY_ROOT_ID)?.childElementCount ?? 0) > 0 || document.hidden;

/** How much larger than usual the phone's text is */
const bigger = () => Math.max(1, (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16);

const seenOn = (el: Element | null | undefined): el is HTMLElement => {
  if (!(el instanceof HTMLElement) || el.closest("[inert]")) return false;
  const r = el.getBoundingClientRect();
  return r.width > 8 && r.height > 8;
};

function Pointing({ set, tab, onEnd }: { set: TipSet; tab: TabKey; onEnd: () => void }) {
  const { trip, user, canEdit } = useTripData();
  const joined = trip.members.filter((m) => m.userId && m.userId !== trip.agency?.ownerId).length > (set === "agency" ? 0 : 1);
  const planned = trip.days.some((d) => d.stops.length > 0);
  // The tips are chosen once, so the dots don't change under the person
  const [tips] = useState<Tip[]>(() => {
    const done = tipsDone(user.id, set);
    return tipsFor({ set, canEdit, planned, joined }).filter((t) => !done.includes(t.id));
  });
  const [at, setAt] = useState(0);
  const [lit, setLit] = useState<(Box & { round: number }) | null>(null);
  const [nudge, setNudge] = useState(0);
  const layer = useRef<HTMLDivElement>(null);
  const target = useRef<{ el: HTMLElement; way: boolean } | null>(null);
  const tip = tips[at] as Tip | undefined;
  const bye = !tip;
  const end = useCallback(() => {
    endTips(user.id, set);
    onEnd();
  }, [user.id, set, onEnd]);

  // Look for the thing to light, and keep the light on it. Nothing is lit while a sheet or a page is over the trip.
  useEffect(() => {
    if (!tip) return;
    const frame = layer.current?.parentElement;
    if (!frame) return;
    let missing = 0;
    let last = "";
    let brought: Element | null = null;
    let calm = 0;
    if (tip.tab === "itinerary") patchTripUI(trip.id, { planView: "plan" });
    const look = () => {
      if (covered()) {
        target.current = null;
        missing = calm = 0;
        last = "";
        return setLit(null);
      }
      const way = !!tip.tab && tip.tab !== tab;
      const names = way ? [`[data-tab="${tip.tab}"]`] : tip.at;
      const el = names.flatMap((n) => [...frame.querySelectorAll(n)]).find(seenOn);
      if (!el) {
        target.current = null;
        setLit(null);
        missing += LOOK_MS;
        if (missing > GIVE_UP_MS) setAt((i) => i + 1);
        return;
      }
      missing = 0;
      if (brought !== el) {
        brought = el;
        calm = 0;
        if (!el.closest("nav, .pp-bar")) {
          const m = el.closest("main")?.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          // Clear of the bars at the top and the foot, with room for the friend
          if (m && (r.top < m.top + 120 || r.bottom > m.bottom - 90)) el.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
        }
      }
      const r = el.getBoundingClientRect();
      const f = frame.getBoundingClientRect();
      const now = [r.left - f.left, r.top - f.top, r.width, r.height].map(Math.round);
      if (now.join() !== last) {
        last = now.join();
        calm = 0;
        // It is moving (a scroll, a card that opens): the light waits, unless it is on already
        return;
      }
      if (++calm < 2) return;
      target.current = { el, way };
      const p = 6;
      const css = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 14;
      const next = { left: now[0] - p, top: now[1] - p, width: now[2] + 2 * p, height: now[3] + 2 * p, round: Math.min(css + p, (now[3] + 2 * p) / 2) };
      setLit((was) => (was && was.left === next.left && was.top === next.top && was.width === next.width && was.height === next.height ? was : next));
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [tip, tab, trip.id]);

  // The lit thing is the real one: its tap goes on
  useEffect(() => {
    if (!tip) return;
    const tapped = (e: MouseEvent) => {
      const t = target.current;
      if (!t || !(e.target instanceof Node) || !t.el.contains(e.target)) return;
      target.current = null;
      setLit(null);
      if (t.way) return;
      tipDone(user.id, set, tip.id);
      setAt((i) => i + 1);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && target.current) end();
    };
    document.addEventListener("click", tapped, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", tapped, true);
      document.removeEventListener("keydown", key);
    };
  }, [tip, user.id, set, end]);

  // After the last one, once what it opened is closed again: a word, and gone. Nothing was shown: nothing to say either
  const any = useRef(false);
  if (lit) any.current = true;
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!bye) return;
    endTips(user.id, set);
    if (!any.current) return onEnd();
    if (clear) {
      const t = setTimeout(onEnd, BYE_MS);
      return () => clearTimeout(t);
    }
    const t = setInterval(() => !covered() && setClear(true), LOOK_MS * 2);
    return () => clearInterval(t);
  }, [bye, clear, user.id, set, onEnd]);

  const height = layer.current?.clientHeight ?? 0;
  const friend = (say: string, where?: CSSProperties) => (
    <div className="tp-friend" style={where}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={set === "agency" ? "/art/tip-guide.webp" : "/art/tip-friend.webp"} alt="" draggable={false} />
      <div className="tp-words">
        <p role="status">{say}</p>
        {!bye && (
          <div className="tp-foot">
            <span className="tp-dots" aria-hidden>
              {tips.map((t, i) => (
                <i key={t.id} data-on={i === at || undefined} />
              ))}
            </span>
            <button type="button" onClick={end}>
              Skip
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div ref={layer} className="tp-layer" data-tips={bye && clear ? "bye" : lit ? "on" : "wait"}>
      {tip && lit && (
        <>
          {/* Taps beside the lit thing do nothing but show it again */}
          {[
            { left: 0, right: 0, top: 0, height: Math.max(0, lit.top) },
            { left: 0, right: 0, top: lit.top + lit.height, bottom: 0 },
            { left: 0, width: Math.max(0, lit.left), top: lit.top, height: lit.height },
            { left: lit.left + lit.width, right: 0, top: lit.top, height: lit.height },
          ].map((s, i) => (
            <div key={i} aria-hidden className="tp-shut" style={s} onClick={() => setNudge((n) => n + 1)} />
          ))}
          <div aria-hidden className="tp-hole" style={{ left: lit.left, top: lit.top, width: lit.width, height: lit.height, borderRadius: lit.round }}>
            <i key={nudge} data-nudge={nudge > 0 || undefined} style={{ borderRadius: lit.round }} />
          </div>
          {friend(tip.say, friendAt(lit, height, FRIEND * bigger()))}
        </>
      )}
      {bye && clear && <div className="tp-bye">{friend(LAST_WORDS[set])}</div>}
    </div>
  );
}
