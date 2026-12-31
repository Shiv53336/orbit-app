"use client";

import { useMemo, useState } from "react";
import { canManage } from "@/lib/agency";
import { dayDate, fmtTime, sortStops } from "@/lib/dates";
import { navigateUrl } from "@/lib/geo";
import { deleteStop, editStop, linksOf, moveStopToDay, restoreStop, setTimes } from "@/lib/ops";
import { fixedStops, step } from "@/lib/planOrder";
import { dayTitle, stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { sayDay, sayTripDay } from "@/lib/planWords";
import { switchTab } from "@/lib/router";
import { edgeOfDay, nudgeTime } from "@/lib/stopTime";
import { closingSaid, saysClosingTime } from "@/lib/closingWords";
import { VAULT_STYLE } from "@/lib/theme";
import { isSkipped } from "@/lib/skipped";
import type { Stop } from "@/lib/types";
import { saveScroll, useTripUI } from "@/lib/ui-state";
import { PaperButton, paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet, useEscape } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { Chips } from "../parts";
import { useTripData } from "../TripContext";
import { DEFAULT_TITLE, type PlanActs } from "./acts";
import { LineIcon, StopPic } from "./StopPic";

/** Saves a day's new order onto the trip as it is now; the toast says where the stop went, and Undo puts the times back. */
export async function saveOrder(tripId: string, day: number, times: Record<string, string>, say: string) {
  try {
    const undo = await setTimes(tripId, day, times);
    toast(say, { label: "Undo", run: () => void undo() });
  } catch (e) {
    toastError(`Couldn't save: ${(e as Error).message}`);
  }
}

/** A stop's own sheet: go there, mark it done, move it, change it. Every change can be undone. */
export function StopActions({ stop, day, acts, onClose }: { stop: Stop; day: number; acts: PlanActs; onClose: () => void }) {
  const { trip, user, docs, photos, expenses, bookings, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [, setUI] = useTripUI(trip.id);
  const [moving, setMoving] = useState(false);
  const [more, setMore] = useState(false);
  /** "15 min later" would be tomorrow: said here, and nothing is changed */
  const [edge, setEdge] = useState(false);
  const name = stopPlace(stop, en);
  /** Left out today by Running late: the one thing to do is to put it back */
  const skipped = isSkipped(stop);
  const note = stopNote(stop, en);
  const stops = useMemo(() => sortStops(trip.days[day - 1]?.stops ?? []), [trip.days, day]);
  const linked = docs.filter((d) => d.stopId === stop.id);
  // The closing time stands with the stop's own, unless its note already says it
  const said = !!stop.closesAt && closingSaid(note, stop.closesAt);
  const chips = (stop.chips ?? []).filter((c) => !(stop.closesAt && saysClosingTime(c.text)));

  // "Dinner, rest" with no pin is nowhere to navigate to
  const way = navigateUrl(stop);

  function change(to: NonNullable<ReturnType<typeof step>>) {
    onClose();
    void saveOrder(trip.id, day, to.times, `${name} is now at ${fmtTime(to.time)}`);
  }

  async function later(by: number) {
    const t = nudgeTime(stop.time, by);
    if (!t) return setEdge(true);
    onClose();
    const undo = await editStop(trip.id, stop, day, { time: t }, null, docs);
    toast(`${name} is now at ${fmtTime(t)}`, { label: "Undo", run: () => void undo() });
  }

  async function moveTo(n: number) {
    onClose();
    const undo = await moveStopToDay(trip.id, stop.id, n, docs);
    toast(`${name} moved to ${sayTripDay(trip, n, true)}`, { label: "Undo", run: () => void undo() });
  }

  async function remove() {
    const links = linksOf(stop.id, { docs, photos, expenses, bookings });
    onClose();
    await deleteStop(trip, stop.id, { docs, photos, expenses, bookings });
    toast(`${name} removed`, { label: "Undo", run: () => void restoreStop(trip.id, day, stop, links) });
  }

  function addExpense() {
    onClose();
    setUI({ addExpenseAt: stop.id });
    switchTab(trip.id, "expenses");
  }

  // The places are pinned on the map: the one beside the days on a wide window, else the Map view
  function nearHere() {
    onClose();
    setUI(document.querySelector("[data-plan-aside]") ? { nearStop: stop.id } : { nearStop: stop.id, planView: "map", mapDay: day });
  }

  // Photos taken here open in the Photos section, on this stop's place tile
  const here = photos.filter((p) => p.stopId === stop.id && p.day === day).length;
  function seePhotos() {
    onClose();
    setUI({ photoStop: stop.id, photoDay: "all", photoBy: null, photoView: "day-stop" });
    // From the top, so the picked place tile is in view
    saveScroll(trip.id, "photos", 0);
    switchTab(trip.id, "photos");
  }

  // The stop's name is under the date, with its picture: a screen reader hears it first, as the sheet's name
  const heading = (
    <span className="pl-sht">
      {!moving && <span className="sr-only">{name}, </span>}
      {moving ? `Move ${name}` : sayDay(dayDate(trip, day))}
    </span>
  );
  if (moving)
    return (
      <Sheet open onClose={onClose} title={heading}>
        <BackTo onBack={() => setMoving(false)} />
        <div>
          {trip.days.map((d, i) => {
            if (i + 1 === day) return null;
            const t = dayTitle(d, en);
            return (
              <button key={i} type="button" onClick={() => void moveTo(i + 1)} className="pl-o">
                <Icon name="calendar" strokeWidth={1.9} />
                <span>
                  {sayDay(dayDate(trip, i + 1))}
                  <small>{[`Day ${i + 1}`, t && !DEFAULT_TITLE.test(t) ? t : ""].filter(Boolean).join(", ")}</small>
                </span>
              </button>
            );
          })}
        </div>
        <p className="pl-p">It keeps its time and its tickets.</p>
      </Sheet>
    );

  // The label and the change are one and the same (lib/planOrder.ts step), so it always does what it says
  const up = canEdit ? step(stops, stop.id, -1) : null;
  const down = canEdit ? step(stops, stop.id, 1) : null;
  const fixed = canEdit && !stop.done && fixedStops(stops).has(stop.id);
  // The agency and its leaders have no Expenses tab
  const canSpend = !canManage(trip, user.id);
  const rest = (
    <>
      {canSpend && <Row icon="card" onClick={addExpense} label="Add expense here" />}
      {here > 0 && <Row icon="image" onClick={seePhotos} label="Photos here" side={String(here)} />}
      <Row icon="search" onClick={nearHere} label="Near this stop" sub="Toilets, water, cash, pharmacy, food" />
    </>
  );
  return (
    <Sheet open onClose={onClose} title={heading}>
      <div>
        <div className="pl-who">
          <StopPic stop={stop} className="pl-pic-tile pl-pic-big" />
          <span>
            <b>{name}</b>
            <small>
              {skipped ? `Skipped, was at ${fmtTime(stop.time)}` : fmtTime(stop.time)}
              {stop.closesAt && !said && `, closes ${fmtTime(stop.closesAt)}`}
              {note && `\n${note}`}
            </small>
          </span>
        </div>
        {chips.length > 0 && <Chips chips={chips} className="pb-3" />}
        <div className="pp-acts pb-2">
          {skipped && canEdit && (
            <PaperButton
              tone="gold"
              onClick={() => {
                onClose();
                acts.putBack(stop);
              }}
            >
              Put it back
            </PaperButton>
          )}
          {way && (
            <a href={way} target="_blank" rel="noopener noreferrer" onClick={onClose} className={paperBtn(skipped && canEdit ? "line" : "gold")}>
              <Icon name="navigate" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
              Navigate
            </a>
          )}
          {canEdit && !skipped && (
            <PaperButton
              tone="line"
              icon={stop.done ? undefined : "check"}
              onClick={() => {
                onClose();
                acts.toggleDone(stop);
              }}
            >
              {stop.done ? "Not done yet" : "Mark done"}
            </PaperButton>
          )}
        </div>
        {linked.map((d) => (
          <Row
            key={d.id}
            icon={VAULT_STYLE[d.category]?.icon ?? "ticket"}
            label={d.title}
            sub={d.code || "Open the ticket"}
            onClick={() => {
              onClose();
              acts.viewDoc(d);
            }}
          />
        ))}
        {up && (
          <button type="button" className="pl-o" onClick={() => change(up)}>
            <LineIcon name="up" />
            <span>Move earlier, to {fmtTime(up.time)}</span>
          </button>
        )}
        {down && (
          <button type="button" className="pl-o" onClick={() => change(down)}>
            <LineIcon name="down" />
            <span>Move later, to {fmtTime(down.time)}</span>
          </button>
        )}
        {fixed && (
          <Row
            icon="lock"
            label="Fixed time"
            sub={`It stays at ${fmtTime(stop.time)} when the day gets a new order`}
            onClick={() => {
              onClose();
              acts.editStop(stop, day, { timing: true });
            }}
          />
        )}
        {canEdit && (
          <button
            type="button"
            className="pl-o"
            onClick={() => {
              onClose();
              acts.editStop(stop, day);
            }}
          >
            <Icon name="pencil" strokeWidth={1.9} />
            <span>Edit time and note</span>
          </button>
        )}
        {canEdit ? (
          <>
            <button type="button" className="pl-o" onClick={() => setMore((m) => !m)} aria-expanded={more}>
              <Icon name="more" strokeWidth={3} />
              <span>{more ? "Less" : "More for this stop"}</span>
              <Icon name="chevronDown" className={cn("pl-end transition-transform", more && "rotate-180")} strokeWidth={2} />
            </button>
            {more && (
              <>
                {rest}
                {trip.days.length > 1 && <Row icon="calendar" onClick={() => setMoving(true)} label="Move to another day" />}
                <div className="pl-lc !mt-2.5 !mb-2.5">
                  <button type="button" onClick={() => void later(15)}>
                    15 min later
                  </button>
                  <button type="button" onClick={() => void later(30)}>
                    30 min later
                  </button>
                </div>
                {edge && (
                  <p role="alert" className="pl-wrn !mt-0 mb-2.5">
                    <span>{edgeOfDay(1)}</span>
                  </p>
                )}
              </>
            )}
            <button type="button" className="pl-o pl-o-red" onClick={() => void remove()}>
              <Icon name="trash" strokeWidth={1.9} />
              <span>Remove from plan</span>
            </button>
          </>
        ) : (
          rest
        )}
      </div>
    </Sheet>
  );
}

/** While the days to move to are shown, Back returns to the stop's own sheet instead of closing it */
function BackTo({ onBack }: { onBack: () => void }) {
  useEscape(true, onBack);
  return null;
}

function Row({ icon, label, sub, side, onClick }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; sub?: string; side?: string; onClick: () => void }) {
  return (
    <button type="button" className="pl-o" onClick={onClick}>
      <Icon name={icon} strokeWidth={1.9} />
      <span>
        {label}
        {sub && <small>{sub}</small>}
      </span>
      {side && <small className="!inline tabular-nums">{side}</small>}
      <Icon name="chevronRight" className="pl-end" strokeWidth={2} />
    </button>
  );
}
