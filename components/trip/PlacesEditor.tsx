"use client";

import { useEffect, useState } from "react";
import { evenDays, fitDays, isEvenSplit, spanLabel, toDestinations, type PlaceStay } from "@/lib/destinations";
import { cachedPlaces, searchPlaces, type PlaceHit } from "@/lib/geo";
import { newId } from "@/lib/ids";
import { useTripPlace } from "@/lib/usePlacePhotos";
import { IconButton } from "../ui/Button";
import { fieldCls, fieldLabelCls } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Stepper } from "../ui/Stepper";
import { cn } from "../ui/cn";

/** Stays that add up to the trip's length (or more places than days, which the form flags). */
export function staysFit(stays: PlaceStay[], days: number): boolean {
  return stays.length < 2 || stays.reduce((a, b) => a + b.days, 0) === days;
}

/** The place's photo from Wikipedia when there is one, else its number. Loads when online. */
function PlaceThumb({ name, n, online }: { name: string; n: number; online: boolean }) {
  const place = useTripPlace(name, online);
  return place?.thumb ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={place.thumb} alt="" referrerPolicy="no-referrer" className="w-11 h-11 rounded-xl object-cover bg-well shrink-0" />
  ) : (
    <span className="w-11 h-11 rounded-xl bg-orbit-50 text-orbit-700 flex items-center justify-center shrink-0 t-label font-semibold" aria-hidden>
      {n}
    </span>
  );
}

/**
 * A trip's places in order, each with its days (New trip and Trip info). Places are found
 * with a search while online; offline, or when nothing matches, a place can be added by name
 * and its photo and pin come later.
 */
export function PlacesEditor({ stays, onChange, days, online, idPrefix = "places" }: { stays: PlaceStay[]; onChange: (s: PlaceStay[]) => void; days: number; online: boolean; idPrefix?: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searched, setSearched] = useState("");
  const [searching, setSearching] = useState(false);
  /** The search is taking long (slow network): offer adding the place by name meanwhile */
  const [slow, setSlow] = useState(false);
  const total = stays.reduce((a, b) => a + b.days, 0);
  const ok = staysFit(stays, days);
  const near = [...stays].reverse().find((x) => x.coords)?.coords ?? null;
  const notAdded = (list: PlaceHit[]) => list.filter((h) => !stays.some((x) => x.name === h.label)).slice(0, 5);

  useEffect(() => {
    const text = q.trim();
    setSlow(false);
    if (!online || text.length < 2) {
      setHits([]);
      setSearched("");
      setSearching(false);
      return;
    }
    // Already looked up this session: show it at once
    const known = cachedPlaces(text, near, { towns: true });
    if (known) {
      setHits(notAdded(known));
      setSearched(text);
      setSearching(false);
      return;
    }
    // While the new answer is on its way, keep the earlier ones that still match what's typed
    const lower = text.toLowerCase();
    setHits((prev) => prev.filter((h) => h.label.toLowerCase().includes(lower)));
    setSearching(true);
    const ctrl = new AbortController();
    const slowTimer = setTimeout(() => setSlow(true), 3000);
    const t = setTimeout(() => {
      searchPlaces(text, near, ctrl.signal, { towns: true })
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setHits(notAdded(res));
          setSearched(text);
        })
        .catch(() => {
          if (ctrl.signal.aborted) return;
          setHits([]);
          setSearched(text);
        })
        .finally(() => {
          if (ctrl.signal.aborted) return;
          setSearching(false);
          clearTimeout(slowTimer);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      clearTimeout(slowTimer);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, online]);

  function commit(next: PlaceStay[]) {
    // Days nobody changed by hand stay shared evenly; changed ones are kept as far as they fit
    const fit = isEvenSplit(
      stays.map((x) => x.days),
      days,
    )
      ? evenDays(next.length, days)
      : fitDays(
          next.map((x) => x.days),
          days,
        );
    onChange(next.map((x, i) => ({ ...x, days: fit[i] })));
  }
  function add(name: string, coords: PlaceStay["coords"]) {
    commit([...stays, { id: newId(), name, coords, days: 1 }]);
    setQ("");
    setHits([]);
  }
  const move = (i: number, by: number) => {
    const next = [...stays];
    const [it] = next.splice(i, 1);
    next.splice(i + by, 0, it);
    onChange(next);
  };
  const step = (id: string, v: number) => onChange(stays.map((x) => (x.id === id ? { ...x, days: v } : x)));
  const typed = q.trim();
  const exact = hits.some((h) => h.label.toLowerCase() === typed.toLowerCase());
  const offerByName = typed.length >= 2 && !stays.some((x) => x.name.toLowerCase() === typed.toLowerCase()) && !exact && (!online || slow || searched === typed);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className={cn(fieldLabelCls, "font-semibold mb-0")}>Places, in order</span>
        {stays.length > 1 && (
          <span className={cn("px-2.5 py-0.5 rounded-full t-label font-semibold", ok ? "bg-gold-50 text-gold-800" : "bg-danger-tint text-danger")}>
            {total} of {days} days
          </span>
        )}
      </div>
      <ul className="space-y-2">
        {toDestinations(stays).map((d, i) => {
          const stay = stays[i];
          return (
            <li key={d.id} className="p-2.5 rounded-2xl border border-line bg-card space-y-1.5">
              <div className="flex items-center gap-2.5">
                <PlaceThumb name={d.name} n={i + 1} online={online} />
                <span className="min-w-0 flex-1">
                  <span className="block t-label font-semibold text-ink truncate">{d.name}</span>
                  <span className="block t-label text-muted">
                    {spanLabel(d.fromDay, d.toDay)}
                    {!stay.coords && " · not on the map yet"}
                  </span>
                </span>
                {stays.length > 1 && (
                  <>
                    <IconButton icon="chevronDown" label={`Move ${d.name} earlier`} tone="plain" iconClassName="w-4 h-4 rotate-180" disabled={i === 0} onClick={() => move(i, -1)} />
                    <IconButton icon="chevronDown" label={`Move ${d.name} later`} tone="plain" iconClassName="w-4 h-4" disabled={i === stays.length - 1} onClick={() => move(i, 1)} />
                  </>
                )}
                <IconButton icon="x" label={`Remove ${d.name}`} tone="plain" iconClassName="w-4 h-4" onClick={() => commit(stays.filter((x) => x.id !== stay.id))} />
              </div>
              {stays.length > 1 && (
                <div className="flex justify-end">
                  <Stepper value={stay.days} onChange={(v) => step(stay.id, v)} min={1} max={days} decLabel={`One day less in ${d.name}`} incLabel={`One day more in ${d.name}`}>
                    {stay.days} {stay.days === 1 ? "day" : "days"}
                  </Stepper>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (hits[0]) add(hits[0].label, hits[0].coords);
            else if (offerByName) add(typed, null);
          }
        }}
        placeholder={stays.length ? "+ Add a place" : "Search for the first place"}
        aria-label="Add a place"
        aria-describedby={hits.length || offerByName ? `${idPrefix}-hits` : undefined}
        className={cn(fieldCls, "mt-2")}
      />
      {searching && typed.length >= 2 && (
        <p className="mt-1.5 px-1 t-label text-muted flex items-center gap-2" role="status">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-orbit-400 border-t-transparent animate-spin shrink-0" aria-hidden />
          {slow ? "Still searching… the map search is slow right now" : "Searching places…"}
        </p>
      )}
      {(hits.length > 0 || offerByName) && (
        <ul id={`${idPrefix}-hits`} className="mt-1.5 rounded-2xl border border-line bg-card divide-y divide-line overflow-hidden">
          {hits.map((h, i) => (
            <li key={`${h.label}-${i}`}>
              <button type="button" onClick={() => add(h.label, h.coords)} className="w-full min-h-12 px-3 py-2 flex items-center gap-2.5 text-left hover:bg-well">
                <Icon name="pin" className="w-4 h-4 text-orbit-600 shrink-0" strokeWidth={2.2} />
                <span className="min-w-0 flex-1">
                  <span className="block t-label font-semibold text-ink truncate">{h.label}</span>
                  {h.detail && <span className="block t-label text-muted truncate">{h.detail}</span>}
                </span>
                <span className="t-label font-semibold text-orbit-700 shrink-0">Add</span>
              </button>
            </li>
          ))}
          {offerByName && (
            <li>
              <button type="button" onClick={() => add(typed, null)} className="w-full min-h-12 px-3 py-2 flex items-center gap-2.5 text-left hover:bg-well">
                <Icon name="plus" className="w-4 h-4 text-orbit-600 shrink-0" strokeWidth={2.4} />
                <span className="min-w-0 flex-1">
                  <span className="block t-label font-semibold text-ink truncate">Add “{typed}”</span>
                  <span className="block t-label text-muted truncate">{!online ? "You're offline; its photo and pin come later" : searching ? "Add it by name now; its pin comes later" : "Not found on the map; add it by name"}</span>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}
      {stays.length > 1 && !ok && (
        <p className="t-label font-semibold text-danger mt-1.5" role="alert">
          {stays.length > days ? "That's more places than days. Remove one, or make the trip longer." : `Make the places add up to ${days} days.`}
        </p>
      )}
    </div>
  );
}
