"use client";

import { useMemo, useState } from "react";
import { addDays, dayWithoutDate, fmtSpan, fmtSpanYear, fmtTime, parseISODate, toISODate } from "@/lib/dates";
import { weekdayOf } from "@/lib/planWords";
import { CARRY_LIST, modeChip, planEndDate } from "@/lib/import/apply";
import { LIMITS, MODE_META, nameForPlan, type DraftDay, type ImportDraft } from "@/lib/import/draft";
import { checkPlan, dayOf, matchLines } from "@/lib/import/review";
import { fmtDrive, fmtKm, haversineKm, ROAD_FACTOR } from "@/lib/geo";
import { aroundOf, OWN_PIC, stopArt } from "@/lib/stopArt";
import type { LatLng, Trip } from "@/lib/types";
import { Img, TripThumb } from "../../paper";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { DayFixSheet } from "./DayFixSheet";
import { askFor, MAX_LINES, type ReviewStop, type Source } from "./model";
import { SourcePaper, type LineMark } from "./SourcePaper";
import { StopFixSheet } from "./StopFixSheet";

const many = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Only a guess from the straight line between the two pins, so it says "≈" as everywhere else */
const fromBefore = (a: LatLng, b: LatLng): string => `${fmtKm(Math.round(haversineKm(a, b) * ROAD_FACTOR), true)} from the stop before`;

/** A choice with a round tick, like the stops' own */
function Pick({ title, sub, on, onChange }: { title: string; sub: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} className="im-opt" onClick={() => onChange(!on)}>
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <i className="im-rnd" aria-hidden>
        <Icon name="check" className="w-[15px] h-[15px]" strokeWidth={3} />
      </i>
    </button>
  );
}

/** The stops of a checked plan that go in, and the ones that are there already. */
export function useChecked(trip: Trip, draft: ImportDraft, stops: ReviewStop[], moveStart: boolean) {
  return useMemo(() => checkPlan(trip, draft, stops, moveStart), [trip, draft, stops, moveStart]);
}

/**
 * "Check the plan": what came in with its lines marked, then every stop on its day with why it may need a look.
 * A tick leaves a stop out or takes it in; tapping the stop changes its day, time, name, note and kind.
 */
export function CheckStep({
  trip,
  draft,
  byAi,
  stops,
  update,
  checked,
  source,
  lines,
  newTrip,
  moveStart,
  onMoveStart,
  saveVault,
  onSaveVault,
  onDay,
  cut,
  name: typedName,
  onName,
  lists,
  onLists,
  onReport,
  onSettle,
}: {
  trip: Trip;
  draft: ImportDraft;
  byAi: boolean;
  stops: ReviewStop[];
  update: (key: string, patch: Partial<ReviewStop>) => void;
  checked: ReturnType<typeof useChecked>;
  source: Source | null;
  lines: string[];
  /** The trip was made for this plan and takes its name */
  newTrip: boolean;
  moveStart: boolean;
  onMoveStart: (on: boolean) => void;
  /** null: what was read isn't a new PDF */
  saveVault: boolean | null;
  onSaveVault: (on: boolean) => void;
  /** The night stay, the notes or the name of a day of the plan was put right */
  onDay: (dayIdx: number, patch: Partial<DraftDay>) => void;
  /** Part of the file was not read: what, in a sentence */
  cut: string;
  /** The new trip's name as typed; null: the plan's own */
  name: string | null;
  onName: (name: string) => void;
  /** Whether the plan's lists go to To-do; null: it has none */
  lists: { bookings: boolean | null; carry: boolean | null };
  onLists: (p: { bookings?: boolean; carry?: boolean }) => void;
  onReport: () => void;
  /** Something opened or closed under the finger (see useQuiet) */
  onSettle: () => void;
}) {
  const [whole, setWhole] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [dayEditing, setDayEditing] = useState<number | null>(null);
  const [showLeft, setShowLeft] = useState(false);
  const left = draft.unused ?? [];
  const { plan, there } = checked;
  const goes = (s: ReviewStop) => s.included && !!s.place.trim() && !there.has(s.key);
  const wants = (s: ReviewStop) => (s.included && !there.has(s.key) ? askFor(s) : null);
  const asks = stops.filter(wants).length;
  const looking = stops.some((s) => s.pin === "looking");

  // Which line of the plan each stop was read from
  const fromLine = useMemo(() => matchLines(lines.slice(0, MAX_LINES), stops.map((s) => ({ key: s.key, time: s.time, place: s.place, placeEn: s.placeEn, guessed: s.estimated || s.noTime }))), [lines, draft]); // eslint-disable-line react-hooks/exhaustive-deps -- as it was read, not as it is edited
  const byKey = new Map(stops.map((s) => [s.key, s]));
  const marks = fromLine.map((k): LineMark | null => {
    const s = k ? byKey.get(k) : undefined;
    return !s ? null : !goes(s) ? "out" : askFor(s) ? "check" : "clear";
  });
  const said = new Map(fromLine.flatMap((k, i) => (k ? [[k, lines[i].trim().replace(/^[\s\-–•*·]+/, "").replace(/\*+$/, "")] as const] : [])));

  // Each stop's drawing, as everywhere else in the app
  const pinOn = (n?: number) => stops.find((s) => s.coords && (n === undefined || dayOf(s, plan) === n))?.coords;
  /** Where the group is on a day, as the Plan will have it once these stops are in it (lib/stopArt.ts aroundOf) */
  const around = (n: number) => ((trip.destinations?.length ?? 0) > 1 ? (pinOn(n) ?? aroundOf(trip, n)) : (aroundOf(trip, n) ?? pinOn(n) ?? pinOn()));
  const artOf = (s: ReviewStop) => stopArt({ ...s, chips: s.mode === "stop" ? [] : [modeChip(s.mode)] }, around(dayOf(s, plan))) ?? OWN_PIC;

  const total = Math.max(trip.days.length + plan.extraDays, ...stops.map((s) => dayOf(s, plan)));
  const dateOf = (n: number) => toISODate(addDays(parseISODate(plan.startDate), n - 1));
  const days = [...new Set([...draft.days.map((_, i) => plan.targets[i]), ...stops.map((s) => dayOf(s, plan))])].sort((a, b) => a - b);
  const long = source?.kind === "image" || lines.length > 5;
  const open = stops.find((s) => s.key === editing) ?? null;
  const change = (key: string, patch: Partial<ReviewStop>) => update(key, { seen: true, ...patch });

  const openStop = (key: string) => {
    setEditing(key);
    // The second tap of a double tap would close it again
    onSettle();
  };
  const closeStop = () => {
    setEditing(null);
    // The sheet's buttons lie right over "Add 5 stops"
    onSettle();
  };

  return (
    <>
      <h2 id="im-title" data-page-head tabIndex={-1} className="im-h">
        {many(stops.length, "stop")} found
      </h2>
      <p className="im-sub" role="status">
        {there.size > 0 && there.size === checked.ticked.length ? "All of them are in your plan already." : asks ? `${many(asks, "stop")} ${asks === 1 ? "needs" : "need"} a quick look.` : "Every stop has a day and a time."}
        {looking ? " Finding them on the map." : byAi ? " Orbit's AI can get details wrong, so check each one." : ""}
      </p>
      {!!draft.daysLeftOut && (
        <p className="im-sub">
          <b>
            A trip can be up to {LIMITS.days} days, so the plan&apos;s last {draft.daysLeftOut === 1 ? "day is" : `${draft.daysLeftOut} days are`} left out.
          </b>
        </p>
      )}
      {plan.mismatch && !plan.canMoveStart && plan.draftStart && (
        <p className="im-sub">
          <b>The plan starts on {fmtSpanYear(plan.draftStart, plan.draftStart)}, outside this trip&apos;s dates. Its day 1 goes on day {plan.targets[0]} here.</b>
        </p>
      )}

      {plan.past && plan.canMoveStart && plan.draftStart && (
        <p className="im-sub">
          <b>The plan&apos;s dates have passed: it starts on {fmtSpanYear(plan.draftStart, plan.draftStart)}.</b>
        </p>
      )}
      {cut && (
        <p className="im-sub">
          <b>{cut}</b>
        </p>
      )}

      {/* A scan has nothing to mark, so it isn't shown again; its PDF can be kept in the Vault below */}
      {(lines.length > 0 || source?.kind === "image") && (
        <>
          <SourcePaper source={source} lines={lines} marks={marks} cut={long && !whole} />
          {long && (
            <button type="button" className="nt-all relative z-[1] !mt-0" aria-expanded={whole} onClick={() => setWhole(!whole)}>
              {whole ? "Show less" : "Show the whole page"}
            </button>
          )}
          {marks.some(Boolean) && (
            <div className="im-key" aria-hidden>
              {marks.includes("clear") && <span style={{ "--k": "var(--im-clear)" } as React.CSSProperties}>Clear</span>}
              {marks.includes("check") && <span style={{ "--k": "var(--im-check)" } as React.CSSProperties}>Check</span>}
              {marks.includes("out") && <span style={{ "--k": "var(--im-out)" } as React.CSSProperties}>Left out</span>}
            </div>
          )}
        </>
      )}

      {left.length > 0 && (
        <div className="im-left">
          <button type="button" className="im-leftb" aria-expanded={showLeft} onClick={() => setShowLeft(!showLeft)}>
            <Icon name="info" className="w-[18px] h-[18px]" strokeWidth={1.9} />
            <span>
              {many(left.length, "line")} of the plan {left.length === 1 ? "was" : "were"} not used. {showLeft ? "Hide" : "See"} {left.length === 1 ? "it" : "them"}
            </span>
            <Icon name="chevronDown" className={cn("w-[18px] h-[18px]", showLeft && "rotate-180")} strokeWidth={1.9} />
          </button>
          {showLeft && (
            <ul>
              {left.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {days.map((n) => {
        const list = stops.filter((s) => dayOf(s, plan) === n).sort((a, b) => a.time.localeCompare(b.time));
        const read = draft.days.find((_, i) => plan.targets[i] === n);
        const planned = trip.days[n - 1]?.stops.length ?? 0;
        const dayIdx = draft.days.findIndex((_, i) => plan.targets[i] === n);
        const facts = read ? [...(read.stayNote ? [{ icon: "bed" as const, text: read.stayNote }] : []), ...(read.notes ?? []).map((text) => ({ icon: "alert" as const, text })), ...(read.late ? [{ icon: "timer" as const, text: read.late }] : [])] : [];
        const note = [read?.title, planned ? `${many(planned, "stop")} there already` : ""].filter(Boolean).join(". ");
        if (!list.length && !note && !read?.stay && !facts.length) return null;
        let prev: ReviewStop | null = null;
        // Up to which stop the plan's own km for a drive count: no guess is shown inside it
        let driven = -1;
        return (
          <section key={n} aria-label={`Day ${n}`}>
            <h3 className="im-day">
              {weekdayOf(parseISODate(dateOf(n)), "long")}
              {dayWithoutDate(parseISODate(dateOf(n))) === 0 && (
                <small>
                  {fmtSpan(dateOf(n), dateOf(n))}, day {n}
                </small>
              )}
            </h3>
            {note && <p className="im-daynote">{note}</p>}
            {read && (read.stay || facts.length > 0) && (
              <button type="button" className="im-facts" aria-label={`Change the night stay and notes of day ${n}`} onClick={() => (setDayEditing(dayIdx), onSettle())}>
                {read.stay && (
                  <span>
                    <Icon name="bed" strokeWidth={1.9} />
                    <b>Stay: {read.stay}</b>
                  </span>
                )}
                {facts.map((f, i) => (
                  <span key={i}>
                    <Icon name={f.icon} className={cn(f.icon === "bed" && read.stay && "invisible")} strokeWidth={1.9} />
                    <span>{f.text}</span>
                  </span>
                ))}
                <Icon name="pencil" className="im-pen" strokeWidth={1.9} />
              </button>
            )}
            {list.length > 0 && (
              <div className="nt-box">
                {list.map((s, at) => {
                  const dup = there.has(s.key);
                  const on = goes(s);
                  const ask = wants(s);
                  const nameless = !s.place.trim();
                  const far = at > driven && on && prev?.coords && s.coords ? fromBefore(prev.coords, s.coords) : "";
                  if (s.drive) driven = Math.max(driven, at + s.drive.over);
                  const way = s.drive ? `${fmtKm(s.drive.km)}${s.drive.minutes ? `, ${fmtDrive(s.drive.minutes)}` : ""} to ${s.drive.to}` : "";
                  if (on && s.coords) prev = s;
                  const where = s.pin === "none" ? "Not on the map" : s.pin === "offline" ? "On the map once you're online" : s.pin === "later" ? "Still to be found on the map" : s.town ? `On the map at ${s.town}` : "";
                  const raw = said.get(s.key);
                  const about = [s.mode !== "stop" ? MODE_META[s.mode].label : "", way, s.note, far, where].map((x) => x.replace(/[.\s]+$/, "")).filter(Boolean).join(". ");
                                  const name = s.place || "Unnamed stop";
                  return (
                    <div key={s.key} className={cn("im-stop", !on && "im-off")}>
                      <button type="button" role="checkbox" aria-checked={on} aria-disabled={dup || undefined} aria-label={dup ? `${name}, already in your plan` : `Add ${name}`} className="im-tick" onClick={() => (dup ? undefined : nameless ? openStop(s.key) : update(s.key, { included: !s.included }))}>
                        <i aria-hidden>
                          <Icon name="check" className="w-[15px] h-[15px]" strokeWidth={3} />
                        </i>
                      </button>
                      <button type="button" className="im-open" onClick={() => (openStop(s.key), update(s.key, { seen: true }))}>
                        <span className="im-pic" aria-hidden>
                          <Img sources={[artOf(s)]} eager />
                        </span>
                        <span>
                          {!dup && (
                            <em>
                              {s.noTime ? "No time" : s.estimated && s.said ? s.said : fmtTime(s.time)}
                              {!s.noTime && !s.estimated && s.until && ` to ${fmtTime(s.until)}`}
                              {s.closesAt && !s.noTime && <span>closes {fmtTime(s.closesAt)}</span>}
                            </em>
                          )}
                          <b>{name}</b>
                          <small className={cn(ask && "im-ask")}>{dup ? "Already in your plan" : ask || about || (raw && raw !== s.place ? `From “${raw}”` : "")}</small>
                        </span>
                        <Icon name="chevronRight" strokeWidth={1.9} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      <div className="nt-box im-into">
        <div className="im-trip">
          <TripThumb trip={trip} />
          <span className="min-w-0">
            <small>{newTrip ? "Goes into a new trip" : "Goes into"}</small>
            {newTrip ? <input className="im-name" aria-label="Name of the new trip" value={typedName ?? nameForPlan(draft, plan.startDate)} maxLength={LIMITS.title} onChange={(e) => onName(e.target.value)} /> : <b>{trip.name}</b>}
            {plan.extraDays > 0 && !(plan.canMoveStart && moveStart) && (
              <small>
                {many(plan.extraDays, "day")} more. It will end on {fmtSpan(planEndDate(trip, plan), planEndDate(trip, plan))}
              </small>
            )}
          </span>
        </div>
        {plan.canMoveStart && plan.draftStart && (
          <Pick title="Use the plan's dates" sub={moveStart ? `The trip moves to ${fmtSpanYear(plan.draftStart, planEndDate(trip, plan))}${plan.past ? ", which is over" : ""}` : `They start on ${fmtSpanYear(plan.draftStart, plan.draftStart)}. The trip keeps its own`} on={moveStart} onChange={onMoveStart} />
        )}
        {lists.bookings !== null && <Pick title={`Put ${many(draft.bookings!.length, "booking")} in To-do`} sub={draft.bookings!.join(" ")} on={lists.bookings} onChange={(on) => onLists({ bookings: on })} />}
        {lists.carry !== null && <Pick title={`Make a list, ${CARRY_LIST}`} sub={draft.carry!.join(" ")} on={lists.carry} onChange={(on) => onLists({ carry: on })} />}
        {saveVault !== null && <Pick title="Keep the PDF in the Vault" sub="Everyone on the trip can open it, offline too" on={saveVault} onChange={onSaveVault} />}
      </div>
      {byAi && (
        <div className="flex justify-center mt-2">
          <button type="button" className="nt-under !m-0" onClick={onReport}>
            Report a problem
          </button>
        </div>
      )}

      {dayEditing !== null && draft.days[dayEditing] && (
        <DayFixSheet
          day={draft.days[dayEditing]}
          title={fmtSpan(dateOf(plan.targets[dayEditing]), dateOf(plan.targets[dayEditing]))}
          onChange={(p) => onDay(dayEditing, p)}
          onDone={() => (setDayEditing(null), onSettle())}
          onClose={() => setDayEditing(null)}
        />
      )}
      {open && (
        <StopFixSheet
          stop={open}
          day={dayOf(open, plan)}
          days={total}
          dateOf={dateOf}
          raw={said.get(open.key)}
          there={there.has(open.key)}
          onChange={(p) => change(open.key, p)}
          onLeaveOut={() => {
            update(open.key, { included: !open.included });
            closeStop();
          }}
          onDone={closeStop}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
