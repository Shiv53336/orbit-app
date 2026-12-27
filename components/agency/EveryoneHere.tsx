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
import { Button, buttonCls } from "../ui/Button";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AgencyPage, CARD, LinkRow, initials } from "./kit";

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
  const roll = useMemo(() => (target ? rollCall({ members, positions, target: target.coords, at: target.name, now: now.getTime(), leavesAt: point ? leavesAtMs(trip, point) : null, unit }) : null), [target, members, positions, now, point, trip, unit]);
  const marks = useMemo(() => (roll && target ? rollMarks(roll, target) : []), [roll, target]);
  // The map frames everyone when the page opens and when someone starts or stops sharing, not at every step they take
  const everyone = useMemo<MapView | null>(() => (marks.length ? { key: marks.map((m) => m.id).sort().join(), points: marks.map((m) => m.coords) } : null), [marks]);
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

  return (
    <AgencyPage title="Is everyone here?" onClose={onClose}>
      <div className="space-y-3">
        {live === null ? (
          <p className={cn(CARD, "p-4 t-body text-muted")}>Travellers can share where they are on the days of the trip.</p>
        ) : !target || !roll ? (
          <section className={cn(CARD, "p-4 space-y-3")}>
            <p className="t-body text-ink">Set today&apos;s meeting point first. The map shows who has reached it.</p>
          </section>
        ) : (
          <>
            <div className={cn(CARD, "overflow-hidden")}>
              <div className="relative h-[300px]">
                <RouteMap days={NO_DAYS} focus={null} selected={null} onSelect={() => undefined} unit={unit} tripId={trip.id} extras={extras} />
              </div>
              <div className="p-4 border-t border-line space-y-1">
                <h2 className="t-title font-bold text-ink" aria-live="polite">
                  {roll.headline}
                </h2>
                {said && <p className="t-label text-muted">{said.line}</p>}
                {!point && <p className="t-label text-muted">There is no meeting point for now, so this counts round the next stop.</p>}
                {refused && <p className="t-label font-semibold text-danger">Orbit can&apos;t get the positions. Check that this phone&apos;s date and time are right.</p>}
              </div>
              {(point && manages) || onRollCall ? (
                <div className="px-4 pb-4 flex flex-wrap gap-2">
                  {point && manages && roll.counts.here < roll.total && (
                    <Button variant="accent" size="md" icon="bell" className="flex-1 min-w-36 min-h-12 whitespace-nowrap" onClick={() => void remind()}>
                      Remind the group
                    </Button>
                  )}
                  {onRollCall && (
                    <Button variant="secondary" size="md" icon="check" className="flex-1 min-w-36 min-h-12 whitespace-nowrap" onClick={onRollCall}>
                      Count heads
                    </Button>
                  )}
                </div>
              ) : null}
            </div>
            {GROUPS.map((g) => {
              const rows = roll.rows.filter((r) => r.status === g.key);
              if (!rows.length) return null;
              return (
                <section key={g.key} aria-label={`${g.label}, ${rows.length}`} className={cn(CARD, "px-4 pt-3 pb-1")}>
                  <h3 className="t-label font-semibold text-muted flex items-center gap-2">
                    <span aria-hidden className={cn("w-2.5 h-2.5 rounded-full", g.dot)} />
                    {g.label}, {rows.length}
                  </h3>
                  <ul className="divide-y divide-line">
                    {rows.map((r) => (
                      <Person key={r.memberId} row={r} phone={recordOf(trip, r.memberId).phone || undefined} onMap={r.dot ? () => setView({ key: `${r.memberId}-${Date.now()}`, points: [r.dot!, target.coords] }) : undefined} />
                    ))}
                  </ul>
                </section>
              );
            })}
            <p className="t-label text-muted px-1">{roll.note}</p>
          </>
        )}
        {live !== null && (
          <>
            {!point && (
              <Button variant="secondary" size="md" full icon="flag" className="min-h-12" onClick={() => setSetting(true)}>
                Set today&apos;s meeting point
              </Button>
            )}
            <section aria-label="Your own position" className="space-y-2 pt-1">
              <div className="flex items-center gap-3 px-1">
                <p className="flex-1 min-w-0 t-label font-semibold text-ink">This phone is</p>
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
            </section>
            <p className="t-label text-muted px-1 flex gap-2">
              <Icon name="shield" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
              Only the people who run this trip see this page. Each traveller chose to share, and it stops at midnight.
            </p>
            {positions.length > 0 && (
              <Button variant="dangerSoft" size="md" full className="min-h-12" loading={ending} onClick={() => void end()}>
                End sharing for today
              </Button>
            )}
          </>
        )}
      </div>
      {setting && live !== null && <MeetingPointSheet day={live} point={null} onClose={() => setSetting(false)} />}
    </AgencyPage>
  );
}
const NO_DAYS: never[] = [];

function Person({ row, phone, onMap }: { row: RollRow; phone?: string; onMap?: () => void }) {
  const words = (
    <>
      <span aria-hidden className="w-10 h-10 rounded-full bg-orbit-100 text-orbit-700 t-label font-bold flex items-center justify-center shrink-0">
        {initials(row.name)}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink break-words">{row.name}</span>
        <span className="block t-label text-muted">{row.line}</span>
        {row.late && <span className="block t-label font-semibold text-danger">Can&apos;t walk back before the group leaves</span>}
      </span>
    </>
  );
  return (
    <li className="py-2 flex items-center gap-3">
      {onMap ? (
        <button type="button" onClick={onMap} className="flex-1 min-w-0 min-h-12 flex items-center gap-3 text-left">
          {words}
          <span className="sr-only">, show on the map</span>
        </button>
      ) : (
        <div className="flex-1 min-w-0 min-h-12 flex items-center gap-3">{words}</div>
      )}
      {phone && row.status !== "here" && (
        <a href={`tel:${phone}`} aria-label={`Call ${row.name}`} className={buttonCls({ variant: "secondary", size: "md", className: "min-h-12 shrink-0 gap-1.5" })}>
          <Icon name="phone" className="w-4 h-4" strokeWidth={2.2} />
          Call
        </a>
      )}
    </li>
  );
}

/** The one way in from the Manage tab, on the days of the trip. */
export function EveryoneHereRow({ onRollCall }: { onRollCall: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn(CARD, "overflow-hidden")}>
      <LinkRow icon="map" title="See who is here on a map" text="Shows the travellers who share where they are" onClick={() => setOpen(true)} />
      {open && (
        <EveryoneHere
          onClose={() => setOpen(false)}
          onRollCall={() => {
            setOpen(false);
            onRollCall();
          }}
        />
      )}
    </div>
  );
}
