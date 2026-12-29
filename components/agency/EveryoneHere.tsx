"use client";

import { useMemo, useState } from "react";
import { canManage, withUpdate } from "@/lib/agency";
import { tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { liveStop } from "@/lib/liveStop";
import { lookedFor, rollMarks } from "@/lib/location/marks";
import { meetingMessage } from "@/lib/location/meetingOps";
import { countdown, currentMeetingPoint, leavesAtMs } from "@/lib/location/meetingPoint";
import { rollCall, type RollRow, type RollStatus } from "@/lib/location/rollcall";
import { usePositions } from "@/lib/location/useLocation";
import type { MapExtras, MapView } from "@/lib/mapExtras";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { recordOf } from "@/lib/people";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import type { LatLng } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { ShareLocationCard } from "../location/ShareLocation";
import { MeetingPointSheet } from "../trip/MeetingPoint";
import { shortPlace } from "../trip/placeName";
import { RouteMap } from "../trip/RouteMap";
import { useTripData } from "../trip/TripContext";
import { confirmAction } from "../ui/Confirm";
import { Segmented } from "../ui/Segmented";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PaperButton, PaperPage, Ticket } from "../paper";
import { Call, Face } from "./manage/bits";

/** The first words of each group, and the dot beside it: the same colours as on the map */
const GROUPS: { key: RollStatus; label: string; dot: string }[] = [
  { key: "far", label: "Far away", dot: "bg-danger" },
  { key: "coming", label: "On the way", dot: "bg-gold-500" },
  { key: "unsure", label: "Rough position only", dot: "bg-gold-500" },
  { key: "stale", label: "Not seen lately", dot: "bg-muted" },
  { key: "here", label: "Here", dot: "bg-success" },
  { key: "off", label: "Not sharing", dot: "bg-line" },
];

/**
 * "Is everyone here?" for whoever runs the trip: the travellers who chose to share, on a map round today's
 * meeting point, farthest first. Positions help; the head count in Roll call stays the record.
 */
export function EveryoneHere({ onClose, onRollCall }: { onClose: () => void; /** Opens the head count, where there is one */ onRollCall?: () => void }) {
  const { trip, user } = useTripData();
  const unit = useDistanceUnit();
  const [en] = usePlanEnglish(trip);
  const now = useNow(15_000);
  const phase = tripPhase(trip, now);
  const live = phase.phase === "live" ? phase.day : null;
  const { positions, refused, endDay } = usePositions(trip, user.id, live !== null);
  const [setting, setSetting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [bus, setBus] = useState<"leader" | "bus">("leader");
  const [view, setView] = useState<MapView | null>(null);

  // Round the meeting point; with none today, round the stop the group is at or going to
  const point = currentMeetingPoint(trip, now);
  const stop = useMemo(() => liveStop(trip, now)?.stop ?? null, [trip, now]);
  const target = useMemo<{ name: string; coords: LatLng } | null>(() => (point ? { name: point.name, coords: point.coords } : stop?.coords ? { name: shortPlace(stopPlace(stop, en)), coords: stop.coords } : null), [point, stop, en]);
  const members = useMemo(() => lookedFor(trip), [trip]);
  const roll = useMemo(
    () => (target ? rollCall({ members, positions, target: target.coords, at: target.name, now: now.getTime(), leavesAt: point ? leavesAtMs(trip, point) : null, unit }) : null),
    [target, members, positions, now, point, trip, unit],
  );
  const marks = useMemo(() => (roll && target ? rollMarks(roll, target) : []), [roll, target]);
  // The map frames everyone when the page opens and when someone starts or stops sharing, not at every step they take
  const everyone = useMemo<MapView | null>(
    () =>
      marks.length
        ? {
            key: marks
              .map((m) => m.id)
              .sort()
              .join(),
            points: marks.map((m) => m.coords),
          }
        : null,
    [marks],
  );
  const extras: MapExtras = useMemo(() => ({ marks, view: view ?? everyone }), [marks, view, everyone]);
  const said = point ? countdown(trip, point, now.getTime(), "The group") : null;
  const manages = canManage(trip, user.id);

  async function remind() {
    if (!point) return;
    try {
      await repo().updateTrip(trip.id, { updates: withUpdate(trip.updates, "meeting", meetingMessage(point), user.id, Date.now()) }, trip);
      notifyTrip(trip.id, "update");
      toast("Sent to the group");
    } catch {
      toastError("Couldn't send it. Check your signal.");
    }
  }
  async function end() {
    if (!(await confirmAction({ title: "End sharing for today?", message: "Every traveller's position is deleted now. Anyone can turn sharing on again themselves.", confirmLabel: "End sharing" }))) return;
    setEnding(true);
    try {
      await endDay();
      toast("Sharing ended for today");
    } catch {
      toastError("Couldn't end sharing. Check your signal and try again.");
    } finally {
      setEnding(false);
    }
  }

  const running = live !== null && !!target && !!roll;
  const remindable = !!point && manages && !!roll && roll.counts.here < roll.total;
  return (
    <PaperPage
      className="ag-page"
      title="Who is here"
      backLabel="Back to the trip"
      onClose={onClose}
      trip={trip}
      pill={trip.name}
      heading={running ? <span aria-live="polite">{roll.headline}</span> : "Who is here?"}
      sub={said?.line ?? (target ? "Round the next stop" : "The people who share where they are")}
    >
      {!running ? (
        <Ticket
          label="Who is here"
          stub={
            live !== null ? (
              <PaperButton tone="gold" icon="flag" className="w-full" onClick={() => setSetting(true)}>
                Set today&apos;s meeting point
              </PaperButton>
            ) : undefined
          }
        >
          <h2 className="pp-tk-title mt-0">{live === null ? "Not on yet" : "Where do you meet?"}</h2>
          <p className="pp-note">{live === null ? "Travellers can share where they are on the days of the trip." : "Set today's meeting point first. The map shows who has reached it."}</p>
        </Ticket>
      ) : (
        <Ticket
          label="The map"
          stub={
            remindable || onRollCall ? (
              <div className="pp-acts">
                {remindable && (
                  <PaperButton tone="gold" icon="bell" onClick={() => void remind()}>
                    Remind the group
                  </PaperButton>
                )}
                {onRollCall && (
                  <PaperButton icon="check" onClick={onRollCall}>
                    Count heads
                  </PaperButton>
                )}
              </div>
            ) : undefined
          }
        >
          <div className="relative h-[270px] -mx-2 -mt-1 rounded-2xl overflow-hidden">
            <RouteMap days={NO_DAYS} focus={null} selected={null} onSelect={() => undefined} unit={unit} tripId={trip.id} extras={extras} />
          </div>
          {!point && <p className="pp-note mt-3">There is no meeting point for now, so this counts round the next stop.</p>}
          {refused && <p className="mg-err mt-3">Orbit can&apos;t get the positions. Check that this phone&apos;s date and time are right.</p>}
        </Ticket>
      )}
      {running && (
        <>
          {GROUPS.map((g) => {
            const rows = roll.rows.filter((r) => r.status === g.key);
            if (!rows.length) return null;
            return (
              <section key={g.key} aria-label={`${g.label}, ${rows.length}`} className="pp-card mg-box">
                <div className="mg-box-h">
                  <span aria-hidden className={cn("w-2.5 h-2.5 rounded-full", g.dot)} />
                  <h2>{g.label}</h2>
                  <span>{rows.length}</span>
                </div>
                <ul>
                  {rows.map((r) => (
                    <Person key={r.memberId} row={r} phone={recordOf(trip, r.memberId).phone} onMap={r.dot ? () => setView({ key: `${r.memberId}-${Date.now()}`, points: [r.dot!, target.coords] }) : undefined} />
                  ))}
                </ul>
              </section>
            );
          })}
          <p className="mg-hint px-5 pt-3">{roll.note}</p>
        </>
      )}
      {live !== null && (
        <>
          <section aria-label="Your own position" className="px-4 pt-5 space-y-2.5">
            {running && !point && (
              <PaperButton className="w-full" icon="flag" onClick={() => setSetting(true)}>
                Set today&apos;s meeting point
              </PaperButton>
            )}
            <div className="flex items-center gap-3 px-1">
              <p className="flex-1 min-w-0 t-body font-semibold text-ink">This phone is</p>
              <Segmented
                label="This phone is"
                className="w-56 shrink-0"
                options={[
                  { key: "leader", label: "With me" },
                  { key: "bus", label: "On the bus" },
                ]}
                value={bus}
                onChange={setBus}
              />
            </div>
            <ShareLocationCard trip={trip} uid={user.id} audience="group" kind={bus} />
            {positions.length > 0 && (
              <PaperButton className="w-full" loading={ending} onClick={() => void end()}>
                End sharing for today
              </PaperButton>
            )}
          </section>
          <p className="mg-foot">Only the people who run this trip see this page. Each traveller chose to share, and it stops at midnight.</p>
        </>
      )}
      {setting && live !== null && <MeetingPointSheet day={live} point={null} onClose={() => setSetting(false)} />}
    </PaperPage>
  );
}
const NO_DAYS: never[] = [];

function Person({ row, phone, onMap }: { row: RollRow; phone: string; onMap?: () => void }) {
  const words = (
    <>
      <Face name={row.name} />
      <span className="mg-row-t">
        <b>{row.name}</b>
        <small>{row.line}</small>
        {row.late && <small className="mg-sorry">Can&apos;t walk back before the group leaves</small>}
      </span>
    </>
  );
  return (
    <li className="mg-p">
      {onMap ? (
        <button type="button" onClick={onMap} className="flex-1 min-w-0 min-h-12 flex items-center gap-3 text-left">
          {words}
          <span className="sr-only">, show on the map</span>
        </button>
      ) : (
        <div className="flex-1 min-w-0 min-h-12 flex items-center gap-3">{words}</div>
      )}
      {row.status !== "here" && <Call phone={phone} who={row.name} />}
    </li>
  );
}
