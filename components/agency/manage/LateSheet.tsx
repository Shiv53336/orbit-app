"use client";

import { useMemo, useState } from "react";
import { withUpdate } from "@/lib/agency";
import { guestsJoined } from "@/lib/crew";
import { addShift, aheadNow, atRisk, liveDelay, shiftPlan } from "@/lib/cutoff";
import { fmtMinutes, fmtTime, minutesOf, sortStops } from "@/lib/dates";
import { clock, fitDay } from "@/lib/dayTimes";
import { fmtWait } from "@/lib/location/meetingPoint";
import { currentTrip } from "@/lib/ops";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { notifyTrip } from "@/lib/push";
import { withTimes } from "@/lib/reorder";
import { repo } from "@/lib/repo";
import { tripMinutes } from "@/lib/tripClock";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { SheetTitle, many } from "./bits";

const STEPS = [15, 30, 60];
const words = (m: number) => (m === 60 ? "1 hour" : m < 60 ? `${m} min` : fmtWait(m));

/**
 * Running late: how late, what that makes of the rest of today, and one button that moves the plan and tells
 * everyone. A stop that would be closed by then says so before anything is saved. The fixes for that (skip a stop,
 * move one to tomorrow) are on the Plan, in its own "Running late?".
 */
export function LateSheet({ day, onMessage, onClose }: { day: number; /** Tell people without moving the plan */ onMessage: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [en] = usePlanEnglish(trip);
  // Read once: the list must not change under the thumb while the sheet is open
  const [nowMin] = useState(() => tripMinutes(trip, new Date()));
  const stops = useMemo(() => aheadNow(sortStops(trip.days[day - 1]?.stops ?? []), nowMin).filter((s) => s.time), [trip.days, day, nowMin]);
  const behind = liveDelay(stops, nowMin);
  const options = behind >= 5 && !STEPS.includes(behind) ? [...STEPS, behind].sort((a, b) => a - b).slice(0, 4) : STEPS;
  const [by, setBy] = useState(30);
  const [busy, setBusy] = useState(false);
  const plan = shiftPlan(stops, by, [], null);
  const times = fitDay(plan.kept.map((k) => k.eta)).map(clock);
  const closed = new Map(plan.outcome.checks.filter(atRisk).map((c) => [c.stop.id, c]));
  const { joined, total } = guestsJoined(trip);
  const next = plan.kept[0];

  async function send() {
    if (!next) return;
    setBusy(true);
    try {
      const fresh = (await currentTrip(trip.id)) ?? trip;
      const before = Object.fromEntries(plan.kept.map((k) => [k.stop.id, k.stop.time]));
      const after = Object.fromEntries(plan.kept.map((k, i) => [k.stop.id, times[i]]));
      const at = Date.now();
      // The bus leaves later too: a meeting point still ahead today keeps in step with the plan
      const points = fresh.meetingPoints?.map((p) => (p.day === day && p.leavesAt && minutesOf(p.leavesAt) >= nowMin ? { ...p, leavesAt: clock(fitDay([minutesOf(p.leavesAt) + by])[0]) } : p));
      const updates = withUpdate(fresh.updates, "late", `We are running ${words(by)} late. ${stopPlace(next.stop, en)} is now at ${fmtTime(times[0])}.`, user.id, at);
      await repo().updateTrip(trip.id, { days: withTimes(fresh.days, day, after), lastShift: addShift(fresh, { by: user.id, day, minutes: by, stops: plan.kept.length, at }), updates, ...(points ? { meetingPoints: points } : {}) }, fresh);
      notifyTrip(trip.id, "update");
      onClose();
      toast(joined ? "Plan moved, and everyone told" : "Plan moved", {
        label: "Undo",
        run: async () => {
          const now = await currentTrip(trip.id);
          if (!now) return;
          await repo()
            .updateTrip(
              trip.id,
              {
                days: withTimes(now.days, day, before),
                lastShift: now.lastShift?.at === at ? (fresh.lastShift ?? null) : (now.lastShift ?? null),
                updates: (now.updates ?? []).filter((u) => u.id !== updates[0].id),
                ...(points ? { meetingPoints: fresh.meetingPoints } : {}),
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
      {next ? (
        <div className="space-y-3">
          <p className="mg-say">The rest of today moves too.</p>
          <div className="mg-how" role="group" aria-label="How late">
            {options.map((m) => (
              <button key={m} type="button" aria-pressed={by === m} onClick={() => setBy(m)} className="press">
                {words(m)}
              </button>
            ))}
          </div>
          <ul className="mg-times" aria-live="polite">
            {plan.kept.map((k, i) => {
              const c = closed.get(k.stop.id);
              return (
                <li key={k.stop.id}>
                  <p>
                    <span>{stopPlace(k.stop, en)}</span>
                    <s aria-label={`was ${fmtTime(k.stop.time)}`}>{fmtTime(k.stop.time)}</s>
                    <b>{fmtTime(times[i])}</b>
                  </p>
                  {c && <small>{c.buffer < 0 ? `Closed by then: it shuts at ${fmtMinutes(c.closes)}` : `Tight: it shuts at ${fmtMinutes(c.closes)}`}</small>}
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
          <p className="mg-say">There is nothing left on today&apos;s plan to move. You can still tell everyone.</p>
          <PaperButton tone="navy" className="w-full" onClick={onMessage}>
            Send a message
          </PaperButton>
        </div>
      )}
    </Sheet>
  );
}
