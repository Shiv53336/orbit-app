"use client";

import { useMemo, useState } from "react";
import { withUpdate } from "@/lib/agency";
import { guestsJoined } from "@/lib/crew";
import { aheadNow, atRisk, firstChoice, shiftPlan, shutBy } from "@/lib/cutoff";
import { fmtMinutes, fmtTime, minutesOf, sortStops } from "@/lib/dates";
import { oneLine } from "@/lib/homeTrip";
import { lateChoices, latePlan, laterPoints, lateSoFar, trainNext } from "@/lib/lateDay";
import { lateWords } from "@/lib/manage";
import { currentTrip } from "@/lib/ops";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { nowAndWas } from "@/lib/planWords";
import { notifyTrip } from "@/lib/push";
import { withTimes } from "@/lib/reorder";
import { repo } from "@/lib/repo";
import { tripMinutes } from "@/lib/tripClock";
import type { Day, MeetingPoint, Stop } from "@/lib/types";
import { PaperButton } from "../../paper";
import { lateBy, trainWords } from "../../trip/plan/late";
import { useTripData } from "../../trip/TripContext";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { toldLine } from "../UpdateSheet";
import { SheetTitle, many } from "./bits";
import { going } from "@/lib/skipped";

/** The points with these times instead of their own */
const withLeaves = (points: MeetingPoint[] | undefined, times: Record<string, string>) => (points ?? []).map((p) => (times[p.id] ? { ...p, leavesAt: times[p.id] } : p));

/** Of the times saved, those nobody has changed since: what Undo may put back */
function stillOurs<T extends { id: string }>(rows: T[], saved: Record<string, string>, was: Record<string, string>, timeOf: (row: T) => string | null | undefined): Record<string, string> {
  return Object.fromEntries(rows.flatMap((r) => (saved[r.id] && timeOf(r) === saved[r.id] ? [[r.id, was[r.id]]] : [])));
}
const stopsOf = (days: Day[], day: number) => days[day - 1]?.stops ?? [];

/**
 * Running late: how late, what that makes of the rest of today, and one button that moves the plan and tells
 * everyone. A stop that would be closed by then says so before anything is saved. The fixes for that (skip a stop,
 * move one to tomorrow) are on the Plan, in its own "Running late?", and it starts from the same delay as this one.
 */
export function LateSheet({ day, onMessage, onClose }: { day: number; /** Tell people without moving the plan */ onMessage: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [en] = usePlanEnglish(trip);
  // Read once: the list must not change under the thumb while the sheet is open
  const [nowMin, setNowMin] = useState(() => tripMinutes(trip, new Date()));
  const stops = useMemo(() => aheadNow(sortStops(going(trip.days[day - 1]?.stops ?? [])), nowMin), [trip.days, day, nowMin]);
  const { late, options } = useMemo(() => {
    const now = lateBy(stops, nowMin, en);
    return { late: now, options: lateChoices(stops, now, nowMin) };
  }, [stops, nowMin, en]);
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const by = picked && options.includes(picked) ? picked : firstChoice(options, late);
  const plan = by ? latePlan(stops, by, nowMin) : null;
  const closed = new Map(plan?.checks.filter(atRisk).map((c) => [c.stop.id, c]));
  const { joined, total } = guestsJoined(trip);
  const next = plan?.moved[0];
  const all = lateSoFar(trip, day) + by;
  const train = trainNext(stops, nowMin);
  // With nothing to move there may still be a train to catch
  const words = trainWords(plan ?? shiftPlan(stops, 0, [], null, nowMin), (s) => stopPlace(s, en), "Skip a stop before it, on the Plan.");
  const warning = words && (
    <p role="alert" className={cn("mg-say font-semibold", words.bad ? "!text-danger" : "!text-ink")}>
      {words.text}
    </p>
  );
  const when = (s: Stop) => `${stopPlace(s, en)} at ${oneLine(fmtTime(s.time))}`;

  async function send() {
    if (!plan || !next) return;
    // The sheet was open for a while and the first new time is behind us now: show the day as it is, and ask again
    const clockNow = tripMinutes(trip, new Date());
    if (minutesOf(next.time) < clockNow) {
      setNowMin(clockNow);
      return toast("Some of those times have passed. Check the new ones and send again");
    }
    setBusy(true);
    try {
      const fresh = (await currentTrip(trip.id)) ?? trip;
      const was = Object.fromEntries(plan.moved.map((x) => [x.stop.id, x.stop.time]));
      const times = Object.fromEntries(plan.moved.map((x) => [x.stop.id, x.time]));
      const at = Date.now();
      // The bus leaves later too: a meeting point still ahead today keeps in step with the plan
      const leaves = laterPoints(fresh.meetingPoints, day, by, nowMin, plan.hold);
      const left = Object.fromEntries((fresh.meetingPoints ?? []).map((p) => [p.id, p.leavesAt ?? ""]));
      const points = Object.keys(leaves).length > 0;
      const sum = lateSoFar(fresh, day) + by;
      const updates = withUpdate(fresh.updates, "late", `We are running ${lateWords(sum)} late. ${stopPlace(next.stop, en)} is now at ${fmtTime(next.time)}.`, user.id, at);
      const shift = { by: user.id, day, minutes: by, total: sum, stops: plan.moved.length, at };
      await repo().updateTrip(trip.id, { days: withTimes(fresh.days, day, times), lastShift: shift, updates, ...(points ? { meetingPoints: withLeaves(fresh.meetingPoints, leaves) } : {}) }, fresh);
      notifyTrip(trip.id, "update");
      onClose();
      toast(!joined ? "Plan moved" : repo().unsent(trip.id) ? `Plan moved on this phone. ${toldLine(trip.id, joined, "")}` : "Plan moved, and everyone told", {
        label: "Undo",
        run: async () => {
          const now = await currentTrip(trip.id);
          if (!now) return;
          await repo()
            .updateTrip(
              trip.id,
              {
                days: withTimes(
                  now.days,
                  day,
                  stillOurs(stopsOf(now.days, day), times, was, (s) => s.time),
                ),
                lastShift: now.lastShift?.at === at ? (fresh.lastShift ?? null) : (now.lastShift ?? null),
                updates: (now.updates ?? []).filter((u) => u.id !== updates[0].id),
                ...(points
                  ? {
                      meetingPoints: withLeaves(
                        now.meetingPoints,
                        stillOurs(now.meetingPoints ?? [], leaves, left, (p) => p.leavesAt),
                      ),
                    }
                  : {}),
              },
              now,
            )
            .catch((e: Error) => toastError(e.message || "Couldn't undo it"));
        },
      });
    } catch (e) {
      toastError((e as Error).message || "Couldn't move the plan");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={<SheetTitle>How late is the group?</SheetTitle>}>
      {plan ? (
        <div className="space-y-3">
          <p className="mg-say">
            {plan.hold ? `${stopPlace(plan.hold, en)} keeps its time. What comes before it moves.` : "The rest of today moves too."}
            {all > by && ` With the last change that makes ${lateWords(all)}.`}
          </p>
          <div className="mg-how" role="group" aria-label="How late">
            {options.map((m) => (
              <button key={m} type="button" aria-pressed={by === m} onClick={() => setPicked(m)} className="press">
                {lateWords(m)}
              </button>
            ))}
          </div>
          {warning}
          <ul className="mg-times" aria-live="polite">
            {plan.at && (
              <li>
                <p>
                  <span>{stopPlace(plan.at, en)}</span>
                  <b>Now</b>
                </p>
              </li>
            )}
            {plan.rows.map(({ stop, time, fixed }) => {
              const c = closed.get(stop.id);
              return (
                <li key={stop.id}>
                  <p>
                    <span className="relative">
                      {stopPlace(stop, en)}
                      {time !== stop.time && <span className="sr-only">{nowAndWas(fmtTime(time), fmtTime(stop.time))}</span>}
                    </span>
                    {time !== stop.time && <s aria-hidden>{fmtTime(stop.time)}</s>}
                    <b aria-hidden={time !== stop.time || undefined}>{fmtTime(time)}</b>
                  </p>
                  {fixed && <small className="!text-muted">Fixed time</small>}
                  {c && <small>{shutBy(c) ? `Closed by then: it shuts at ${fmtMinutes(c.closes)}` : `Tight: it shuts at ${fmtMinutes(c.closes)}`}</small>}
                </li>
              );
            })}
          </ul>
          <PaperButton tone="navy" className="w-full" loading={busy} onClick={() => void send()}>
            {joined === 0 ? "Move the plan" : joined === total ? `Tell all ${many(joined, "traveller")}` : `Tell ${many(joined, "traveller")}`}
          </PaperButton>
          <PaperButton tone="text" className="w-full" disabled={busy} onClick={onMessage}>
            Only send a message
          </PaperButton>
        </div>
      ) : (
        <div className="space-y-4">
          {warning}
          <p className="mg-say">{train ? `${when(train)} keeps its time, and so does the day after it, so there is nothing to move.` : stops.some((s) => !s.done && s.time) ? "It is too late in the day to move the rest of the plan." : "There is nothing left on today's plan to move."} You can still tell everyone.</p>
          <PaperButton tone="navy" className="w-full" onClick={onMessage}>
            Send a message
          </PaperButton>
        </div>
      )}
    </Sheet>
  );
}
