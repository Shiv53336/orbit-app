"use client";

import { useEffect, useState } from "react";
import { amountMarks } from "@/lib/amountInput";
import { fmtTime, sortStops } from "@/lib/dates";
import { digitsOnly } from "@/lib/digits";
import { mapsPlaceUrl, searchPlaces, type PlaceHit } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { cachedPinName, findPinName, nearKnown, pinNumbers } from "@/lib/pinName";
import { dayInput } from "@/lib/routing";
import { distanceChars, distanceText, hoursAndMinutes, legFromForm, minutesFrom, readDistance } from "@/lib/stopTiming";
import { chipsToText, tagsProblem, textToChips, type StopForm } from "@/lib/stopEdit";
import { anchorOf } from "@/lib/tripClock";
import type { LatLng, Stop, Trip } from "@/lib/types";
import { KM_PER_MILE, toKm, unitWord } from "@/lib/units";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Icon } from "../../ui/Icon";
import { SwitchRow } from "../../ui/Toggle";
import { cn } from "../../ui/cn";
import { PinDrop } from "../PinDrop";
import { shortPlace } from "../placeName";
import { useTripData } from "../TripContext";
import { NAME_MAX, type FoundPlace } from "./FindPlace";

/** The fields under "More", kept here so closing More loses nothing */
export function useMoreFields(trip: Trip, stop: Stop | null, day: number, toDay: number, found: FoundPlace | null) {
  const { docs } = useTripData();
  const unit = useDistanceUnit();
  const [name, setName] = useState(stop?.place ?? found?.name ?? "");
  const [coords, setCoords] = useState<LatLng | null>(stop ? (stop.coords ?? null) : (found?.coords ?? null));
  const [tags, setTags] = useState(chipsToText(stop?.chips));
  const [closesAt, setClosesAt] = useState(stop?.closesAt ?? "");
  const sortedDay = sortStops(trip.days[day - 1]?.stops ?? []);
  const nextStop = stop ? sortedDay[sortedDay.findIndex((s) => s.id === stop.id) + 1] : undefined;
  const isLast = !stop || !nextStop;
  const typedLeg = stop?.legOverride && nextStop && (!stop.legOverride.toStopId || stop.legOverride.toStopId === nextStop.id) ? stop.legOverride : null;
  // The distance is typed in this device's unit (km or miles) and saved in km
  const [mark] = useState(() => amountMarks().decimal);
  const kmStart = typedLeg ? distanceText(unit === "mi" ? typedLeg.km / KM_PER_MILE : typedLeg.km, mark) : "";
  const [legKm, setLegKm] = useState(kmStart);
  // The organiser's own time for the way there wins over the time typed with the km (lib/geo.ts legBetween)
  const ownLeg = stop?.legTime && nextStop && (!stop.legTime.toStopId || stop.legTime.toStopId === nextStop.id) ? stop.legTime : null;
  const legStart = hoursAndMinutes(ownLeg?.minutes ?? typedLeg?.minutes);
  const [legH, setLegH] = useState(legStart.h);
  const [legM, setLegM] = useState(legStart.m);
  const stayStart = hoursAndMinutes(stop?.stayMin);
  const [stayH, setStayH] = useState(stayStart.h);
  const [stayM, setStayM] = useState(stayStart.m);
  // A flight, train or boat keeps its time unless the organiser says otherwise (lib/routing/timing.ts dayInput)
  const fixedAlready = stop ? !!dayInput(sortedDay).stops.find((s) => s.id === stop.id)?.fixed : false;
  const [fixed, setFixed] = useState(fixedAlready);
  const [attach, setAttach] = useState("");
  const linked = stop ? docs.filter((d) => d.stopId === stop.id) : [];
  /** Tickets to take off this stop. Like every field here, it happens on Save, and "Discard" leaves them on. */
  const [unlink, setUnlink] = useState<string[]>([]);
  const stayMin = minutesFrom(stayH, stayM);
  /** The way on, when one of its boxes was changed. It is to the stop named over them, which may be another day's by now. */
  function leg(): StopForm["leg"] {
    if (legKm === kmStart && legH === legStart.h && legM === legStart.m) return null;
    // Left as it was: keep the saved km exactly (miles and back again would drift)
    const typed = readDistance(legKm, mark);
    const km = typedLeg && legKm === kmStart ? typedLeg.km : typed === null ? null : toKm(typed, unit);
    return legFromForm(km, minutesFrom(legH, legM), toDay === day ? nextStop?.id : null);
  }
  return {
    ...{ name, setName, coords, setCoords, tags, setTags, closesAt, setClosesAt, legKm, setLegKm, legH, setLegH, legM, setLegM, stayH, setStayH, stayM, setStayM, fixed, setFixed, attach, setAttach, nextStop, isLast, linked, unlink, setUnlink, unit },
    stayMin,
    /** Why the things to know can't be saved as they are */
    tagsProblem: tags.trim() === chipsToText(stop?.chips) ? null : tagsProblem(tags),
    /** Something under More is already filled in for this stop */
    used: !!stop && !!(stop.chips?.length || stop.closesAt || typedLeg || ownLeg || stop.stayMin || stop.fixedTime || linked.length),
    /** Something here was changed, by typing or by a tap */
    changed: !!attach || unlink.length > 0 || (!stop && (name !== (found?.name ?? "") || coords !== (found?.coords ?? null) || fixed || !!tags || !!closesAt || stayMin !== null)),
    /** These fields for lib/stopEdit.ts, which saves only what was changed */
    toForm: (): Pick<StopForm, "name" | "coords" | "tags" | "closesAt" | "stayMin" | "fixed" | "fixedAlready" | "leg"> => ({ name, coords, tags, closesAt, stayMin, fixed, fixedAlready, leg: stop ? leg() : null }),
    /** The same for a stop that is new */
    toNew: (): Partial<Stop> => ({ chips: textToChips(tags), closesAt: closesAt || null, stayMin, ...(fixed ? { fixedTime: true } : {}) }),
  };
}

/** What most stops do without: another name, its pin by hand, how long, the way on, a closing time, tags and tickets. */
export function MoreFields({ f, stop, toDay, checkPin, near }: { f: ReturnType<typeof useMoreFields>; stop: Stop | null; day: number; toDay: number; checkPin: boolean; near: LatLng | null }) {
  const { trip, docs } = useTripData();
  const online = useOnline();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Placing or moving the pin by hand on a map (PinDrop), for a place the search can't find */
  const [dropping, setDropping] = useState(false);
  const attachable = docs.filter((d) => d.stopId !== stop?.id);

  async function find() {
    const q = (query || f.name).trim();
    if (!q) return;
    setSearching(true);
    setProblem(null);
    try {
      const res = await searchPlaces(q, anchorOf(trip.days, toDay - 1));
      setHits(res);
      if (!res.length) setProblem("Nothing found. Try a town close by, or paste its coordinates, like 16.07, 78.86.");
    } catch {
      setHits(null);
      setProblem(online ? "The place search can't be reached right now. Paste its coordinates (lat, lng) instead." : "You're offline. Paste its coordinates (lat, lng) from your maps app instead.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="pl-fields">
      {dropping && (
        <PinDrop
          title={f.name.trim() || "This stop"}
          tripId={trip.id}
          start={f.coords}
          near={near}
          others={sortStops(trip.days[toDay - 1]?.stops ?? [])
            .filter((s) => s.coords && s.id !== stop?.id)
            .map((s) => ({ name: shortPlace(s.place), coords: s.coords! }))}
          onPick={(c) => {
            f.setCoords(c);
            setHits(null);
            setProblem(null);
            setDropping(false);
          }}
          onClose={() => setDropping(false)}
        />
      )}
      <div>
        <label className="pl-lab" htmlFor="stop-place">
          Stop name
        </label>
        <input id="stop-place" required maxLength={NAME_MAX} value={f.name} onChange={(e) => f.setName(e.target.value)} autoComplete="off" className="pl-wf" />
        {f.name.length >= NAME_MAX && <p className="pl-p mx-1 mt-1.5">A name stops at {NAME_MAX} letters. Put the rest in the note.</p>}
      </div>

      <div data-pin className="scroll-mt-4">
        <span className="pl-lab">On the map</span>
        {checkPin && <p className="pl-p !text-gold-800 mx-1 mb-2">The distance to this stop doesn&apos;t fit the times in the plan, so its pin is probably in the wrong place. Find it again, or paste its coordinates.</p>}
        <div className="flex flex-wrap items-center justify-between gap-x-2 mx-1 min-h-11">
          {f.coords ? (
            <>
              <PinWords at={f.coords} place={f.name} online={online} />
              <button type="button" onClick={() => f.setCoords(null)} className="pl-link !text-danger shrink-0">
                Clear the pin
              </button>
            </>
          ) : (
            <span className="pl-p">Not on the map yet</span>
          )}
        </div>
        <div className="flex items-stretch gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void find();
            }}
            placeholder={f.name.trim() ? `Find “${shortPlace(f.name)}”` : "Find a place"}
            aria-label="Find on the map"
            className="pl-wf flex-1 min-w-0 text-ellipsis"
          />
          <button type="button" onClick={() => void find()} disabled={searching || !(query || f.name).trim()} className="pl-soft !min-h-[54px] !px-5 disabled:opacity-45">
            {searching ? "…" : "Find"}
          </button>
        </div>
        {problem && (
          <p role="alert" className="pl-p !text-gold-800 mx-1 mt-2">
            {problem}
          </p>
        )}
        {hits?.map((h, i) => (
          <button
            key={i}
            type="button"
            className="pl-own"
            onClick={() => {
              f.setCoords(h.coords);
              setHits(null);
              setQuery("");
              if (!f.name.trim()) f.setName(h.label);
            }}
          >
            <span className="pl-pic pl-pic-tile" aria-hidden>
              <Icon name="pin" strokeWidth={1.8} />
            </span>
            <span>
              <b>{h.label}</b>
              <small>{h.detail}</small>
            </span>
          </button>
        ))}
        {/* For a lodge, a trailhead or a camp the search doesn't know: put the pin there by hand */}
        <button type="button" onClick={() => setDropping(true)} className="pp-btn pp-btn-line w-full mt-2">
          <Icon name="map" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          {f.coords ? "Move the pin on the map" : "Place the pin on the map"}
        </button>
      </div>

      <div data-timing className="scroll-mt-4 flex flex-col gap-4">
        <div>
          <span className="pl-lab">How long you stay</span>
          <div className="pl-nums">
            <Num label="Stay, hours" word="hours" unit="h" value={f.stayH} onChange={(v) => f.setStayH(digitsOnly(v, 2))} />
            <Num label="Stay, minutes" word="min" unit="min" value={f.stayM} onChange={(v) => f.setStayM(digitsOnly(v, 3))} />
          </div>
        </div>
        {!f.isLast && (
          <div>
            <span className="pl-lab">Travel to {f.nextStop ? shortPlace(f.nextStop.place) : "the next stop"}</span>
            <div className="pl-nums">
              <Num label="Travel, hours" word="hours" unit="h" value={f.legH} onChange={(v) => f.setLegH(digitsOnly(v, 2))} />
              <Num label="Travel, minutes" word="min" unit="min" value={f.legM} onChange={(v) => f.setLegM(digitsOnly(v, 3))} />
              <Num label={f.unit === "mi" ? "Miles" : "Kilometres"} word={unitWord(f.unit)} unit={unitWord(f.unit)} decimal value={f.legKm} onChange={(v) => f.setLegKm(distanceChars(v))} />
            </div>
            <p className="pl-p mx-1 mt-1.5">Yours replace Orbit&apos;s. What you leave empty, Orbit works out.</p>
          </div>
        )}
        <SwitchRow id="stop-fixed" title="Fixed time" description="A booking, a train or a flight. A new order keeps this stop at its time." checked={f.fixed} onChange={f.setFixed} />
      </div>

      <div>
        <label className="pl-lab" htmlFor="stop-closes">
          Closes at
        </label>
        <div className="flex items-stretch gap-2">
          <input id="stop-closes" type="time" value={f.closesAt} onChange={(e) => f.setClosesAt(e.target.value)} className="pl-wf flex-1" aria-describedby="stop-closes-say" />
          {f.closesAt && (
            <button type="button" className="pl-soft !min-h-[54px]" onClick={() => f.setClosesAt("")}>
              Clear
            </button>
          )}
        </div>
        <p id="stop-closes-say" className="pl-p mx-1 mt-1.5">
          {f.closesAt ? `Orbit warns the group before ${fmtTime(f.closesAt)}.` : "The last entry, or the last boat. Orbit warns you before you miss it."}
        </p>
      </div>

      <div>
        <label className="pl-lab" htmlFor="stop-tags">
          Things to know, with a comma between
        </label>
        <input id="stop-tags" value={f.tags} onChange={(e) => f.setTags(e.target.value)} placeholder="Entry ticket, Dress code" className="pl-wf" aria-invalid={!!f.tagsProblem} aria-describedby="stop-tags-say" />
        <p id="stop-tags-say" role="status" className={cn("pl-p mx-1", f.tagsProblem && "!text-gold-800 mt-1.5")}>
          {f.tagsProblem}
        </p>
      </div>

      <div>
        <span className="pl-lab">Tickets for this stop</span>
        {f.linked.map((d) => {
          const off = f.unlink.includes(d.id);
          return (
            <div key={d.id} className="pl-o">
              <Icon name="ticket" strokeWidth={1.9} />
              <span className={cn(off && "text-muted")}>
                <span className={cn(off && "line-through")}>{d.title}</span>
                {off && <small>Comes off this stop when you save. It stays in the Vault.</small>}
              </span>
              <button type="button" onClick={() => f.setUnlink((l) => (off ? l.filter((id) => id !== d.id) : [...l, d.id]))} aria-label={`${off ? "Keep" : "Unlink"} ${d.title}`} className="pl-link">
                {off ? "Keep" : "Unlink"}
              </button>
            </div>
          );
        })}
        {attachable.length > 0 ? (
          <span className="relative block">
            <select value={f.attach} onChange={(e) => f.setAttach(e.target.value)} aria-label="Attach a ticket from the Vault" className={cn("pl-wf", !f.attach && "!text-muted")}>
              <option value="">{f.linked.length ? "Add another from the Vault" : "Add one from the Vault"}</option>
              {attachable.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
            <Icon name="chevronDown" className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted pointer-events-none" strokeWidth={1.9} />
          </span>
        ) : (
          !f.linked.length && <p className="pl-p mx-1">Add tickets in the Vault, then link them here.</p>
        )}
      </div>
    </div>
  );
}

/** A figure with its unit beside it, so "4" and "50" can't be taken for each other */
function Num({ label, word, unit, value, decimal = false, onChange }: { label: string; word: string; unit: string; value: string; decimal?: boolean; onChange: (v: string) => void }) {
  return (
    <label className="pl-num">
      <input aria-label={label} inputMode={decimal ? "decimal" : "numeric"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={word} size={1} />
      {value && <span aria-hidden>{unit}</span>}
    </label>
  );
}

/** Where the pin is, in words: the place's own name, else how far the nearest well-known place is. The numbers stand under it. */
function PinWords({ at, place, online }: { at: LatLng; place: string; online: boolean }) {
  const unit = useDistanceUnit();
  const [, again] = useState(0);
  const name = cachedPinName(at);
  useEffect(() => {
    if (!online || cachedPinName(at) !== undefined) return;
    const ctrl = new AbortController();
    findPinName(at, ctrl.signal).then(
      () => !ctrl.signal.aborted && again((n) => n + 1),
      () => undefined,
    );
    return () => ctrl.abort();
  }, [at, online]);
  const words = name ?? nearKnown(at, unit);
  return (
    <a href={mapsPlaceUrl({ place, coords: at })} target="_blank" rel="noopener noreferrer" className="pl-link pl-at min-w-0">
      <Icon name="pin" className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
      <span className="min-w-0">
        {words ?? pinNumbers(at)}
        {words && <small>{pinNumbers(at)}</small>}
      </span>
    </a>
  );
}
