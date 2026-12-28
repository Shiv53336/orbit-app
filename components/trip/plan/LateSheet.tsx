"use client";

import { useEffect, useMemo, useState } from "react";
import { latestSafeExit, ruleSuggestions, shiftPlan, TIGHT_MIN, type LateFix, type LateSuggestion } from "@/lib/cutoff";
import { dayDate, fmtMinutes, minutesOf, sortStops } from "@/lib/dates";
import { clock, fitDay } from "@/lib/dayTimes";
import { aiLateAdvice } from "@/lib/late/ai";
import { lateSoFar } from "@/lib/lateDay";
import { travellers } from "@/lib/agency";
import { currentTrip, deleteStop, linksOf, moveStopToDay, restoreStop } from "@/lib/ops";
import { openUnlock } from "@/lib/paywall";
import { dayStay, stopPlace, usePlanEnglish } from "@/lib/planText";
import { sayDay } from "@/lib/planWords";
import { tripHasPro } from "@/lib/plans";
import { notifyTrip } from "@/lib/push";
import { withTimes } from "@/lib/reorder";
import { repo } from "@/lib/repo";
import { fmtClimbTime } from "@/lib/track";
import type { Stop } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";

/** "1 hour", "30 min", "1 h 30 min" */
const say = (min: number) => (min === 60 ? "1 hour" : fmtClimbTime(min));

/**
 * "How late are you?" Pick how late the group is; Orbit shows each stop's new time, checks every closing time and
 * suggests fixes (Gemini when it's available, its own rules otherwise). On the day itself one tap shifts the rest
 * of the day for everyone, with Undo. Other days get a read-only preview.
 */
export function LateSheet({ day, stops, liveLate, onTime, isToday, onClose }: { day: number; stops: Stop[]; liveLate: number; /** "Leave by 10:55 AM for Sarnath", while the group is on time */ onTime: string | null; isToday: boolean; onClose: () => void }) {
  const { trip, user, docs, photos, expenses, bookings } = useTripData();
  const [en] = usePlanEnglish(trip);
  // What the clock says comes first; the plain steps follow
  const options = useMemo(() => [...(liveLate > 0 && ![15, 30, 60, 90].includes(liveLate) ? [liveLate] : []), 15, 30, 60, 90], [liveLate]);
  const [delay, setDelay] = useState(liveLate > 0 ? liveLate : 30);
  const [applied, setApplied] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const nextDay = day < trip.days.length ? day + 1 : null;
  const stay = trip.days[day - 1] ? dayStay(trip.days[day - 1], en) : "";
  const nameOf = (s: Stop) => stopPlace(s, en);

  // Orbit's own suggestions, then Gemini's when they arrive for this delay
  const rules = useMemo(() => ruleSuggestions(stops, delay, nextDay), [stops, delay, nextDay]);
  const [ai, setAi] = useState<{ delay: number; list: LateSuggestion[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const needsHelp = rules.length > 0;
  // AI suggestions are a Pro feature; a free trip shows Orbit's own (lib/plans.ts)
  const aiAllowed = tripHasPro(trip);
  useEffect(() => {
    if (!isToday || !needsHelp || !aiAllowed) return;
    let alive = true;
    setAsking(true);
    const t = setTimeout(() => {
      const next = nextDay ? sortStops(trip.days[nextDay - 1]?.stops ?? [])[0] : undefined;
      void aiLateAdvice({
        tripId: trip.id,
        day,
        delay,
        stops: stops.map((s) => ({ id: s.id, time: s.time, place: stopPlace(s, true), closesAt: s.closesAt ?? null, done: !!s.done })),
        nextDay,
        nextDayStart: next?.time ?? null,
        stay,
      }).then((list) => {
        if (!alive) return;
        setAsking(false);
        if (list && list.length) setAi({ delay, list });
      });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
      setAsking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delay, isToday, needsHelp]);
  const fromAi = ai && ai.delay === delay ? ai.list : null;
  const suggestions = fromAi ?? rules;
  const fixes: LateFix[] = suggestions.filter((x) => applied.includes(x.id));
  const plan = shiftPlan(stops, delay, fixes, nextDay);
  // The times that will be saved: stops pushed past the end of the day keep their order and stay apart (fitDay)
  const fitted = fitDay(plan.kept.map((k) => k.eta));
  const checks = new Map(plan.outcome.checks.map((c) => [c.stop.id, c]));
  const worst = [...plan.outcome.checks].sort((a, b) => a.buffer - b.buffer)[0];
  const risk = worst && worst.buffer < TIGHT_MIN ? worst : null;
  const exit = isToday ? null : latestSafeExit(stops);
  const last = plan.outcome.last;
  /** The last words: when to leave, and when the group is at its bed for the night */
  const foot = [
    onTime ? `${onTime}.` : exit ? `Latest safe exit: leave ${nameOf(stops.find((s) => !s.done)!)} by ${fmtMinutes(exit.minutes)}, and nothing closes on you.` : "",
    last && stay ? `You reach ${stay} after ${fmtMinutes(minutesOf(last.stop.time))}.` : "",
    stops.every((s) => !s.closesAt) ? "Tip: add a closing time to a stop with a last entry or a last boat, and Orbit warns you before you miss it." : "",
  ]
    .filter(Boolean)
    .join(" ");
  const rows = stops
    .filter((s) => !s.done)
    .map((s) => {
      const k = plan.kept.findIndex((x) => x.stop.id === s.id);
      const c = checks.get(s.id);
      return { s, to: k >= 0 ? fitted[k] : null, away: plan.moved.find((m) => m.stop.id === s.id)?.toDay ?? null, c: c && c.buffer < TIGHT_MIN ? c : null };
    });

  function toggle(id: string) {
    setApplied((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  }

  /** Writes the shifted times, skips and moves; Undo puts every stop back where it was. */
  async function shiftDay() {
    setBusy(true);
    const before = Object.fromEntries(plan.kept.map((k) => [k.stop.id, k.stop.time]));
    const after = Object.fromEntries(plan.kept.map((k, i) => [k.stop.id, clock(fitted[i])]));
    const skipped = plan.skipped.map((st) => ({ stop: st, links: linksOf(st.id, { docs, photos, expenses, bookings }) }));
    const moved = plan.moved;
    try {
      const fresh = await currentTrip(trip.id);
      if (!fresh) return;
      const shift = { by: user.id, day, minutes: delay, total: lateSoFar(fresh, day) + delay, stops: plan.kept.length + moved.length + skipped.length, at: Date.now() };
      await repo().updateTrip(trip.id, { days: withTimes(fresh.days, day, after), lastShift: shift }, fresh);
      notifyTrip(trip.id, "shift");
      for (const m of moved) await moveStopToDay(trip.id, m.stop.id, m.toDay, docs);
      for (const sk of skipped) {
        const now = await currentTrip(trip.id);
        if (now) await deleteStop(now, sk.stop.id, { docs, photos, expenses, bookings });
      }
      onClose();
      const people = travellers(trip).length;
      toast(people > 1 ? `Plan updated for all ${people} of you` : `Today moved by ${say(delay)}`, {
        label: "Undo",
        run: async () => {
          const now = await currentTrip(trip.id);
          if (now) await repo().updateTrip(trip.id, { days: withTimes(now.days, day, before), lastShift: now.lastShift?.at === shift.at ? null : (now.lastShift ?? null) }, now);
          for (const m of moved) await moveStopToDay(trip.id, m.stop.id, day, docs);
          for (const sk of skipped) await restoreStop(trip.id, day, sk.stop, sk.links);
        },
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="pl-sht">
          {isToday ? "How late are you?" : "If you run late"}
          {!isToday && <small>{sayDay(dayDate(trip, day))}</small>}
        </span>
      }
      footer={
        isToday ? (
          <PaperButton tone="navy" className="w-full" loading={busy} disabled={!rows.length} onClick={() => void shiftDay()}>
            Update today&apos;s plan
          </PaperButton>
        ) : undefined
      }
    >
      <div>
        <p className="pl-p">
          {isToday ? "The rest of today moves with you." : "A preview. On the day itself you can shift the plan in one tap."}
        </p>
        <div className="pl-lc" role="group" aria-label="How late">
          {options.map((m) => (
            <button key={m} type="button" onClick={() => setDelay(m)} aria-pressed={delay === m}>
              {say(m)}
            </button>
          ))}
        </div>

        <div aria-live="polite">
          {!risk && <p className="pl-fine">Everything still fits.</p>}
          {risk && (
            <p className="pl-p !mt-2 !text-ink font-semibold">
              {risk.buffer < 0 ? `${nameOf(risk.stop)} will be closed.` : `${nameOf(risk.stop)} gets tight.`} It closes at {fmtMinutes(risk.closes)}, and you get there around {fmtMinutes(risk.eta)}.
            </p>
          )}
        </div>
        {(suggestions.length > 0 || asking) && (
          <div className="pt-1">
            {(fromAi || asking) && (
              <p className="pl-p flex items-center gap-1.5">
                <Icon name="sparkles" className="w-4 h-4 shrink-0" strokeWidth={2} />
                {fromAi ? "Suggested by Orbit AI" : "Asking Orbit AI…"}
              </p>
            )}
            {suggestions.map((x) => {
              const on = applied.includes(x.id);
              return (
                <div key={x.id} className="pl-tip">
                  <p>
                    <b>{x.title}.</b> {x.why}
                  </p>
                  {isToday && (
                    <button type="button" onClick={() => toggle(x.id)} aria-pressed={on} aria-label={`${on ? "Undo" : doIt(x)}: ${x.title}`}>
                      {on ? "Undo" : doIt(x)}
                    </button>
                  )}
                </div>
              );
            })}
            {!aiAllowed && isToday && (
              <button type="button" onClick={() => openUnlock(trip.id, "late_ai")} className="pl-link text-left">
                Smarter AI suggestions come with a Trip Pass or Orbit Pro
              </button>
            )}
          </div>
        )}

        <ul className="pl-lt pt-1.5" aria-label="New times">
          {rows.map(({ s, to, away, c }) => (
            <li key={s.id} className={cn(to === null && "pl-sk")}>
              <span>
                {nameOf(s)}
                {c && to !== null && <small className={cn(c.buffer < 0 && "pl-red")}>{c.buffer < 0 ? `Closes ${fmtMinutes(c.closes)}, missed` : `Closes ${fmtMinutes(c.closes)}, tight`}</small>}
              </span>
              {to === null ? (
                <b>{away ? `Day ${away}` : "Skip"}</b>
              ) : to === minutesOf(s.time) ? (
                <b>{fmtMinutes(to)}</b>
              ) : (
                <>
                  <s>{fmtMinutes(minutesOf(s.time))}</s>
                  <b>{fmtMinutes(to)}</b>
                </>
              )}
            </li>
          ))}
        </ul>
        <p className="pl-p pt-1.5">{foot}</p>
      </div>
    </Sheet>
  );
}

const doIt = (x: LateSuggestion) => (x.kind === "skip" ? "Skip it" : x.kind === "move" ? "Move it" : "Do it");
