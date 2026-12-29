"use client";

import { useEffect, useRef, useState } from "react";
import { fmtTime, parseISODate } from "@/lib/dates";
import { dateOf as dayOfMonth, sayDay, weekdayOf } from "@/lib/planWords";
import { clockOf, LIMITS, minutesOfClock, MODE_META, TRANSPORT_MODES, type TransportMode } from "@/lib/import/draft";
import { PaperButton } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import type { ReviewStop } from "./model";

/** The app's own line drawings; a train, a bus and a boat are drawn here, as the shared set has none */
const KIND_ICON: Partial<Record<TransportMode, IconName>> = { stop: "pin", car: "car", cab: "car" };
const KIND_LINE: Partial<Record<TransportMode, string>> = {
  flight: "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
  train: "M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2ZM5 10h14M9 13.5h.01M15 13.5h.01M8.5 17 6.5 21M15.5 17l2 4",
  bus: "M6 4h12a2 2 0 0 1 2 2v11H4V6a2 2 0 0 1 2-2ZM4 11h16M7 17v2.5M17 17v2.5M7.5 14h.01M16.5 14h.01",
  boat: "M3 17c1.5 1.5 3 1.5 4.5 0s3-1.5 4.5 0 3 1.5 4.5 0 3-1.5 4.5 0M5 14l-1-4h16l-1.5 4M12 10V4l5 6",
  walk: "M13 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM12.5 8.5 10 14l3 2.5V21M10 14l-2.5 6.5M12.5 8.5 9 10v3M12.5 8.5l2 3 3 1",
};
function KindIcon({ mode }: { mode: TransportMode }) {
  const name = KIND_ICON[mode];
  if (name) return <Icon name={name} className="w-[18px] h-[18px]" strokeWidth={1.9} />;
  return (
    <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={KIND_LINE[mode]} />
    </svg>
  );
}

/** One stop of a plan being checked: its day, its time, what it is called and how it is reached. Changes show at once behind it. */
export function StopFixSheet({
  stop: s,
  day,
  days,
  dateOf,
  raw,
  there,
  onChange,
  onLeaveOut,
  onDone,
  onClose,
}: {
  stop: ReviewStop;
  /** The trip's day it is on, of `days` */
  day: number;
  days: number;
  dateOf: (n: number) => string;
  /** The line it was read from */
  raw?: string;
  /** It is on its day already */
  there: boolean;
  onChange: (patch: Partial<ReviewStop>) => void;
  /** Leaves it out, or takes it back in */
  onLeaveOut: () => void;
  /** Closed with "Done", which lies right over the main button behind it */
  onDone: () => void;
  onClose: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  // Day and time are what usually needs a change; the rest is one tap away
  const [more, setMore] = useState(!s.place.trim());
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (on && row.current) row.current.scrollLeft = on.offsetLeft - row.current.offsetLeft - row.current.clientWidth / 2 + on.offsetWidth / 2;
  }, []);
  // The end of a visit goes with its start: an hour and a half stays an hour and a half
  const setTime = (time: string) => onChange({ time, estimated: false, noTime: undefined, said: undefined, ...(s.until ? { until: clockOf(minutesOfClock(s.until) + minutesOfClock(time) - minutesOfClock(s.time)) } : {}) });
  // Steps past the end of the day are counted, though it shows 11:59 PM: 15 later and 15 earlier is where it began
  const over = useRef(0);
  const nudge = (by: number) => {
    const want = minutesOfClock(s.time) + over.current + by;
    const time = clockOf(want);
    over.current = want - minutesOfClock(time);
    setTime(time);
  };
  const where = s.pin === "looking" ? "Looking for it on the map." : s.pin === "offline" ? "It goes on the map once you're online." : s.pin === "none" ? "It isn't on the map, so it has no distance." : s.pin === "later" ? "Orbit goes on looking for it once it is in your plan." : s.town ? `Only the town was found. Its pin stands on ${s.town} until you move it.` : "";
  return (
    <Sheet
      open
      onClose={onClose}
      title={<span className="t-headline [overflow-wrap:anywhere]">{s.place || "Unnamed stop"}</span>}
      footer={
        <div className="pp-acts">
          {!there && <PaperButton onClick={onLeaveOut}>{s.included ? "Leave out" : "Add it back"}</PaperButton>}
          <PaperButton tone="navy" onClick={onDone}>
            Done
          </PaperButton>
        </div>
      }
    >
      <div ref={row} className="im-days" role="group" aria-label="Day">
        {Array.from({ length: days }, (_, i) => i + 1).map((n) => {
          const d = parseISODate(dateOf(n));
          return (
            <button key={n} type="button" aria-pressed={n === day} aria-label={`Day ${n}, ${sayDay(d)}`} onClick={() => onChange({ onDay: n })}>
              {weekdayOf(d)}
              <b>{dayOfMonth(d)}</b>
            </button>
          );
        })}
      </div>
      <div className="im-time">
        <button type="button" aria-label="15 minutes earlier" onClick={() => nudge(-15)}>
          −15
        </button>
        <span className="im-clock">
          <span aria-hidden>{s.noTime ? "No time" : fmtTime(s.time)}</span>
          <input
            type="time"
            value={s.noTime ? "" : s.time}
            aria-label={`Time for ${s.place || "this stop"}`}
            onClick={(e) => {
              // On a computer only the small clock icon opens the picker; the whole time should
              try {
                e.currentTarget.showPicker?.();
              } catch {
                // Not allowed here: it can still be typed
              }
            }}
            onChange={(e) => e.target.value && setTime(e.target.value)}
          />
        </span>
        <button type="button" aria-label="15 minutes later" onClick={() => nudge(15)}>
          +15
        </button>
      </div>
      {(raw || where || there) && (
        <p className="t-body text-muted px-1">
          {there && "This stop is already on that day of your plan. "}
          {raw && `Your plan said “${raw}”. `}
          {where}
        </p>
      )}
      {!more ? (
        <button type="button" className="pp-row px-1" onClick={() => setMore(true)}>
          Change its name, note or kind
          <Icon name="chevronDown" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        </button>
      ) : (
        <>
          <label className="im-field">
            Name
            <input value={s.place} maxLength={80} onChange={(e) => onChange({ place: e.target.value, placeEn: undefined, noteEn: undefined })} />
          </label>
          <label className="im-field">
            Note
            <textarea value={s.note} rows={Math.min(6, Math.max(2, Math.ceil(s.note.length / 38)))} maxLength={LIMITS.note} placeholder="Add a note" onChange={(e) => onChange({ note: e.target.value, noteEn: undefined })} />
          </label>
          <div>
            <p className="im-field" id="im-kind">
              What it is
            </p>
            <div className="im-kinds" role="radiogroup" aria-labelledby="im-kind">
              {["stop" as const, ...TRANSPORT_MODES.filter((m) => m !== "stop")].map((m) => (
                <button key={m} type="button" role="radio" aria-checked={s.mode === m} onClick={() => onChange({ mode: m })}>
                  <KindIcon mode={m} />
                  {MODE_META[m].label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </Sheet>
  );
}
