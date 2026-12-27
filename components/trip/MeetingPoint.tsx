"use client";

import { useId, useMemo, useState } from "react";
import { dayDate, fmtTime, fmtWeekdayMonthDay, sortStops } from "@/lib/dates";
import { mapsPlaceUrl, nearestKnownCoords } from "@/lib/geo";
import { useBlobUrl, useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { compressReceipt } from "@/lib/image";
import { canManage } from "@/lib/agency";
import { putMeetingPhoto, removeMeetingPoint, saveMeetingPoint } from "@/lib/location/meetingOps";
import { countdown, currentMeetingPoint, meetingFigures, meetingPointProblem } from "@/lib/location/meetingPoint";
import { useMyPosition } from "@/lib/location/useLocation";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import type { DocFile, LatLng, MeetingPoint } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { seesPositions } from "@/lib/location/consent";
import { whereProblem } from "@/lib/location/whereProblem";
import { isNative } from "@/lib/native";
import { ShareLocationCard } from "../location/ShareLocation";
import { Button, buttonCls } from "../ui/Button";
import { TextField } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { CenterModal, Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { SwitchRow } from "../ui/Toggle";
import { cn } from "../ui/cn";
import { SOFT_CARD } from "./parts";
import { PinDrop } from "./PinDrop";
import { shortPlace } from "./placeName";
import { useTripData } from "./TripContext";

/**
 * Where the group meets: the card everyone sees (the top of today's plan, and under the map), and the
 * sheet the organiser fills in. How far away I am is worked out on this phone and never sent.
 */

function Figure({ value, label, tone }: { value: string; label: string; tone?: string }) {
  return (
    <div className="text-center px-1.5 py-2 min-w-0">
      <p className={cn("t-body font-bold tabular-nums whitespace-nowrap", tone ?? "text-ink")}>{value}</p>
      <p className="t-caption text-muted">{label}</p>
    </div>
  );
}

export function MeetingPointCard({ point, onMap, onEdit, className }: { point: MeetingPoint; /** Show it on the map */ onMap?: () => void; onEdit?: () => void; className?: string }) {
  const { trip } = useTripData();
  const unit = useDistanceUnit();
  const now = useNow(20_000);
  const titleId = useId();
  const photo = useBlobUrl(point.photo?.blobKey);
  const [big, setBig] = useState(false);
  // Reads only while this card is on screen, and only once the phone has said yes: the phone's question needs a tap
  const mine = useMyPosition(true);
  const [asked, setAsked] = useState<string | null>(null);
  const said = countdown(trip, point, now.getTime(), "The group");
  const f = meetingFigures(trip, point, mine.fix, now.getTime(), unit);
  const by = trip.members.find((m) => m.userId === point.by)?.name.split(/\s+/)[0];
  const setAt = new Date(point.at);
  const same = setAt.toDateString() === now.toDateString();
  const setWhen = same ? setAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : setAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  return (
    <section aria-labelledby={titleId} className={cn("overflow-hidden", SOFT_CARD, className)}>
      {photo && (
        <button type="button" onClick={() => setBig(true)} aria-label={`Photo of ${point.name}, full size`} className="block w-full h-36 bg-well">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt="" className="w-full h-full object-cover" />
        </button>
      )}
      <div className="p-3.5">
        <div className="flex items-start gap-3">
          <span aria-hidden className="w-10 h-10 rounded-xl bg-gold-400 text-ongold flex items-center justify-center shrink-0">
            <Icon name="flag" className="w-5 h-5" strokeWidth={2.2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="t-caption font-semibold text-muted">Meeting point · {[by && `from ${by}`, setWhen].filter(Boolean).join(", ")}</p>
            <h2 id={titleId} className="t-title font-bold text-ink [overflow-wrap:anywhere]">
              {point.name}
            </h2>
          </div>
          {onEdit && (
            <button type="button" onClick={onEdit} className="min-h-12 min-w-12 -mt-1.5 -mr-1.5 px-2 t-label font-semibold text-orbit-700 dark:text-orbit-300">
              Edit
            </button>
          )}
        </div>
        {said && <p className="mt-2 t-body font-semibold text-ink">{said.line}</p>}
        {point.note?.trim() && <p className="mt-1 t-label text-ink whitespace-pre-line [overflow-wrap:anywhere]">{point.note}</p>}

        {(f.fromNow || f.walk || f.distance) && (
          <div className="mt-3 grid grid-flow-col auto-cols-fr rounded-2xl border border-line divide-x divide-line bg-warmbg">
            {f.leaves && <Figure value={f.leaves} label="leaves" />}
            {f.fromNow && <Figure value={f.fromNow} label="from now" />}
            {f.walk && <Figure value={f.walk} label="your walk" tone={f.late ? "text-danger" : undefined} />}
            {!f.walk && f.distance && <Figure value={f.distance} label="away" />}
          </div>
        )}
        {f.line && (
          <p className={cn("mt-2 t-label", f.late ? "font-semibold text-danger" : "text-muted")}>
            {f.late ? "On foot you would get there after the group leaves. " : ""}
            {f.line}
          </p>
        )}
        {asked && !mine.fix && (
          <p className="mt-2 t-label text-muted" role="status">
            {whereProblem(mine.problem, isNative()) ?? asked}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <a href={mapsPlaceUrl({ place: point.name, coords: point.coords })} target="_blank" rel="noopener noreferrer" className={buttonCls({ variant: "primary", size: "md", className: "flex-1 min-w-32 min-h-12 gap-1.5 whitespace-nowrap" })}>
            <Icon name="navigate" className="w-4 h-4" strokeWidth={2.2} />
            Google Maps
          </a>
          {onMap && (
            <Button variant="secondary" size="md" className="flex-1 min-w-32 min-h-12 whitespace-nowrap" icon="map" onClick={onMap}>
              On the map
            </Button>
          )}
          {!mine.fix && mine.access === "ask" && (
            <Button variant="secondary" size="md" className="flex-1 min-w-32 min-h-12 whitespace-nowrap" icon="compass" onClick={() => void mine.ask().then((a) => setAsked(a === "granted" || a === "rough" ? "Finding where you are…" : whereProblem(a, isNative())))}>
              How far am I?
            </Button>
          )}
        </div>
        {!mine.fix && mine.access === "ask" && <p className="mt-2 t-caption text-muted">Worked out on this phone. Nobody is told where you are.</p>}
      </div>
      {big && photo && (
        <CenterModal open onClose={() => setBig(false)} label={`Photo of ${point.name}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt={`Meeting point: ${point.name}`} className="w-full max-h-[70vh] object-contain bg-well" />
          <div className="p-3">
            <Button variant="secondary" size="md" full className="min-h-12" onClick={() => setBig(false)}>
              Close
            </Button>
          </div>
        </CenterModal>
      )}
    </section>
  );
}

/** The top of today's plan: today's next meeting point, or, for whoever runs the trip, the way to set one. */
export function TodayMeetingPoint({ day, onMap }: { day: number; onMap: () => void }) {
  const { trip, user, canEdit } = useTripData();
  const now = useNow(20_000);
  const [editing, setEditing] = useState<MeetingPoint | "new" | null>(null);
  const point = currentMeetingPoint(trip, now);
  return (
    <>
      {point ? (
        <MeetingPointCard key={point.id} point={point} onMap={onMap} onEdit={canEdit ? () => setEditing(point) : undefined} />
      ) : (
        canManage(trip, user.id) && (
          <Button variant="secondary" size="md" full icon="flag" className="min-h-12" onClick={() => setEditing("new")}>
            Set today&apos;s meeting point
          </Button>
        )
      )}
      {/* For travellers: the people who run the trip see who shares, so they have nothing to share with themselves */}
      {(point || trip.agency) && !seesPositions(trip, user.id) && <ShareLocationCard trip={trip} uid={user.id} quiet />}
      {editing && <MeetingPointSheet day={editing === "new" ? day : editing.day} point={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** The organiser's sheet: where, when, a note and a photo for one day. */
export function MeetingPointSheet({ day, point, onClose }: { day: number; point: MeetingPoint | null; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [id] = useState(() => point?.id ?? newId());
  const [name, setName] = useState(point?.name ?? "");
  const [coords, setCoords] = useState<LatLng | null>(point?.coords ?? null);
  const [leavesAt, setLeavesAt] = useState(point?.leavesAt ?? "");
  const [note, setNote] = useState(point?.note ?? "");
  const [photo, setPhoto] = useState<DocFile | null>(point?.photo ?? null);
  const [fresh, setFresh] = useState<{ blob: Blob; url: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const manages = canManage(trip, user.id);
  const [tell, setTell] = useState(manages && !point);
  const savedUrl = useBlobUrl(photo?.blobKey);
  const shown = fresh?.url ?? savedUrl;
  const stops = useMemo(() => sortStops(trip.days[day - 1]?.stops ?? []).filter((s) => s.coords), [trip.days, day]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      const { blob } = await compressReceipt(file);
      if (fresh) URL.revokeObjectURL(fresh.url);
      setFresh({ blob, url: URL.createObjectURL(blob) });
    } catch {
      toastError("That photo can't be opened. Try another one.");
    } finally {
      setReading(false);
    }
  }

  async function save() {
    const draft = { name, coords: coords as LatLng, leavesAt: leavesAt || null };
    const wrong = meetingPointProblem(draft);
    setProblem(wrong);
    if (wrong) return;
    setBusy(true);
    try {
      const file = fresh ? await putMeetingPhoto(trip.id, id, fresh.blob) : photo;
      await saveMeetingPoint(trip.id, { id, day, name: name.trim(), coords: draft.coords, leavesAt: draft.leavesAt, note: note.trim(), photo: file, by: user.id, at: Date.now() }, tell ? { by: user.id } : null);
      if (fresh) URL.revokeObjectURL(fresh.url);
      onClose();
      toast(tell ? "Meeting point saved and sent to the group" : "Meeting point saved");
    } catch (err) {
      toastError(`Couldn't save the meeting point: ${(err as Error).message}`);
      setBusy(false);
    }
  }

  async function remove() {
    if (!point) return;
    onClose();
    try {
      const undo = await removeMeetingPoint(trip.id, point);
      toast(`Removed ${point.name}`, { label: "Undo", run: () => void undo() });
    } catch {
      toastError("Couldn't remove the meeting point. Try again.");
    }
  }

  return (
    <>
      {dropping && (
        <PinDrop
          title={name.trim() || "Meeting point"}
          start={coords}
          near={nearestKnownCoords(trip.days, day - 1)}
          others={stops.map((s) => ({ name: shortPlace(stopPlace(s, en)), coords: s.coords! }))}
          tripId={trip.id}
          what="the group meets"
          otherWay={stops.length ? "You can still pick one of the day's stops." : "Try again when you have signal."}
          onPick={(c) => {
            setCoords(c);
            setDropping(false);
            setProblem(null);
          }}
          onClose={() => setDropping(false)}
        />
      )}
      <Sheet
        open
        guard
        onClose={onClose}
        title={
          <span>
            <span className="block">{point ? "Edit the meeting point" : "Set a meeting point"}</span>
            <span className="block t-label font-semibold text-muted mt-0.5">
              Day {day} · {fmtWeekdayMonthDay(dayDate(trip, day))}
            </span>
          </span>
        }
        footer={
          <div className="flex gap-2.5">
            <Button variant="secondary" size="lg" className="flex-1" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" size="lg" className="flex-[1.4]" onClick={() => void save()} loading={busy} disabled={reading}>
              Save
            </Button>
          </div>
        }
      >
        <TextField label="Where the group meets" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Gate 2 parking" className="min-h-12" />
        <div className="space-y-2">
          <p className="t-label font-semibold text-muted">On the map</p>
          <Button variant="secondary" size="md" full icon={coords ? "check" : "pin"} className="min-h-12" onClick={() => setDropping(true)}>
            {coords ? "Move the pin" : "Place the pin on the map"}
          </Button>
          {stops.length > 0 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-5 px-5" role="group" aria-label="Or use one of the day's stops">
              {stops.map((s) => {
                const on = !!coords && coords.lat === s.coords!.lat && coords.lng === s.coords!.lng;
                const label = shortPlace(stopPlace(s, en));
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setCoords(s.coords!);
                      if (!name.trim()) setName(label.slice(0, 60));
                      setProblem(null);
                    }}
                    className={cn("shrink-0 min-h-12 px-4 rounded-full border t-label font-semibold whitespace-nowrap", on ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-ink border-line")}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <TextField label="The group leaves at (optional)" type="time" value={leavesAt} onChange={(e) => setLeavesAt(e.target.value)} className="min-h-12" helper={leavesAt ? `Everyone sees a countdown to ${fmtTime(leavesAt)}.` : undefined} />
        <TextField label="Note (optional)" value={note} maxLength={160} onChange={(e) => setNote(e.target.value)} placeholder="Look for the navy bus with the gold stripe" className="min-h-12" />
        <div className="space-y-2">
          <p className="t-label font-semibold text-muted">Photo of the spot (optional)</p>
          {shown && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt="The meeting point" className="w-full h-40 object-cover rounded-2xl bg-well" />
          )}
          <div className="flex gap-2">
            <label className={buttonCls({ variant: "secondary", size: "md", className: "flex-1 min-h-12 gap-1.5 cursor-pointer focus-within:ring-2 focus-within:ring-gold-400" })}>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  void pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Icon name="camera" className="w-4 h-4" strokeWidth={2} />
              {reading ? "Opening…" : shown ? "Change the photo" : "Add a photo"}
            </label>
            {shown && (
              <Button
                variant="ghost"
                size="md"
                className="min-h-12"
                onClick={() => {
                  setPhoto(null);
                  if (fresh) URL.revokeObjectURL(fresh.url);
                  setFresh(null);
                }}
              >
                Remove
              </Button>
            )}
          </div>
        </div>
        {manages && <SwitchRow id="meet-tell" title="Tell the group now" description="Posts it as an update at the top of everyone's plan." checked={tell} onChange={setTell} />}
        {problem && (
          <p role="alert" className="t-label font-semibold text-danger">
            {problem}
          </p>
        )}
        {point && (
          <Button variant="dangerSoft" size="md" full className="min-h-12" onClick={() => void remove()}>
            Remove this meeting point
          </Button>
        )}
      </Sheet>
    </>
  );
}
