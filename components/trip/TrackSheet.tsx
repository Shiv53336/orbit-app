"use client";

import { dayTitle } from "@/lib/planText";
import { useEffect, useMemo, useRef, useState } from "react";
import { AUTO_TITLE } from "@/lib/planText";
import { sortStops } from "@/lib/dates";
import { saveFile } from "@/lib/native";
import { currentTrip } from "@/lib/ops";
import { repo } from "@/lib/repo";
import {
  fmtClimbTime,
  fmtDistance,
  fmtHeight,
  gpxFileName,
  hasTracks,
  importTrackFor,
  placesAlong,
  pointsOf,
  profileOfTrack,
  readTrackFile,
  toGpx,
  tracksFit,
  withTracks,
  TrackError,
  type DayTrack,
  type TrackFile,
  type TrackImport,
  type Units,
} from "@/lib/track";
import type { Day } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Button, buttonCls } from "../ui/Button";
import { StatusChip } from "../ui/Chip";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { Stepper } from "../ui/Stepper";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { HeightGraph } from "./HeightGraph";
import { shortPlace } from "./placeName";
import { useTripData } from "./TripContext";

/**
 * The organiser's own track for the trip: add a GPX or KML file, check how it falls across the
 * days, save it on the trip, look at a day's numbers and height graph, take it back out as GPX.
 *
 *   <TrackSheet open={open} onClose={close} />
 *   <TrackSheet open file={sharedFile} onClose={close} />     a file shared into the app (lib/shareIn.ts)
 *   <TrackSheet open day={2} onClose={close} />               opens on Day 2's track; a one-day file goes on Day 2
 *
 * Everyone on the trip can look and export; only people who can edit the plan can add or remove.
 */

const ACCEPT = ".gpx,.kml,.kmz,application/gpx+xml,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/xml,text/xml";

const HOW: Record<TrackImport["how"], string> = {
  dates: "Split by the dates in the file: one day of the recording on each day of the trip.",
  parts: "The file holds several tracks: one on each day, in order.",
  stops: "Cut where the track passes each day's last pinned stop.",
  one: "The whole track is on one day.",
};

/** "11 km · 830 m up · 5 h 40 min" */
export function trackLine(t: DayTrack, unit: Units): string {
  return [fmtDistance(t.km * 1000, unit), t.up ? `${fmtHeight(t.up, unit)} up` : "", t.down ? `${fmtHeight(t.down, unit)} down` : "", t.minutes ? fmtClimbTime(t.minutes) : ""].filter(Boolean).join(" · ");
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex-auto min-w-fit text-center px-3">
      <p className="t-title text-ink whitespace-nowrap">{value}</p>
      <p className="t-label text-muted">{label}</p>
    </div>
  );
}

/** A day's numbers and its height graph */
export function TrackDayCard({ day, track, unit }: { day: Day; track: DayTrack; unit: Units }) {
  const pinned = useMemo(() => sortStops(day.stops).filter((s) => s.coords), [day.stops]);
  const profile = useMemo(() => profileOfTrack(track), [track]);
  const places = useMemo(() => placesAlong(pointsOf(track), pinned.map((s) => ({ name: shortPlace(s.place), lat: s.coords!.lat, lng: s.coords!.lng }))), [track, pinned]);
  const total = track.km * 1000;
  // The graph's ends are named only when a pinned stop really sits at that end of the track
  const startName = places.find((p) => p.d <= Math.max(300, total * 0.05))?.name;
  const endName = [...places].reverse().find((p) => p.d >= total - Math.max(300, total * 0.05))?.name;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-stretch gap-y-3 rounded-2xl bg-well border border-line py-3">
        <Tile value={fmtDistance(total, unit)} label="distance" />
        {track.minutes ? <Tile value={fmtClimbTime(track.minutes)} label="on the move" /> : null}
        {track.up !== undefined && (track.up > 0 || !track.down) ? <Tile value={fmtHeight(track.up, unit)} label="climb" /> : null}
        {track.down ? <Tile value={fmtHeight(track.down, unit)} label="descent" /> : null}
      </div>
      {profile ? <HeightGraph profile={profile} startName={startName} endName={endName} places={places} unit={unit} /> : <p className="t-label text-muted">This file has no heights, so there is no height graph.</p>}
    </div>
  );
}

export function TrackSheet({ open, onClose, file = null, day = null }: { open: boolean; onClose: () => void; file?: File | null; day?: number | null }) {
  const { trip, canEdit } = useTripData();
  const unit = useDistanceUnit();
  const [read, setRead] = useState<TrackFile | null>(null);
  const [startDay, setStartDay] = useState<number | null>(null);
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(day);
  const taken = useRef<File | null>(null);

  const plan = useMemo(() => (read ? importTrackFor(read, trip, day, startDay) : null), [read, trip, day, startDay]);
  const saved = trip.days.map((d, i) => ({ d, n: i + 1 })).filter(({ d }) => d.track);
  const shown = saved.find((s) => s.n === picked) ?? saved[0] ?? null;
  /** A title somebody gave the day, not the automatic one */
  const named = !!shown?.d.title && !AUTO_TITLE.test(shown.d.title);

  async function take(f: File | Blob | null | undefined) {
    if (!f) return;
    setError(null);
    setBusy("read");
    try {
      const parsed = await readTrackFile(f);
      setStartDay(null);
      setRead(parsed);
    } catch (e) {
      setRead(null);
      setError(e instanceof TrackError ? e.message : "Orbit couldn't read that file.");
    } finally {
      setBusy(null);
    }
  }

  // A file shared into the app is read as soon as the sheet opens, once
  useEffect(() => {
    if (!open || !file || taken.current === file) return;
    taken.current = file;
    void take(file);
  }, [open, file]);

  function close() {
    setRead(null);
    setError(null);
    onClose();
  }

  async function save() {
    if (!plan) return;
    setBusy("save");
    try {
      const fresh = await currentTrip(trip.id);
      if (!fresh) return;
      if (!tracksFit(fresh, plan.tracks)) {
        setError("This trip's plan is already too large to hold the track as well.");
        return;
      }
      await repo().updateTrip(trip.id, { days: withTracks(fresh.days, plan.tracks) }, fresh);
      const n = Object.keys(plan.tracks).length;
      setPicked(Number(Object.keys(plan.tracks)[0]) + 1);
      setRead(null);
      toast(n === 1 ? "Track saved on the trip" : `Track saved on ${n} days`);
    } catch {
      toastError("Couldn't save the track. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function remove(n: number) {
    if (!(await confirmAction({ title: `Remove Day ${n}'s track?`, message: "The line and the height graph for this day go for everyone on the trip. Your file is not touched.", confirmLabel: "Remove", danger: true }))) return;
    const before = trip.days[n - 1]?.track;
    try {
      const fresh = await currentTrip(trip.id);
      if (!fresh) return;
      await repo().updateTrip(trip.id, { days: withTracks(fresh.days, { [n - 1]: null }) }, fresh);
      toast(`Day ${n}'s track removed`, {
        label: "Undo",
        run: () =>
          void (async () => {
            const now = await currentTrip(trip.id);
            if (now && before) await repo().updateTrip(trip.id, { days: withTracks(now.days, { [n - 1]: before }) }, now);
          })(),
      });
    } catch {
      toastError("Couldn't remove the track. Try again.");
    }
  }

  async function exportGpx(n?: number) {
    const r = await saveFile(new Blob([toGpx(trip, n)], { type: "application/gpx+xml" }), gpxFileName(trip.name, n), n ? `Day ${n} track` : `${trip.name} track`);
    if (r === "failed") toastError("Couldn't save the GPX file.");
    else if (r === "downloaded") toast("GPX file saved");
  }

  const pick = (
    <label className={cn(buttonCls({ variant: saved.length || plan ? "secondary" : "primary", size: "lg", full: true }), busy === "read" && "opacity-45 pointer-events-none")}>
      <Icon name="upload" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.4} />
      {busy === "read" ? "Reading the file…" : plan ? "Choose another file" : saved.length ? "Add another file" : "Choose a GPX or KML file"}
      <input
        type="file"
        accept={ACCEPT}
        className="sr-only"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );

  const covered = plan ? plan.days.map((t, i) => ({ t, n: i + 1 })).filter((x): x is { t: DayTrack; n: number } => !!x.t) : [];
  const span = covered.length ? covered[covered.length - 1].n - (plan?.startDay ?? 1) + 1 : 1;

  return (
    <Sheet
      open={open}
      onClose={close}
      title={plan ? "Check the track" : "Trek track"}
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        plan ? (
          <div className="flex gap-2.5">
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setRead(null)}>
              Cancel
            </Button>
            <Button size="lg" className="flex-1" icon="check" loading={busy === "save"} disabled={!covered.length} onClick={() => void save()}>
              Save track
            </Button>
          </div>
        ) : undefined
      }
    >
      {error && (
        <p role="alert" className="rounded-xl border border-danger-line bg-danger-tint px-3.5 py-2.5 t-label font-semibold text-danger">
          {error}
        </p>
      )}

      {plan ? (
        <>
          <div>
            <p className="t-body font-semibold text-ink break-words">{read?.fileName || read?.name || "Your file"}</p>
            <p className="t-label text-muted mt-0.5">{HOW[plan.how]}</p>
          </div>
          {plan.canShift && trip.days.length > 1 && covered.length > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card px-3.5 py-2">
              <p className="t-label text-ink">The recording starts on</p>
              <Stepper value={plan.startDay} min={1} max={Math.max(1, trip.days.length - span + 1)} onChange={setStartDay} decLabel="Start one day earlier" incLabel="Start one day later">
                Day {plan.startDay}
              </Stepper>
            </div>
          )}
          {covered.length ? (
            <ul className="rounded-2xl border border-line bg-card divide-y divide-line">
              {covered.map(({ t, n }) => (
                <li key={n} className="px-3.5 py-2.5">
                  <p className="t-body font-semibold text-ink">
                    Day {n}
                    {dayTitle(trip.days[n - 1] ?? { title: "" }, false) && <span className="font-medium text-muted"> · {dayTitle(trip.days[n - 1], false)}</span>}
                  </p>
                  <p className="t-label text-muted">{trackLine(t, unit)}</p>
                  {trip.days[n - 1]?.track && <p className="t-label font-semibold text-gold-800 mt-0.5">Replaces the track this day has now</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="t-body text-muted">Nothing in this file could be put on a day.</p>
          )}
          {plan.notes.map((note) => (
            <p key={note} className="flex gap-2 t-label text-muted">
              <Icon name="info" className="w-4 h-4 shrink-0 mt-px" />
              <span>{note}</span>
            </p>
          ))}
          {covered.length > 0 && (
            <p className="t-label text-muted">
              Orbit keeps a light copy: {plan.to.toLocaleString("en-US")} of {plan.from.toLocaleString("en-US")} points, within {plan.toleranceM} m of your recording.
              {plan.dropped ? ` ${plan.dropped.toLocaleString("en-US")} wild ${plan.dropped === 1 ? "point was" : "points were"} left out.` : ""} Distance and climb are measured on the full recording.
            </p>
          )}
          {canEdit && pick}
        </>
      ) : saved.length ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="t-label text-muted min-w-0">The organiser&apos;s own recorded track, saved with the trip.</p>
            <StatusChip tone="success" icon="cloudCheck">
              Works offline
            </StatusChip>
          </div>
          {saved.length > 1 && (
            <div className="-mx-5 px-5 flex gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="Day">
              {saved.map(({ n }) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={shown?.n === n}
                  onClick={() => setPicked(n)}
                  className={cn("shrink-0 min-h-12 px-4 rounded-full border t-label font-semibold transition", shown?.n === n ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-ink border-line")}
                >
                  Day {n}
                </button>
              ))}
            </div>
          )}
          {shown && (
            <section aria-label={`Day ${shown.n}`} className="space-y-3">
              <div>
                <h3 className="t-title text-ink">{named ? shown.d.title : `Day ${shown.n}`}</h3>
                <p className="t-label text-muted">
                  {[named ? `Day ${shown.n}` : "", shown.d.track!.src ? `${named ? "from" : "From"} ${shown.d.track!.src}` : ""].filter(Boolean).join(", ")}
                </p>
              </div>
              <TrackDayCard day={shown.d} track={shown.d.track!} unit={unit} />
              <div className="flex gap-2.5">
                <Button variant="secondary" className="flex-1 min-h-12" icon="download" onClick={() => void exportGpx(shown.n)}>
                  Day {shown.n} as GPX
                </Button>
                {canEdit && (
                  <Button variant="dangerSoft" className="min-h-12" icon="trash" onClick={() => void remove(shown.n)}>
                    Remove
                  </Button>
                )}
              </div>
            </section>
          )}
          {saved.length > 1 && (
            <Button variant="secondary" size="lg" full icon="download" onClick={() => void exportGpx()}>
              Whole trek as GPX
            </Button>
          )}
          {canEdit && pick}
          <p className="t-label text-muted">Climb and times come from the recording and are estimates. An exported GPX is this light copy, not the original file.</p>
        </>
      ) : (
        <>
          <p className="t-body text-ink">Trail maps are thin in the mountains. The track you recorded yourself is the line your group can trust.</p>
          <p className="t-label text-muted">
            {canEdit
              ? "Add the GPX or KML file from your watch or your tracking app. Orbit splits it across the days and keeps a light copy with the trip, so the line and the height graph work with no signal."
              : "Nobody has added a track to this trip yet."}
          </p>
          {canEdit && pick}
        </>
      )}
    </Sheet>
  );
}

export { hasTracks };
