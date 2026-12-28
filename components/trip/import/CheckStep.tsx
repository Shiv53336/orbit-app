"use client";

import { useMemo, useState } from "react";
import { addDays, fmtSpan, fmtTime, parseISODate, toISODate } from "@/lib/dates";
import { planEndDate } from "@/lib/import/apply";
import { LIMITS, MODE_META, nameForPlan, type ImportDraft } from "@/lib/import/draft";
import { checkPlan, dayOf, matchLines } from "@/lib/import/review";
import { haversineKm, ROAD_FACTOR } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { getDistanceUnit, inUnit, unitWord } from "@/lib/units";
import { usePlacePhotos } from "@/lib/usePlacePhotos";
import type { LatLng, Trip } from "@/lib/types";
import { Img } from "../../paper";
import { CreditedThumb, CreditsButton, photoCredit, useCredits } from "../../screens/newtrip/TripCredits";
import { Icon } from "../../ui/Icon";
import { Checkbox } from "../../ui/Toggle";
import { cn } from "../../ui/cn";
import { askFor, MAX_LINES, type ReviewStop, type Source } from "./model";
import { SourcePaper, type LineMark } from "./SourcePaper";
import { StopFixSheet } from "./StopFixSheet";

const many = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** In km or miles, as this phone shows distances everywhere else (lib/units.ts) */
function fromBefore(a: LatLng, b: LatLng): string {
  const unit = getDistanceUnit();
  return `${inUnit(haversineKm(a, b) * ROAD_FACTOR, unit).toLocaleString()} ${unitWord(unit)} from the stop before`;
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
  onReport: () => void;
  /** Something opened or closed under the finger (see useQuiet) */
  onSettle: () => void;
}) {
  const online = useOnline();
  const [whole, setWhole] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [tripCredit, onCredit] = useCredits();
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

  // Photos of the places that have a pin, as everywhere else in the app
  const sights = stops.filter((s) => s.mode === "stop" && s.coords).map((s) => ({ name: s.placeEn || s.place, coords: s.coords! }));
  const photos = usePlacePhotos(sights, online && !looking);
  const photoOf = (s: ReviewStop): PlacePhoto | undefined => (s.coords ? photos[photoKey(s.placeEn || s.place, s.coords)] : undefined);
  const shownPhotos = [...new Map(stops.flatMap((s) => (photoOf(s) ? [[photoOf(s)!.source, photoOf(s)!] as const] : []))).values()];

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
          <b>The plan starts on {fmtSpan(plan.draftStart, plan.draftStart)}, outside this trip&apos;s dates. Its day 1 goes on day {plan.targets[0]} here.</b>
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

      {days.map((n) => {
        const list = stops.filter((s) => dayOf(s, plan) === n).sort((a, b) => a.time.localeCompare(b.time));
        const read = draft.days.find((_, i) => plan.targets[i] === n);
        const planned = trip.days[n - 1]?.stops.length ?? 0;
        const note = [read?.title, read?.stay ? `Stay: ${read.stay}` : "", planned ? `${many(planned, "stop")} there already` : ""].filter(Boolean).join(". ");
        if (!list.length && !note) return null;
        let prev: ReviewStop | null = null;
        return (
          <section key={n} aria-label={`Day ${n}`}>
            <h3 className="im-day">
              {parseISODate(dateOf(n)).toLocaleDateString("en-US", { weekday: "long" })}
              <small>
                {fmtSpan(dateOf(n), dateOf(n))}, day {n}
              </small>
            </h3>
            {note && <p className="im-daynote">{note}</p>}
            {list.length > 0 && (
              <div className="nt-box">
                {list.map((s) => {
                  const dup = there.has(s.key);
                  const on = goes(s);
                  const ask = wants(s);
                  const nameless = !s.place.trim();
                  const far = on && prev?.coords && s.coords ? fromBefore(prev.coords, s.coords) : "";
                  if (on && s.coords) prev = s;
                  const where = s.pin === "none" ? "Not on the map" : s.pin === "offline" ? "On the map once you're online" : "";
                  const raw = said.get(s.key);
                  const about = [s.mode !== "stop" ? MODE_META[s.mode].label : "", s.note, far].filter(Boolean).join(". ");
                  const photo = photoOf(s);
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
                          {s.mode === "stop" ? <Icon name="pin" className="w-5 h-5" strokeWidth={1.9} /> : MODE_META[s.mode].icon}
                          {photo && <Img sources={[photo.thumb]} />}
                        </span>
                        <span>
                          {!dup && <em>{s.noTime ? "No time" : fmtTime(s.time)}</em>}
                          <b>{name}</b>
                          <small className={cn(ask && "im-ask")}>{dup ? "Already in your plan" : ask || about || where || (raw && raw !== s.place ? `From “${raw}”` : "")}</small>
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
          <CreditedThumb trip={trip} onCredit={onCredit} />
          <span className="min-w-0">
            <small>Goes into</small>
            <b>{newTrip ? `A new trip, ${nameForPlan(draft, plan.startDate)}` : trip.name}</b>
            {plan.extraDays > 0 && !(plan.canMoveStart && moveStart) && (
              <small>
                {many(plan.extraDays, "day")} more. It will end on {fmtSpan(planEndDate(trip, plan), planEndDate(trip, plan))}
              </small>
            )}
          </span>
        </div>
        {plan.canMoveStart && plan.draftStart && (
          <label className="im-opt">
            <span>
              <b>Use the plan&apos;s dates</b>
              <small>{moveStart ? `The trip moves to ${fmtSpan(plan.draftStart, planEndDate(trip, plan))}` : `They start on ${fmtSpan(plan.draftStart, plan.draftStart)}. The trip keeps its own`}</small>
            </span>
            <Checkbox checked={moveStart} onChange={onMoveStart} />
          </label>
        )}
        {saveVault !== null && (
          <label className="im-opt">
            <span>
              <b>Keep the PDF in the Vault</b>
              <small>Everyone on the trip can open it, offline too</small>
            </span>
            <Checkbox checked={saveVault} onChange={onSaveVault} />
          </label>
        )}
      </div>
      <div className="flex justify-center flex-wrap gap-x-2 mt-2">
        {byAi && (
          <button type="button" className="nt-credits !m-0" onClick={onReport}>
            Report a problem
          </button>
        )}
        <CreditsButton credits={[...tripCredit, ...shownPhotos.map(photoCredit)]} className="!m-0" />
      </div>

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
