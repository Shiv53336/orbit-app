"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { canManage, withUpdate } from "@/lib/agency";
import { shareOrCopy } from "@/lib/clipboard";
import { dayDate, fmtMonthDay } from "@/lib/dates";
import { mapsPlaceUrl } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import {
  cachedNearby,
  countByKind,
  fetchNearby,
  hoursLine,
  isStale,
  nearbyMessage,
  ofKind,
  saveNearby,
  walkText,
  withOwnPlace,
  withoutOwnPlace,
  KINDS,
  NEARBY_KINDS,
  NearbyError,
  OWN_PER_STOP_MAX,
  OWN_TEXT_MAX,
  KEEP_PER_KIND,
  type NearbyKind,
  type NearbyResult,
  type NearPlace,
  type OwnPlace,
} from "@/lib/nearby";
import type { Day } from "@/lib/types";
import { currentTrip } from "@/lib/ops";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import { shareLabel } from "@/lib/share";
import { restorePackPlaces } from "@/lib/tripPack/usePack";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Button, IconButton } from "../ui/Button";
import { TextField } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";
import { shortPlace } from "./placeName";
import { useTripData } from "./TripContext";

/**
 * Near this stop: toilets, drinking water, cash, medicine, vegetarian food, places to pray and
 * fuel around a stop, from OpenStreetMap, with the leader's own places on top.
 *
 *   <NearbySheet open={open} stopId={stop.id} onClose={close} />
 *
 * It looks the stop up once (one Overpass query), keeps the answer on the phone, and shows the
 * kept answer from then on, offline too. `kind` opens it on one kind. `onPlaces` is told which map
 * places are listed (numbered 1, 2, 3 in that order), so a map can pin them; `picked` is the one tapped there, which the
 * list shows. "Send these to the
 * group" posts a trip update when the person runs the trip (lib/agency.ts withUpdate), and opens
 * the phone's share sheet otherwise; `onSend` replaces both.
 */
export function NearbySheet({ open, onClose, stopId, kind: startKind, onPlaces, picked, onSend }: { open: boolean; onClose: () => void; stopId: string | null; kind?: NearbyKind; onPlaces?: (places: NearPlace[]) => void; picked?: string | null; onSend?: (text: string) => void | Promise<void> }) {
  const { trip, user, canEdit } = useTripData();
  const online = useOnline();
  const [en] = usePlanEnglish(trip);
  const unit = useDistanceUnit();
  const [kind, setKind] = useState<NearbyKind | null>(startKind ?? null);
  const [result, setResult] = useState<NearbyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const asked = useRef<string | null>(null);

  const found = useMemo(() => {
    for (let d = 0; d < trip.days.length; d++) {
      const stop = trip.days[d].stops.find((s) => s.id === stopId);
      if (stop) return { stop, day: d + 1 };
    }
    return null;
  }, [trip.days, stopId]);
  const stop = found?.stop ?? null;
  const at = stop?.coords ?? null;
  const lat = at?.lat;
  const lng = at?.lng;

  const look = useCallback(
    async (where: { lat: number; lng: number }, id: string) => {
      setBusy(true);
      setError(null);
      try {
        const fresh = await fetchNearby(where);
        saveNearby(trip.id, id, fresh);
        setResult(fresh);
      } catch (e) {
        setError(e instanceof NearbyError ? e.message : "The open map couldn't answer that. Try again later.");
      } finally {
        setBusy(false);
      }
    },
    [trip.id],
  );

  // On opening: what is kept for this stop shows at once; the server is asked only when nothing is kept
  useEffect(() => {
    if (!open || !stopId) return;
    const where = lat !== undefined && lng !== undefined ? { lat, lng } : null;
    const kept = where ? cachedNearby(trip.id, stopId, where) : null;
    setResult(kept);
    setError(null);
    if (kept || !where) return;
    // Not on hand: the trip pack may hold it, and only then is the server asked
    let gone = false;
    const key = `${stopId}|${lat}|${lng}`;
    void restorePackPlaces(trip.id).then(() => {
      if (gone) return;
      const packed = cachedNearby(trip.id, stopId, where);
      if (packed) return setResult(packed);
      if (online && asked.current !== key) {
        asked.current = key;
        void look(where, stopId);
      }
    });
    return () => {
      gone = true;
    };
  }, [open, stopId, lat, lng, trip.id, online, look]);

  const places = result?.places ?? [];
  const counts = useMemo(() => countByKind(places), [places]);
  const own = stop?.near ?? [];
  const total = (k: NearbyKind) => counts[k] + own.filter((o) => o.kind === k).length;
  // Opens on the first kind that has anything, toilets when nothing has
  const shown: NearbyKind = kind ?? NEARBY_KINDS.find((k) => total(k) > 0) ?? "toilets";
  const listed = useMemo(() => ofKind(places, shown), [places, shown]);
  const mine = own.filter((o) => o.kind === shown);
  const info = KINDS[shown];
  // In the language the plan is read in
  const full = stop ? stopPlace(stop, en) : "";
  const name = shortPlace(full) || full;
  const weekday = found ? (dayDate(trip, found.day).getDay() + 6) % 7 : undefined;

  useEffect(() => {
    if (open) onPlaces?.(listed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, listed]);

  // The chosen kind stands in sight in its row, and the place tapped on the map in the list
  const kinds = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = kinds.current;
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && on) row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: reducedMotion() ? "auto" : "smooth" });
  }, [open, shown]);
  useEffect(() => {
    if (picked) list.current?.querySelector(`[data-place="${CSS.escape(picked)}"]`)?.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [picked]);

  async function add() {
    if (!stop || !text.trim()) return;
    setSaving(true);
    try {
      const fresh = await currentTrip(trip.id);
      if (!fresh) return;
      await repo().updateTrip(trip.id, { days: withOwnPlace(fresh.days, stop.id, shown, text, user.id, Date.now()) }, fresh);
      setText("");
      toast("Added for everyone on the trip");
    } catch {
      toastError("Couldn't add that. Try again.");
    } finally {
      setSaving(false);
    }
  }

  /** It goes for the whole group, so there is a way back */
  async function removeOwn(gone: OwnPlace) {
    if (!stop) return;
    const at = stop.id;
    const save = async (change: (days: Day[]) => Day[]) => {
      const fresh = await currentTrip(trip.id);
      if (fresh) await repo().updateTrip(trip.id, { days: change(fresh.days) }, fresh);
    };
    try {
      await save((days) => withoutOwnPlace(days, at, gone.id));
      toast("Removed for everyone on the trip", {
        label: "Undo",
        run: () => void save((days) => withOwnPlace(days, at, gone.kind, gone.text, gone.by, gone.at, gone.id)).catch(() => toastError("Couldn't put it back. Try again.")),
      });
    } catch {
      toastError("Couldn't remove that. Try again.");
    }
  }

  const manages = canManage(trip, user.id);
  async function send() {
    if (!stop) return;
    const message = nearbyMessage(name, shown, own, places, { weekday, unit, ...(trip.agency ? {} : { from: "our own tip" }) });
    try {
      if (onSend) return void (await onSend(message));
      if (manages) {
        const fresh = (await currentTrip(trip.id)) ?? trip;
        await repo().updateTrip(trip.id, { updates: withUpdate(fresh.updates, "note", message, user.id, Date.now()) }, fresh);
        notifyTrip(trip.id, "update");
        toast("Sent to the group as an update");
      } else {
        const r = await shareOrCopy({ title: `${info.label} near ${name}`, text: message });
        if (r === "copied") toast("List copied: paste it in your group");
        else if (r === "failed") toastError("Couldn't share the list.");
      }
    } catch {
      toastError("Couldn't send that. Try again.");
    }
  }

  const rows = mine.length + listed.length;
  // Only the nearest ones are kept, so a full list says that it is not all there is
  const cut = listed.length >= KEEP_PER_KIND;
  const heading = !rows ? null : cut ? `The ${KEEP_PER_KIND} nearest ${info.many}${mine.length ? `, and ${mine.length} of your own` : ""}` : `${rows} ${rows === 1 ? info.one : info.many} nearby`;
  const looked = result ? fmtMonthDay(new Date(result.fetchedAt)) : null;

  return (
    <Sheet
      open={open && !!stop}
      onClose={onClose}
      title={`Near ${name}`}
      snapPoints={["half", "full"]}
      // With a map behind it, half the screen is the map with the places on it
      initialSnap={onPlaces ? "half" : "full"}
      besideMap={!!onPlaces}
      headerExtra={
        <div ref={kinds} className="relative -mx-5 px-5 flex gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="What to look for">
          {NEARBY_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === shown}
              onClick={() => setKind(k)}
              className={cn("shrink-0 min-h-12 px-4 rounded-full border t-label font-semibold transition whitespace-nowrap", k === shown ? "bg-orbit-600 text-white border-orbit-600" : "bg-card text-ink border-line")}
            >
              {KINDS[k].label}
              {total(k) > 0 && <span className={cn("ml-1.5 font-medium", k === shown ? "text-white/80" : "text-muted")}>{total(k)}{counts[k] >= KEEP_PER_KIND ? "+" : ""}</span>}
            </button>
          ))}
        </div>
      }
      footer={
        rows > 0 ? (
          <Button variant="secondary" size="lg" full icon="send" onClick={() => void send()}>
            {manages || onSend ? "Send these to the group" : shareLabel("Share this list", "Copy this list")}
          </Button>
        ) : undefined
      }
    >
      {heading && (
        <div>
          <h3 className="t-title text-ink">{heading}</h3>
          {listed.length > 0 && <p className="t-label text-muted mt-0.5">From OpenStreetMap. Walking times are estimates from the straight-line distance.</p>}
        </div>
      )}

      {rows > 0 && (
        <ul ref={list} className="divide-y divide-line">
          {mine.map((o) => (
            <li key={o.id} className="flex items-center gap-3 py-2.5 min-h-14">
              <span className="w-8 h-8 shrink-0 rounded-full bg-gold-400 text-ongold flex items-center justify-center" aria-hidden>
                <Icon name="star" className="w-4 h-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block t-body font-semibold text-ink break-words">{o.text}</span>
                <span className="block t-label text-muted">{trip.agency ? "From your leader" : `Added by ${trip.members.find((m) => m.userId === o.by)?.name.split(/\s+/)[0] ?? "your group"}`}</span>
              </span>
              {canEdit && <IconButton icon="trash" label={`Remove "${o.text}"`} tone="plain" className="w-12 h-12" onClick={() => void removeOwn(o)} />}
            </li>
          ))}
          {listed.map((p, i) => (
            <li key={p.id} data-place={p.id} className={cn("-mx-2 px-2 rounded-xl transition-colors", picked === p.id && "bg-gold-50")}>
              <a href={mapsPlaceUrl({ place: p.name, coords: { lat: p.lat, lng: p.lng } })} target="_blank" rel="noopener noreferrer" aria-label={`${i + 1}. ${p.name}, ${walkText(p.metres, unit)} walk. Opens in Google Maps`} className="flex items-center gap-3 py-2.5 min-h-14 rounded-xl hover:bg-well transition">
                <span className="w-8 h-8 shrink-0 rounded-full bg-orbit-700 text-warmbg flex items-center justify-center t-label font-semibold" aria-hidden>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block t-body font-semibold text-ink break-words">{p.name}</span>
                  <span className="block t-label text-muted">{[...(p.facts ?? []), hoursLine(p.hours, weekday)].join(" · ")}</span>
                </span>
                <span className="shrink-0 t-label font-semibold text-ink text-right">{walkText(p.metres, unit)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {busy && (
        <p role="status" className="flex items-center gap-2.5 t-body text-muted">
          <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" aria-hidden />
          Looking on the open map…
        </p>
      )}

      {!busy && !rows && (
        <div className="rounded-2xl border border-line bg-card px-4 py-4">
          {!at ? (
            <p className="t-body text-ink">This stop has no map pin yet, so Orbit can&apos;t look around it.{canEdit ? " Add what you know below." : ""}</p>
          ) : error ? (
            <p className="t-body text-ink">{error}</p>
          ) : !result ? (
            <p className="t-body text-ink">{online ? "Nothing looked up yet." : "No signal. What is near this stop shows here once it has been opened with signal."}</p>
          ) : (
            <p className="t-body text-ink">Nothing found on the open map here.{canEdit ? " Add what you know." : " Your leader can add places they know."}</p>
          )}
          {result && !error && <p className="t-label text-muted mt-1">Open map data is fair in big cities and thin elsewhere. A place can be here and not on the map.</p>}
        </div>
      )}
      {!busy && rows > 0 && error && (
        <p role="alert" className="t-label font-semibold text-danger">
          {error}
        </p>
      )}

      {at && !busy && online && (error || !result || isStale(result)) && (
        <Button variant="secondary" className="min-h-12" icon="rotate" onClick={() => void look(at, stop!.id)}>
          {result ? "Check the open map again" : "Try again"}
        </Button>
      )}

      {canEdit && stop && (
        <form
          className="space-y-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <TextField
            label={`Add a place you know (${info.label.toLowerCase()})`}
            value={text}
            maxLength={OWN_TEXT_MAX}
            onChange={(e) => setText(e.target.value)}
            placeholder={shown === "toilets" ? "Clean toilets at the east gate, free" : "Where it is, and anything worth knowing"}
            helper={own.length >= OWN_PER_STOP_MAX ? `This stop already has ${OWN_PER_STOP_MAX} places. Remove one to add another.` : "Everyone on the trip sees it here, offline too."}
            className="min-h-12"
          />
          <Button type="submit" className="min-h-12" icon="plus" loading={saving} disabled={!text.trim() || own.length >= OWN_PER_STOP_MAX}>
            Add
          </Button>
        </form>
      )}

      {result && (
        <p className="t-label text-muted">
          Map places are from{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline inline-block py-3 -my-3">
            © OpenStreetMap contributors
          </a>
          , looked up on {looked}. Opening hours are what the map lists and may be out of date.
        </p>
      )}
    </Sheet>
  );
}
