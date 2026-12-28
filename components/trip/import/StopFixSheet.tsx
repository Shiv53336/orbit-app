"use client";

import { useEffect, useRef, useState } from "react";
import { fmtTime, parseISODate } from "@/lib/dates";
import { clockOf, minutesOfClock, MODE_META, TRANSPORT_MODES } from "@/lib/import/draft";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import type { ReviewStop } from "./model";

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
  const setTime = (time: string) => onChange({ time, estimated: false, noTime: undefined });
  const nudge = (by: number) => setTime(clockOf(minutesOfClock(s.time) + by));
  const where = s.pin === "looking" ? "Looking for it on the map." : s.pin === "offline" ? "It goes on the map once you're online." : s.pin === "none" ? "It isn't on the map, so it has no distance." : "";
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
            <button key={n} type="button" aria-pressed={n === day} aria-label={`Day ${n}, ${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`} onClick={() => onChange({ onDay: n })}>
              {d.toLocaleDateString("en-US", { weekday: "short" })}
              <b>{d.getDate()}</b>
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
            <input value={s.note} maxLength={140} placeholder="Add a note" onChange={(e) => onChange({ note: e.target.value, noteEn: undefined })} />
          </label>
          <div>
            <p className="im-field" id="im-kind">
              What it is
            </p>
            <div className="im-kinds" role="radiogroup" aria-labelledby="im-kind">
              {["stop" as const, ...TRANSPORT_MODES.filter((m) => m !== "stop")].map((m) => (
                <button key={m} type="button" role="radio" aria-checked={s.mode === m} onClick={() => onChange({ mode: m })}>
                  <span aria-hidden>{MODE_META[m].icon} </span>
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
