"use client";

import { useState, type FormEvent } from "react";
import { latestSafeExit } from "@/lib/cutoff";
import { dayDate, fmtMinutes, sortStops, tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { dayStay, dayTitle, editedDay, stopPlace, usePlanEnglish } from "@/lib/planText";
import { sayDay } from "@/lib/planWords";
import { currentTrip } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { LIMITS } from "@/lib/import/draft";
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
          <Row icon="bed" label="Night stay" sub={[stay || "Not set", d.stayNote].filter(Boolean).join(". ")} onClick={() => setEditing(true)} />
        ) : (
          stay && (
            <div className="pl-o">
              <Icon name="bed" strokeWidth={1.9} />
              <span>
                Night stay
                <small className="line-clamp-3">{[stay, d.stayNote].filter(Boolean).join(". ")}</small>
              </span>
            </div>
          )
        )}
        {canEdit && <Row icon="pencil" label="Name this day" sub={title && !DEFAULT_TITLE.test(title) ? title : "Not named yet"} onClick={() => setEditing(true)} />}
        {(d.notes?.length || d.late || canEdit) && <Row icon="alert" label="Notes for the day" sub={d.notes?.join(" ") || (d.late ? "If you leave late" : "None yet")} onClick={d.notes?.length || d.late ? go(() => acts.dayNotes(day)) : () => setEditing(true)} />}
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
        {sub && <small className="line-clamp-3">{sub}</small>}
      </span>
      <Icon name="chevronRight" className="pl-end" strokeWidth={2} />
    </button>
  );
}

/** What the plan says for the whole day, to read: the warnings, the night stay and what to do when leaving late. */
export function DayNotesSheet({ day, onClose }: { day: number; onClose: () => void }) {
  const { trip, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [editing, setEditing] = useState(false);
  const d = trip.days[day - 1];
  if (!d) return null;
  if (editing) return <DaySheet day={day} onClose={onClose} />;
  const part = (icon: IconName, title: string, texts: string[]) =>
    texts.length > 0 && (
      <section className="pl-say2">
        <h3>
          <Icon name={icon} strokeWidth={1.9} />
          {title}
        </h3>
        {texts.map((t, i) => (
          <p key={i}>{t}</p>
        ))}
      </section>
    );
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <span className="pl-sht">
          Notes for the day
          <small>{sayDay(dayDate(trip, day))}</small>
        </span>
      }
      footer={
        canEdit ? (
          <PaperButton className="w-full" onClick={() => setEditing(true)}>
            Change them
          </PaperButton>
        ) : undefined
      }
    >
      <div>
        {part("alert", "Good to know", d.notes ?? [])}
        {part("timer", "If you leave late", d.late?.split("\n").filter(Boolean) ?? [])}
        {part("bed", dayStay(d, en) ? `Night stay, ${dayStay(d, en)}` : "Night stay", d.stayNote ? [d.stayNote] : [])}
      </div>
    </Sheet>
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
  const old = trip.days[day - 1];
  const [was] = useState({ stayNote: old?.stayNote ?? "", notes: (old?.notes ?? []).join("\n"), late: old?.late ?? "" });
  const [facts, setFacts] = useState(was);
  const [busy, setBusy] = useState(false);

  /** The day with the notes that were changed here; an emptied one goes */
  function noted(d: Day): Day {
    const { stayNote, notes, late, ...rest } = d;
    const kept = {
      stayNote: facts.stayNote === was.stayNote ? stayNote : facts.stayNote.trim(),
      notes: facts.notes === was.notes ? notes : facts.notes.split("\n").map((n) => n.trim()).filter(Boolean),
      late: facts.late === was.late ? late : facts.late.trim(),
    };
    return { ...rest, ...(kept.stayNote ? { stayNote: kept.stayNote } : {}), ...(kept.notes?.length ? { notes: kept.notes } : {}), ...(kept.late ? { late: kept.late } : {}) };
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      // Only what was changed here, on the day as it is now: someone else may have named it, or added a stop, meanwhile
      const now = (await currentTrip(trip.id)) ?? trip;
      const titled = (d: Day) => (title === began.title ? d.title : title.trim() || (DEFAULT_TITLE.test(d.title) ? d.title : `Day ${day}`));
      const slept = (d: Day) => (stay === began.stay ? d.stay : stay.trim() || undefined);
      await repo().updateTrip(trip.id, { days: now.days.map((d, i) => (i === day - 1 ? noted(editedDay(d, titled(d), slept(d))) : d)) }, now);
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
          <input id="day-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Old town and the harbour" className="pl-wf" />
        </div>
        <div>
          <label className="pl-lab" htmlFor="day-stay">
            Night stay
          </label>
          <input id="day-stay" maxLength={60} value={stay} onChange={(e) => setStay(e.target.value)} placeholder="Harbour hotel" className="pl-wf" />
        </div>
        <Words id="day-stay-note" label="About the stay" placeholder="Book ahead, parking" value={facts.stayNote} max={500} onChange={(stayNote) => setFacts({ ...facts, stayNote })} />
        <Words id="day-notes" label="Notes for the day, one to a line" placeholder="What everyone should know" value={facts.notes} max={6000} onChange={(notes) => setFacts({ ...facts, notes })} />
        <Words id="day-late" label="If you leave late" placeholder="What to skip, and by when to leave" value={facts.late} max={LIMITS.late} onChange={(late) => setFacts({ ...facts, late })} />
        <PaperButton type="submit" tone="navy" loading={busy}>
          Save
        </PaperButton>
      </form>
    </Sheet>
  );
}

function Words({ id, label, placeholder, value, max, onChange }: { id: string; label: string; placeholder: string; value: string; max: number; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="pl-lab" htmlFor={id}>
        {label}
      </label>
      <textarea id={id} maxLength={max} rows={Math.min(7, Math.max(2, Math.ceil(value.length / 40)))} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-wf pl-wt" />
    </div>
  );
}
