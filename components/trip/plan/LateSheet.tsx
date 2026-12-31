"use client";

import { useEffect, useMemo, useState } from "react";
import { aheadNow, atRisk, canSkip, firstChoice, firstRisk, lateChoices, latestSafeExit, ruleSuggestions, shiftPlan, shutBy, timePassed, type LateFix, type LateSuggestion } from "@/lib/cutoff";
import { dayDate, fmtDuration, fmtMinutes, minutesOf, sortStops, tripPhase } from "@/lib/dates";
import { clock } from "@/lib/dayTimes";
import { oneLine } from "@/lib/homeTrip";
import { aiLateAdvice } from "@/lib/late/ai";
import { lateSoFar } from "@/lib/lateDay";
import { travellers } from "@/lib/agency";
import { useOnline } from "@/lib/hooks";
import { currentTrip, editStop, moveStopToDay, setTimes, undoAll } from "@/lib/ops";
import { openUnlock } from "@/lib/paywall";
import { dayStay, stopPlace, usePlanEnglish } from "@/lib/planText";
import { nowAndWas, sayDay } from "@/lib/planWords";
import { tripHasPro } from "@/lib/plans";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import { going, SKIP } from "@/lib/skipped";
import { tripMinutes } from "@/lib/tripClock";
import type { Stop } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";
import { bedStop, fitWords, lateBy, leaveSentence, trainWords } from "./late";

/** On another day there is no clock to go by */
const PREVIEW = [15, 30, 60, 90];

/**
 * "How late are you?" Pick how late the group is; Orbit shows each stop's new time, checks every closing time and
 * suggests fixes (Gemini when it's available, its own rules otherwise). On the day itself one tap shifts the rest
 * of the day for everyone, with Undo. Other days get a read-only preview. A train does not wait: it and the day after
 * it keep their times (lib/cutoff.ts shiftPlan).
 */
export function LateSheet({ day, onClose }: { day: number; onClose: () => void }) {
  const { trip, user, docs } = useTripData();
  const online = useOnline();
  const [en] = usePlanEnglish(trip);
  // Read once: the times must not change under the thumb while the sheet is open
  const [now, setNow] = useState(() => new Date());
  const phase = tripPhase(trip, now);
  const isToday = phase.phase === "live" && phase.day === day;
  const nowMin = isToday ? tripMinutes(trip, now) : null;
  // Today, a stop the group has clearly left is not shifted or checked, even if nobody ticked it (lib/cutoff.ts aheadNow)
  const stops = useMemo(() => {
    const all = sortStops(going(trip.days[day - 1]?.stops ?? []));
    return nowMin === null ? all : aheadNow(all, nowMin);
  }, [trip.days, day, nowMin]);
  // How late the group really is comes first, and nothing less than that is offered
  const { late, options } = useMemo(() => {
    const behind = nowMin === null ? 0 : lateBy(stops, nowMin, en);
    return { late: behind, options: nowMin === null ? PREVIEW : lateChoices(stops, behind, nowMin) };
  }, [stops, nowMin, en]);
  const [picked, setPicked] = useState<number | null>(null);
  const delay = picked && options.includes(picked) ? picked : firstChoice(options, late);
  /** What the group's own plan says about leaving late that day */
  const says = trip.days[day - 1]?.late?.trim() ?? "";
  const [allSaid, setAllSaid] = useState(false);
  const [applied, setApplied] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const nextDay = day < trip.days.length ? day + 1 : null;
  const stay = trip.days[day - 1] ? dayStay(trip.days[day - 1], en) : "";
  const nameOf = (s: Stop) => stopPlace(s, en);

  // Orbit's own suggestions, then Gemini's when they arrive for this delay
  const rules = useMemo(() => ruleSuggestions(stops, delay, nextDay, nowMin, (s) => stopPlace(s, en)), [stops, delay, nextDay, nowMin, en]);
  const plain = useMemo(() => shiftPlan(stops, delay, [], nextDay, nowMin), [stops, delay, nextDay, nowMin]);
  const [ai, setAi] = useState<{ delay: number; list: LateSuggestion[] } | null>(null);
  const [asking, setAsking] = useState(false);
  // Gemini doesn't know that a train can't move: with one to catch, Orbit's own suggestions stand
  const askAi = rules.length > 0 && !plain.missed;
  // AI suggestions are a Pro feature; a free trip shows Orbit's own (lib/plans.ts)
  const aiAllowed = tripHasPro(trip);
  useEffect(() => {
    if (!isToday || !askAi || !aiAllowed) return;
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
  }, [delay, isToday, askAi]);
  // Time won back at a stop that keeps its time changes nothing
  const useful = ai && ai.delay === delay && askAi ? ai.list.filter((x) => plain.kept.some((k) => k.stop.id === x.stopId && !k.stays && (x.kind !== "skip" || canSkip(k.stop)))) : [];
  const fromAi = useful.length ? useful : null;
  const suggestions = fromAi ?? rules;
  const fixes: LateFix[] = suggestions.filter((x) => applied.includes(x.id));
  const plan = shiftPlan(stops, delay, fixes, nextDay, nowMin);
  const changed = plan.kept.filter((k) => k.eta !== minutesOf(k.stop.time));
  /** With a train next there is no stop before it to move; late in the evening nothing may fit any more */
  const nothing = !changed.length && !fixes.length;
  const train = trainWords(plan, nameOf);
  const fit = fitWords(plan, fixes.length > 0);
  const onTime = nowMin === null || plan.missed ? null : leaveSentence(trip, now, en);
  const checks = new Map(plan.outcome.checks.map((c) => [c.stop.id, c]));
  // The stop that has it worst, and the one the first suggestion is about
  const risk = firstRisk(plan);
  // Once the picked fixes make everything fit, the other suggestions speak of a plan that no longer is
  const offered = risk || plan.missed ? suggestions : suggestions.filter((x) => applied.includes(x.id));
  const exit = isToday ? null : latestSafeExit(stops);
  const last = plan.outcome.last;
  // The bed is where the group checks in, not the last line of the day ("Sleep early")
  const bed = stay ? bedStop(plan.kept.map((k) => k.stop)) : null;
  const bedAt = bed && plan.kept.find((k) => k.stop === bed)!.eta;
  /** The last words: when to leave, and when the group is at its bed for the night */
  const foot = [
    onTime ?? (exit ? `Be at ${nameOf(stops.find((s) => !s.done)!)} by ${fmtMinutes(exit.minutes)} at the latest, ${exit.fixed ? `to be in time for ${nameOf(exit.bottleneck)}` : "and nothing closes on you"}.` : ""),
    bedAt ? `You reach ${stay} around ${fmtMinutes(bedAt)}.` : last && stay && !isRest(last.stop) ? `You reach ${stay} after ${fmtMinutes(minutesOf(last.stop.time))}.` : "",
    stops.every((s) => !s.closesAt) ? "Tip: add a closing time to a stop with a last entry or a last boat, and Orbit warns you before you miss it." : "",
  ]
    .filter(Boolean)
    .join(" ");
  const rows = stops
    .filter((s) => !s.done && [...plan.kept.map((k) => k.stop), ...plan.skipped, ...plan.moved.map((m) => m.stop)].includes(s))
    .map((s) => {
      const k = plan.kept.find((x) => x.stop.id === s.id);
      const c = checks.get(s.id);
      return { s, to: k ? k.eta : null, fixed: !!k?.fixed, here: s === plan.at, away: plan.moved.find((m) => m.stop.id === s.id)?.toDay ?? null, c: c && atRisk(c) ? c : null };
    });

  function toggle(id: string) {
    setApplied((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  }

  /** Writes the shifted times, skips and moves; Undo puts every stop back as it was. A skipped stop stays in the day (lib/skipped.ts). */
  async function shiftDay() {
    // Open for a while, and a new time is behind us now: show the day as it is, and ask again
    const clockNow = new Date();
    if (timePassed(plan, tripMinutes(trip, clockNow))) {
      setNow(clockNow);
      return toast("Some of those times have passed. Check the new ones");
    }
    setBusy(true);
    const after = Object.fromEntries(changed.map((k) => [k.stop.id, clock(k.eta)]));
    // How late the group is once the fixes have won their time back, and the most any stop moves
    const won = fixes.reduce((t, f) => t + f.minutes, 0);
    const still = changed.length ? Math.max(0, delay - won) : 0;
    const most = Math.max(0, ...changed.map((k) => k.eta - minutesOf(k.stop.time)));
    try {
      // What the day was moved by before counts too: 30 minutes and then 15 more is 45
      const was = (await currentTrip(trip.id))?.lastShift ?? null;
      const shift = { by: user.id, day, minutes: most, total: lateSoFar({ lastShift: was }, day) + still, ...(plan.skipped.length ? { skipped: plan.skipped.length } : {}), stops: changed.length + plan.moved.length + plan.skipped.length, at: Date.now() };
      const undo = [await setTimes(trip.id, day, after, { lastShift: shift })];
      notifyTrip(trip.id, "shift");
      for (const m of plan.moved) undo.push(await moveStopToDay(trip.id, m.stop.id, m.toDay, docs));
      for (const st of plan.skipped) undo.push(await editStop(trip.id, st, day, SKIP, null, docs));
      onClose();
      const people = travellers(trip).length;
      const done = people < 2 ? (most ? `Today moved by ${fmtDuration(most)}` : "Plan updated") : online ? `Plan updated for all ${people} of you` : "Plan updated on this phone. The others get it when you're online";
      toast(done, {
        label: "Undo",
        run: async () => {
          await undoAll(undo)();
          // How late the day already was before this
          const now = await currentTrip(trip.id);
          if (now?.lastShift?.at === shift.at) await repo().updateTrip(trip.id, { lastShift: was }, now);
        },
      });
    } catch (e) {
      toastError(`Couldn't save: ${(e as Error).message}`);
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
          <PaperButton tone="navy" className="w-full" loading={busy} disabled={!rows.length || nothing} onClick={() => void shiftDay()}>
            Update today&apos;s plan
          </PaperButton>
        ) : undefined
      }
    >
      <div>
        <p className="pl-p">
          {!isToday && "A preview. On the day itself you can shift the plan in one tap. "}
          {plan.hold ? `${nameOf(plan.hold)} keeps its time${nothing ? ", so there is nothing to move." : ". What comes before it moves with you."}` : isToday && (nothing ? (rows.some((r) => !r.here && !r.fixed) ? "It is too late in the day to move the rest." : "There is nothing left today to move.") : "The rest of today moves with you.")}
        </p>
        {options.length > 0 && (
          <div className="pl-lc" role="group" aria-label="How late">
            {options.map((m) => (
              <button key={m} type="button" onClick={() => setPicked(m)} aria-pressed={delay === m}>
                {fmtDuration(m)}
              </button>
            ))}
          </div>
        )}

        {says && (
          <div className="pl-tip pl-tsay">
            <p className={cn("whitespace-pre-line", !allSaid && "line-clamp-3")}>
              <b>The plan says:</b> {says}
            </p>
            {says.length > 130 && (
              <button type="button" onClick={() => setAllSaid(!allSaid)} aria-expanded={allSaid}>
                {allSaid ? "Less" : "More"}
              </button>
            )}
          </div>
        )}

        <div aria-live="polite">
          {!risk && !train && !nothing && <p className={fit.known ? "pl-fine" : "pl-p !mt-2 font-semibold !text-ink"}>{fit.text}</p>}
          {train && risk?.kind !== "closing" && <p className={cn("pl-p !mt-2 font-semibold", train.bad ? "!text-danger" : "!text-ink")}>{train.text}</p>}
          {risk?.kind === "closing" && (
            <p className="pl-p !mt-2 !text-ink font-semibold">
              {shutBy(risk.check) ? `${nameOf(risk.check.stop)} will be closed.` : `${nameOf(risk.check.stop)} gets tight.`} It closes at {oneLine(fmtMinutes(risk.check.closes))}, and you get there around {oneLine(fmtMinutes(risk.check.eta))}.
            </p>
          )}
        </div>
        {(offered.length > 0 || asking) && (
          <div className="pt-1">
            {(fromAi || asking) && (
              <p className="pl-p flex items-center gap-1.5">
                <Icon name="sparkles" className="w-4 h-4 shrink-0" strokeWidth={2} />
                {fromAi ? "Suggested by Orbit AI" : "Asking Orbit AI…"}
              </p>
            )}
            {offered.map((x) => {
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
            {!aiAllowed && isToday && askAi && (
              <button type="button" onClick={() => openUnlock(trip.id, "late_ai")} className="pl-link text-left">
                Smarter AI suggestions come with a Trip Pass or Orbit Pro
              </button>
            )}
          </div>
        )}

        <ul className="pl-lt pt-1.5" aria-label="New times">
          {rows.map(({ s, to, fixed, here, away, c }) => (
            <li key={s.id} className={cn(to === null && "pl-sk")}>
              <span className="relative">
                {nameOf(s)}
                {to !== null && !(here && !fixed) && to !== minutesOf(s.time) && <span className="sr-only">{nowAndWas(fmtMinutes(to), fmtMinutes(minutesOf(s.time)))}</span>}
                {fixed && <small>Fixed time</small>}
                {c && to !== null && <small className={cn(shutBy(c) && "pl-red")}>{shutBy(c) ? `Closes ${fmtMinutes(c.closes)}, missed` : `Closes ${fmtMinutes(c.closes)}, tight`}</small>}
              </span>
              {to === null ? (
                <b>{away ? `Day ${away}` : "Skip"}</b>
              ) : here && !fixed ? (
                <b>Now</b>
              ) : to === minutesOf(s.time) ? (
                <b>{fmtMinutes(to)}</b>
              ) : (
                <b aria-hidden>
                  <s>{fmtMinutes(minutesOf(s.time))}</s> {fmtMinutes(to)}
                </b>
              )}
            </li>
          ))}
        </ul>
        <p className="pl-p pt-1.5">{foot}</p>
      </div>
    </Sheet>
  );
}

const isRest = (s: Stop) => /\b(?:sleep|rest|relax|free time)\b/i.test(s.placeEn || s.place);
const doIt = (x: LateSuggestion) => (x.kind === "skip" ? "Skip it" : x.kind === "move" ? "Move it" : "Do it");
