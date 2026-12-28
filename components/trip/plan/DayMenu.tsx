"use client";

import { useState, type FormEvent } from "react";
import { latestSafeExit } from "@/lib/cutoff";
import { dayDate, fmtMinutes, sortStops, tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { dayStay, dayTitle, editedDay, stopPlace, usePlanEnglish } from "@/lib/planText";
import { sayDay } from "@/lib/planWords";
import { currentTrip } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { tripMinutes } from "@/lib/tripClock";
import type { Day } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toastError } from "../../ui/Toast";
import { useTripData } from "../TripContext";
import { DEFAULT_TITLE, type PlanActs } from "./acts";

/** Everything about a day that is not on its card: its name and night stay, the map, a late start, moving stops away. */
export function DayMenu({ day, acts, onMoveMany, onClose }: { day: number; acts: PlanActs; onMoveMany: () => void; onClose: () => void }) {
  const { trip, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const now = useNow(60_000);
  const [editing, setEditing] = useState(false);
  const d = trip.days[day - 1];
  if (!d) return null;
  if (editing) return <DaySheet day={day} onClose={onClose} />;
  const phase = tripPhase(trip, now);
  const over = phase.phase === "done" || (phase.phase === "live" && day < phase.day);
  const isToday = phase.phase === "live" && day === phase.day;
  const stops = sortStops(d.stops);
  const open = stops.filter((s) => !s.done);
  const title = dayTitle(d, en);
  const stay = dayStay(d, en);
  const safe = over ? null : latestSafeExit(stops);
  // Today a time that has passed helps nobody: Running late goes by the clock
  const exit = safe && isToday && safe.minutes <= tripMinutes(trip, now) ? null : safe;
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="pl-sht">
          {sayDay(dayDate(trip, day))}
          <small>{[`Day ${day}`, title && !DEFAULT_TITLE.test(title) ? title : ""].filter(Boolean).join(", ")}</small>
        </span>
      }
    >
      <div>
        {canEdit ? (
          <Row icon="bed" label="Night stay" sub={stay || "Not set"} onClick={() => setEditing(true)} />
        ) : (
          stay && (
            <div className="pl-o">
              <Icon name="bed" strokeWidth={1.9} />
              <span>
                Night stay
                <small>{stay}</small>
              </span>
            </div>
          )
        )}
        {canEdit && <Row icon="pencil" label="Name this day" sub={title && !DEFAULT_TITLE.test(title) ? title : "Not named yet"} onClick={() => setEditing(true)} />}
        <Row icon="map" label="See it on the map" onClick={go(() => acts.map(day))} />
        {over && <Row icon="image" label="Photos from this day" onClick={go(() => acts.photos(day))} />}
        {canEdit && over && <Row icon="plus" label="Add a stop" onClick={go(() => acts.addStop(day))} />}
        {canEdit && stops.length > 0 && <Row icon="reorder" label="Move several stops" sub={trip.days.length > 1 ? "Change their order, or put them on another day" : "Change their order"} onClick={go(onMoveMany)} />}
        {canEdit && !over && open.length > 0 && (isToday || exit) && <Row icon="timer" label={isToday ? "Running late?" : "If you run late"} sub={exit ? `Be at ${stopPlace(open[0], en)} by ${fmtMinutes(exit.minutes)} at the latest` : "Shift the rest of today"} onClick={go(() => acts.late(day))} />}
      </div>
    </Sheet>
  );
}

function Row({ icon, label, sub, onClick }: { icon: IconName; label: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" className="pl-o" onClick={onClick}>
      <Icon name={icon} strokeWidth={1.9} />
      <span>
        {label}
        {sub && <small>{sub}</small>}
      </span>
      <Icon name="chevronRight" className="pl-end" strokeWidth={2} />
    </button>
  );
}

/** The day's name as typed; "Day 2 Highlights" was nobody's choice */
const titleOf = (d: Day | undefined) => (!d || DEFAULT_TITLE.test(d.title) ? "" : d.title);

/** The day's own name and where the group sleeps that night */
function DaySheet({ day, onClose }: { day: number; onClose: () => void }) {
  const { trip } = useTripData();
  const [began] = useState({ title: titleOf(trip.days[day - 1]), stay: trip.days[day - 1]?.stay ?? "" });
  const [title, setTitle] = useState(began.title);
  const [stay, setStay] = useState(began.stay);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      // Only what was changed here, on the day as it is now: someone else may have named it, or added a stop, meanwhile
      const now = (await currentTrip(trip.id)) ?? trip;
      const titled = (d: Day) => (title === began.title ? d.title : title.trim() || (DEFAULT_TITLE.test(d.title) ? d.title : `Day ${day}`));
      const slept = (d: Day) => (stay === began.stay ? d.stay : stay.trim() || undefined);
      await repo().updateTrip(trip.id, { days: now.days.map((d, i) => (i === day - 1 ? editedDay(d, titled(d), slept(d)) : d)) }, now);
      onClose();
    } catch (err) {
      setBusy(false);
      toastError(`Couldn't save: ${(err as Error).message}`);
    }
  }

  return (
    <Sheet open guard onClose={onClose} title={<span className="pl-sht">{sayDay(dayDate(trip, day))}</span>}>
      <form onSubmit={save} className="pl-fields">
        <div>
          <label className="pl-lab" htmlFor="day-title">
            Name of the day
          </label>
          <input id="day-title" maxLength={70} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Old town and the harbour" className="pl-wf" />
        </div>
        <div>
          <label className="pl-lab" htmlFor="day-stay">
            Night stay
          </label>
          <input id="day-stay" maxLength={50} value={stay} onChange={(e) => setStay(e.target.value)} placeholder="Harbour hotel" className="pl-wf" />
        </div>
        <PaperButton type="submit" tone="navy" loading={busy}>
          Save
        </PaperButton>
      </form>
    </Sheet>
  );
}
