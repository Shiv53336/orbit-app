"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import { sceneFor } from "@/lib/cover-scene";
import { dayDate, fmtTime, sortStops, tripPhase } from "@/lib/dates";
import { bestTime, freeTimes, nearestTime, timeClash } from "@/lib/freeTime";
import { dayRoute, fmtKm } from "@/lib/geo";
import { newId } from "@/lib/ids";
import { currentDocs, deleteStop, editStop, linkDoc, linksOf, restoreStop, saveStop, stillSo } from "@/lib/ops";
import { dayTitle, stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { dateOf, sayDay, sayGap, sayTripDay, weekdayOf } from "@/lib/planWords";
import { repo } from "@/lib/repo";
import { aroundOf, OWN_PIC, sightArt, stopArt } from "@/lib/stopArt";
import { stopPatch } from "@/lib/stopEdit";
import { edgeOfDay, nudgeTime, suggestTime } from "@/lib/stopTime";
import { anchorOf, tripMinutes } from "@/lib/tripClock";
import type { LatLng, Stop } from "@/lib/types";
import { Img, PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet, useEscape } from "../../ui/Sheet";
import { reducedMotion } from "../../ui/motion";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";
import { DEFAULT_TITLE } from "./acts";
import { FindPlace, type FoundPlace } from "./FindPlace";
import { MoreFields, useMoreFields } from "./MoreFields";

export interface AddStopProps {
  /** The stop to change, or null for a new one */
  stop: Stop | null;
  day: number;
  /** Opened from "Check pin": the distance to this stop didn't fit the times, so its place on the map comes first */
  checkPin?: boolean;
  /** Opened from a day that does not fit: its stay and travel times come into view */
  timing?: boolean;
  /** Straight to the note ("Add a note") */
  toNote?: boolean;
  /** A new stop: where to look for places around a day */
  nearby: (day: number) => { title: string; at: LatLng } | null;
  /** Tick several places at once instead */
  onPickSeveral?: (day: number, near: { title: string; at: LatLng }) => void;
  /** The day the stop is on now, so the plan can show it */
  onSaved: (day: number, stopId: string) => void;
  onClose: () => void;
}

/** What the page's foot needs to know of the step in it */
interface Foot {
  label: string;
  busy: boolean;
  /** Something would be lost by closing now */
  dirty: boolean;
}
/** Kept while another place is picked instead: the note, and a time set by hand */
interface Draft {
  note: string;
  time: string | null;
}

/** The longest note the group gets. A longer one stays in the box with a word about it, and is never cut. */
const NOTE_MAX = 600;

/** Android Back and the bar's arrow do what Escape does: a page on top closes first, and typed words are asked about */
const pressEscape = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

/**
 * Add a stop, as a page of its own: pick a place (or type anything), take a free time, see how the day looks.
 * Changing a stop is the same page without the first step. What few stops need is under "More".
 */
export function AddStop(props: AddStopProps) {
  const { stop } = props;
  const [day, setDay] = useState(props.day);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<FoundPlace | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formId = useId();
  const [foot, setFoot] = useState<Foot | null>(null);
  const step2 = !!stop || !!picked;
  const draft = useRef<Draft>({ note: "", time: null });
  /** Back at the search with a note or a time still kept: closing asks about those too */
  const [kept, setKept] = useState(false);
  function pick(p: FoundPlace | null) {
    // "Discard what you typed?" is open: Back answers it first, as it does on every sheet
    const keep = !p && titleRef.current?.closest(".sheet-panel")?.querySelector<HTMLElement>('[role="alertdialog"] button');
    if (keep) return keep.click();
    setPicked(p);
    if (!p) {
      setFoot(null);
      setKept(!!draft.current.note.trim() || draft.current.time !== null);
    }
    // The button that was tapped is gone: start again from the top of the page
    requestAnimationFrame(() => {
      titleRef.current?.focus({ preventScroll: true });
      const body = titleRef.current?.closest(".sheet-panel")?.children[1];
      if (body) body.scrollTop = 0;
    });
  }
  const say = stop ? "Edit stop" : "Add a stop";
  return (
    <Sheet
      open
      // Typing in the search is not work to lose; from the second step on, closing asks first
      guard={step2 || kept}
      dirty={step2 ? foot?.dirty : kept}
      onClose={props.onClose}
      label={say}
      headerExtra={
        <div className="pl-bar">
          <button type="button" onClick={pressEscape} aria-label="Back" className="pp-round">
            <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={1.9} />
          </button>
          <h2 ref={titleRef} tabIndex={-1}>
            {say}
          </h2>
        </div>
      }
      footer={
        step2 ? (
          <PaperButton type="submit" form={formId} tone="navy" className="w-full" loading={foot?.busy}>
            {foot?.label ?? "Save"}
          </PaperButton>
        ) : undefined
      }
    >
      {!stop && picked && <BackToSearch onBack={() => pick(null)} />}
      <DayTabs day={day} onDay={setDay} />
      {step2 ? (
        <Place key={stop?.id ?? "new"} {...props} toDay={day} setDay={setDay} place={picked} formId={formId} draft={draft} onChange={() => pick(null)} onFoot={setFoot} />
      ) : (
        <FindPlace day={day} query={query} onQuery={setQuery} near={props.nearby(day)} onPick={pick} onSeveral={props.onPickSeveral} />
      )}
    </Sheet>
  );
}

/** While a place is picked, Back returns to the search instead of closing the page */
function BackToSearch({ onBack }: { onBack: () => void }) {
  useEscape(true, onBack);
  return null;
}

/** The trip's days, the chosen one in navy. A live trip starts at today; the days gone by are a swipe back. */
function DayTabs({ day, onDay }: { day: number; onDay: (n: number) => void }) {
  const { trip } = useTripData();
  const box = useRef<HTMLDivElement>(null);
  const phase = tripPhase(trip, new Date());
  const today = phase.phase === "live" ? phase.day : 1;
  const total = trip.days.length;
  const ahead = total - today + 1;
  const cols = total <= 3 ? total : ahead <= 3 ? 3 : ahead === 4 ? 4 : 4.5;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const first = day >= today && day < today + 3 ? today : Math.max(1, day - 1);
    const at = el.children[first - 1] as HTMLElement | undefined;
    if (at) el.scrollLeft = at.offsetLeft - 16;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A day picked at the edge slides in until it is seen whole
  useEffect(() => {
    const el = box.current;
    const on = el?.children[day - 1] as HTMLElement | undefined;
    if (!el || !on) return;
    const left = on.offsetLeft - 16;
    const right = on.offsetLeft + on.offsetWidth + 16 - el.clientWidth;
    const to = el.scrollLeft > left ? left : el.scrollLeft < right ? right : null;
    if (to !== null) el.scrollTo({ left: to, behavior: reducedMotion() ? "auto" : "smooth" });
  }, [day]);
  if (total < 2) return null;
  return (
    <div ref={box} className="pl-ady no-scrollbar relative" role="radiogroup" aria-label="Day" style={{ "--pl-n": cols } as React.CSSProperties}>
      {trip.days.map((_, i) => {
        const d = dayDate(trip, i + 1);
        return (
          <button key={i} type="button" role="radio" aria-checked={day === i + 1} aria-label={`Day ${i + 1}, ${sayDay(d)}`} onClick={() => onDay(i + 1)}>
            {weekdayOf(d)}
            <b>{dateOf(d)}</b>
          </button>
        );
      })}
    </div>
  );
}

/** The second step: the place, a time that fits, the day with it in, a note, and the rest under More. */
function Place({ stop, day, toDay, setDay, place: found, checkPin = false, timing = false, toNote = false, nearby, formId, draft, onChange, onFoot, onSaved, onClose }: AddStopProps & { toDay: number; setDay: (n: number) => void; place: FoundPlace | null; formId: string; draft: RefObject<Draft>; onChange: () => void; onFoot: (f: Foot) => void }) {
  const data = useTripData();
  const { trip, docs } = data;
  const [en] = usePlanEnglish(trip);
  const more = useMoreFields(trip, stop, day, toDay, found);
  const [note, setNote] = useState(stop?.note ?? (draft.current.note || found?.note || ""));
  const [open, setOpen] = useState(() => checkPin || timing || more.used);
  /** The time picked by hand; null: the best free one */
  const [typed, setTypedTime] = useState<string | null>(stop?.time ?? draft.current.time);
  /** Which end of the day −15 or +15 ran into, to say so instead of moving the stop somewhere else */
  const [edge, setEdge] = useState(0);
  function setTyped(t: string | null) {
    setTypedTime(t);
    setEdge(0);
    if (!stop) draft.current.time = t;
  }
  function nudge(by: number) {
    const t = nudgeTime(time, by);
    if (t) setTyped(t);
    else setEdge(by);
  }
  const [busy, setBusy] = useState(false);
  // One id for the page's whole life: a second tap saves the same stop again instead of adding another
  const [freshId] = useState(newId);
  const id = stop?.id ?? freshId;

  const phase = tripPhase(trip, new Date());
  const today = phase.phase === "live" ? phase.day : null;
  const nowMin = today === toDay ? tripMinutes(trip, new Date()) : null;
  const total = trip.days.length;
  const onDay = useCallback((n: number) => sortStops(trip.days[n - 1]?.stops ?? []).filter((s) => s.id !== id), [trip.days, id]);
  const others = useMemo(() => onDay(toDay), [onDay, toDay]);
  const here = { coords: more.coords, stayMin: more.stayMin, closesAt: more.closesAt || null, name: more.name };
  const nameOf = (s: Stop) => stopPlace(s, en);
  const dayNow = { nowMin, lastDay: toDay === total };
  const times = freeTimes(others, here, dayNow);
  // With no gap long enough, the time after the day's last stop, as the plan has always offered
  const time = typed ?? bestTime(times, more.name)?.time ?? suggestTime(others, more.coords, nowMin).time;
  // A stop that stays where it is has nothing to say about its time
  const touched = !stop || toDay !== day || time !== stop.time || (more.closesAt || null) !== (stop.closesAt ?? null) || (more.stayMin ?? null) !== (stop.stayMin ?? null);
  const clash = touched ? timeClash(others, time, here, { ...dayNow, name: nameOf }) : null;
  const full = touched && !times.length;
  // The nearest day from today on with room for it
  const other = full ? trip.days.map((_, i) => i + 1).filter((n) => n !== toDay && n >= (today ?? 1) && freeTimes(onDay(n), here, { nowMin: n === today ? tripMinutes(trip, new Date()) : null, lastDay: n === total }).length).sort((a, b) => Math.abs(a - toDay) - Math.abs(b - toDay))[0] : undefined;
  const fix = clash && times.length ? nearestTime(times, time) : null;
  const weekday = weekdayOf(dayDate(trip, toDay), "long");
  /** With its date on a trip that has this weekday twice */
  const dayName = sayTripDay(trip, toDay);

  const mine: Stop = { id, time, place: more.name, note: "", coords: more.coords };
  const list = sortStops([...others, mine]);
  const was = dayRoute(others);
  const now = dayRoute(list);
  const extra = now.km - was.km;
  const kmLine = !now.known || (!more.coords && !was.known) ? "" : !more.coords || !was.known || !touched ? `${fmtKm(now.km, now.estimated)} in all` : extra < 1 ? `Still ${fmtKm(now.km, now.estimated)}` : `${fmtKm(extra, now.estimated)} more, ${fmtKm(now.km, now.estimated)} in all`;

  // Its drawing, as wide as the page: what it is, else the scene of the place; the map with a pin when nothing fits
  const called = stop && more.name === stop.place ? stopPlace(stop, true) : more.name;
  const around = aroundOf(trip);
  const art = stopArt({ place: called, coords: more.coords }, around)
    ? sightArt({ name: called, about: found?.kind === "sight" ? found.about : "", coords: more.coords, around }, sceneFor({ ...trip, badge: undefined }, toDay))
    : OWN_PIC;

  const following = list[list.findIndex((s) => s.id === id) + 1];
  /** Editing: just the fields that are different now */
  const patch = stop && stopPatch(stop, { ...more.toForm(), note, time, newNext: toDay !== day || following?.id !== more.nextStop?.id });
  const dirty = more.changed || (patch ? toDay !== day || Object.keys(patch).length > 0 : typed !== null || !!note.trim());
  const label = stop ? "Save changes" : clash || full ? "Add anyway" : `Add to ${dayName}`;
  useEffect(() => onFoot({ label, busy, dirty }), [label, busy, dirty, onFoot]);

  const noteBox = useRef<HTMLTextAreaElement>(null);
  // The note's box is as high as what is in it
  useLayoutEffect(() => {
    const el = noteBox.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 3}px`;
  }, [note]);
  const noteOver = note.trim().length - NOTE_MAX;
  const moreBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!checkPin && !timing && !toNote) return;
    const t = setTimeout(() => {
      if (toNote) {
        noteBox.current?.focus();
        noteBox.current?.scrollIntoView({ block: "center" });
      } else moreBox.current?.querySelector(checkPin ? "[data-pin]" : "[data-timing]")?.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The chosen free time is in view in its row
  const chips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = chips.current;
    const on = el?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [time, toDay]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const name = more.name.trim();
    if (!name) {
      setOpen(true);
      return toastError("Give the stop a name.");
    }
    if (more.tagsProblem) {
      setOpen(true);
      requestAnimationFrame(() => document.getElementById("stop-tags")?.focus());
      return toastError(more.tagsProblem);
    }
    if (noteOver > 0) {
      noteBox.current?.focus();
      return toastError(`The note is ${noteOver} ${noteOver === 1 ? "letter" : "letters"} too long.`);
    }
    // Saved with nothing changed: there is nothing to write, to tell or to undo
    if (stop && !dirty) return onClose();
    setBusy(true);
    const ticket = docs.find((d) => d.id === more.attach);
    const off = docs.filter((d) => more.unlink.includes(d.id));
    // The line a suggested sight was picked for stays with it as long as nobody writes a note of their own
    const says = note.trim() || (!stop && found?.kind === "sight" ? found.about : "");
    let undoStop: () => Promise<void>;
    try {
      if (stop && patch) undoStop = await editStop(trip.id, stop, day, patch, toDay !== day ? toDay : null, docs);
      else {
        await saveStop(trip, toDay, { id, time, place: name, note: says, done: false, coords: more.coords, ...more.toNew() });
        undoStop = () => deleteStop(trip, id, { docs: [], photos: [], expenses: [], bookings: [] });
      }
      onSaved(toDay, id);
      for (const d of off) await linkDoc(trip, d, null);
      if (ticket) await repo().update(trip.id, "docs", ticket.id, { stopId: id, day: toDay });
    } catch (err) {
      setBusy(false);
      return toastError(`Couldn't save: ${(err as Error).message}`);
    }
    onClose();
    const undo = async () => {
      await undoStop();
      const now = off.length ? await currentDocs(trip.id) : null;
      for (const d of off) if (stillSo(now, d.id, { stopId: null })) await repo().update(trip.id, "docs", d.id, { stopId: d.stopId ?? null, day: d.day ?? null });
      // The ticket goes back to the stop and the day it had, unless someone has put it elsewhere since
      if (ticket && stillSo(await currentDocs(trip.id), ticket.id, { stopId: id })) await repo().update(trip.id, "docs", ticket.id, { stopId: ticket.stopId ?? null, day: ticket.day ?? null });
    };
    toast(stop ? (toDay !== day ? `${name} moved to ${sayTripDay(trip, toDay, true)}` : `${name} updated`) : `${name} added to ${dayName}`, { label: "Undo", run: () => void undo() });
  }

  async function remove() {
    if (!stop) return;
    const refs = { docs, photos: data.photos, expenses: data.expenses, bookings: data.bookings };
    const links = linksOf(stop.id, refs);
    onClose();
    await deleteStop(trip, stop.id, refs);
    toast(`${stopPlace(stop, en)} removed`, { label: "Undo", run: () => void restoreStop(trip.id, day, stop, links) });
  }

  const title = dayTitle(trip.days[day - 1] ?? { title: "" }, en);
  const under = stop ? (title && !DEFAULT_TITLE.test(title) ? title : `Day ${day}`) : found?.kind === "own" ? "Your own stop" : found?.about;
  return (
    <form id={formId} onSubmit={save} noValidate>
      <div className="pl-apk">
        <Img sources={[art]} eager />
        <span>
          <b>{(stop && more.name === stop.place ? stopPlace(stop, en) : more.name) || "No name yet"}</b>
          {under && <small>{under}</small>}
        </span>
        {!stop && (
          <button type="button" onClick={onChange}>
            Change
          </button>
        )}
      </div>

      <div className="pl-box pl-whn">
        <div className="pl-r1">
          <button type="button" onClick={() => nudge(-15)} aria-label="15 minutes earlier">
            −15
          </button>
          <button type="button" onClick={() => nudge(15)} aria-label="15 minutes later">
            +15
          </button>
          <span className="pl-big">
            <b aria-hidden>{fmtTime(time)}</b>
            <input type="time" required value={time} onChange={(e) => e.target.value && setTyped(e.target.value)} aria-label="Time" />
          </span>
        </div>
        <span className="sr-only" aria-live="polite">
          {fmtTime(time)}
        </span>
        {edge !== 0 && (
          <p role="alert" className="pl-p !text-gold-800 text-center mt-1.5">
            {edgeOfDay(edge)}
          </p>
        )}
        {touched && times.length > 0 && (
          <div ref={chips} className="pl-wch no-scrollbar relative" role="group" aria-label="Free times">
            {times.map((f) => (
              <button key={f.time + (f.after?.id ?? "")} type="button" onClick={() => setTyped(f.time)} aria-pressed={f.time === time}>
                <b>{fmtTime(f.time)}</b>
                <span>{sayGap(f.after && nameOf(f.after), f.before && nameOf(f.before))}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div role="status">
        {full ? (
          <div className="pl-wrn">
            <span>{dayName} has no free time for this.</span>
            {other && (
              <button
                type="button"
                className="pl-soft"
                onClick={() => {
                  setTyped(null);
                  setDay(other);
                }}
              >
                Try {trip.days.length > 7 ? `${weekdayOf(dayDate(trip, other))} ${dateOf(dayDate(trip, other))}` : weekdayOf(dayDate(trip, other), "long")}
              </button>
            )}
          </div>
        ) : (
          clash && (
            <div className="pl-wrn">
              <span>{clash.text}</span>
              {fix && (
                <button type="button" className="pl-soft" onClick={() => setTyped(fix.time)}>
                  Use {fmtTime(fix.time)}
                </button>
              )}
            </div>
          )
        )}
      </div>

      <section className="pl-box pl-dck" aria-label={`${weekday} with this stop`}>
        <h3>
          Your {weekday}
          {kmLine && <small>{kmLine}</small>}
        </h3>
        <ol>
          {list.map((s) => (
            <li key={s.id} className={cn(s.id === id && "pl-me", s.id !== id && clash?.stopId === s.id && "pl-bad")}>
              <b>{fmtTime(s.time)}</b>
              <span>{s.id === id ? more.name || "This stop" : nameOf(s)}</span>
            </li>
          ))}
        </ol>
      </section>

      <textarea ref={noteBox} rows={1} className="pl-wf pl-note mt-3.5" value={note} onChange={(e) => {
          setNote(e.target.value);
          if (!stop) draft.current.note = e.target.value;
        }} autoComplete="off" placeholder="Note for the group (optional)" aria-label="Note for the group" aria-invalid={noteOver > 0} aria-describedby="stop-note-say" />
      <p id="stop-note-say" role="status" className={cn("pl-p mx-1", noteOver > 0 && "!text-gold-800 mt-1.5")}>
        {noteOver > 0 && `${noteOver} ${noteOver === 1 ? "letter" : "letters"} over the ${NOTE_MAX} a note can have.`}
      </p>
      {en && stop?.noteEn && note === stop.note && <p className="pl-hint !mt-1.5">{stopNote(stop, en)}</p>}

      <button type="button" className="pl-o mt-1.5" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>
          More
          <small>{open ? "Fewer details" : "Name, place on the map, how long, closing time, tickets"}</small>
        </span>
        <Icon name="chevronDown" className={cn("pl-end transition-transform", open && "rotate-180")} strokeWidth={2} />
      </button>
      {open && (
        <div ref={moreBox}>
          <MoreFields f={more} stop={stop} day={day} toDay={toDay} checkPin={checkPin} near={nearby(toDay)?.at ?? anchorOf(trip.days, toDay - 1)} />
        </div>
      )}
      {stop && (
        <button type="button" onClick={() => void remove()} className="pl-o pl-o-red">
          <Icon name="trash" strokeWidth={1.9} />
          <span>Remove from plan</span>
        </button>
      )}
    </form>
  );
}
