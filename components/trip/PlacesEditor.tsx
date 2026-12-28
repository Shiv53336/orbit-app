"use client";

import { useRef, useState } from "react";
import { toDestinations, type PlaceStay } from "@/lib/destinations";
import { newId } from "@/lib/ids";
import { daysWords, moveDay, placeCase, shareDays, sharedEvenly } from "@/lib/newTrip";
import { photoKey } from "@/lib/placePhoto";
import { usePlacePhotos } from "@/lib/usePlacePhotos";
import { CreditsButton, photoCredit } from "../screens/newtrip/TripCredits";
import { DaysStepper, PlaceThumb } from "../screens/newtrip/pieces";
import { Icon } from "../ui/Icon";
import { byNameHint, usePlaceSearch } from "./usePlaceSearch";
import { useStayPhotos } from "./useStayPhotos";

/** Stays that add up to the trip's length (or more places than days, which the form flags). */
export function staysFit(stays: PlaceStay[], days: number): boolean {
  return stays.length < 2 || stays.reduce((a, b) => a + b.days, 0) === days;
}

/**
 * The places of a trip that exists, in order, each with its days (Trip info). Places are found with a search
 * while online; offline, or when nothing matches, a place can be added by name and its photo and pin come later.
 */
export function PlacesEditor({ stays, onChange, days, online, idPrefix = "places" }: { stays: PlaceStay[]; onChange: (s: PlaceStay[]) => void; days: number; online: boolean; idPrefix?: string }) {
  const [q, setQ] = useState("");
  const field = useRef<HTMLInputElement>(null);
  /** The days were set by a person: here, or before (they are too far apart to have been shared out) */
  const [byHand, setByHand] = useState(() => !sharedEvenly(stays.map((s) => s.days)));
  const photos = useStayPhotos(stays, online);
  const near = [...stays].reverse().find((x) => x.coords)?.coords ?? null;
  const { hits: found, searching, slow, byName } = usePlaceSearch(q, near, online);
  const hits = found.filter((h) => !stays.some((x) => x.name === h.label)).slice(0, 5);
  const hitPhotos = usePlacePhotos(searching ? [] : hits.map((h) => ({ name: h.label, coords: h.coords })), online);
  const typed = q.trim();
  const offerByName = byName && !stays.some((x) => x.name.toLowerCase() === typed.toLowerCase());

  function add(name: string, coords: PlaceStay["coords"]) {
    onChange(shareDays([...stays, { id: newId(), name: coords ? name : placeCase(name), coords, days: 1 }], days, byHand));
    setQ("");
    field.current?.focus();
  }
  const earlier = (i: number) => {
    const next = [...stays];
    next.splice(i - 1, 0, ...next.splice(i, 1));
    onChange(next);
  };

  const credits = [...photos, ...hits.map((h) => hitPhotos[photoKey(h.label, h.coords)])].flatMap((p) => (p ? [photoCredit(p)] : []));

  return (
    <div>
      {stays.length > 0 && (
        <ol className="nt-box" aria-label="Places, in order">
          {stays.map((s, i) => (
            <li key={s.id} className="nt-row">
              <PlaceThumb photo={photos[i]} />
              <span className="nt-grow">
                <b>
                  {i + 1}. {s.name}
                </b>
                {!s.coords && !photos[i]?.at && <small>Not on the map yet</small>}
              </span>
              {i > 0 && (
                <button type="button" className="nt-icon" aria-label={`Move ${s.name} earlier`} onClick={() => earlier(i)}>
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 19V5M6 11l6-6 6 6" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                className="nt-icon"
                aria-label={`Remove ${s.name}`}
                onClick={() =>
                  onChange(
                    shareDays(
                      stays.filter((x) => x.id !== s.id),
                      days,
                      byHand,
                    ),
                  )
                }
              >
                <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
              </button>
            </li>
          ))}
        </ol>
      )}
      <label className="nt-search !mt-3">
        <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        <input
          ref={field}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (hits[0]) add(hits[0].label, hits[0].coords);
            else if (offerByName) add(typed, null);
          }}
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          placeholder={stays.length ? "Add another place" : "City, town or country"}
          aria-label="Add a place"
          aria-controls={`${idPrefix}-hits`}
        />
        {searching && <span className="nt-spin" aria-hidden />}
      </label>
      {searching && !hits.length && (
        <p className="nt-note" role="status">
          {slow ? "Still searching. The map search is slow right now" : "Searching places"}
        </p>
      )}
      {(hits.length > 0 || offerByName) && (
        <div id={`${idPrefix}-hits`} className="nt-box mt-2.5">
          {hits.map((h, i) => (
            <button key={`${h.label}-${i}`} type="button" onClick={() => add(h.label, h.coords)} className="nt-hit">
              <PlaceThumb photo={hitPhotos[photoKey(h.label, h.coords)]} />
              <span className="nt-grow">
                <b>{h.label}</b>
                {h.detail && <small>{h.detail}</small>}
              </span>
              <span className="nt-hit-add">Add</span>
            </button>
          ))}
          {offerByName && (
            <button type="button" onClick={() => add(typed, null)} className="nt-hit">
              <span className="nt-grow pl-1.5">
                <b>Use “{typed}”</b>
                <small>{byNameHint(online, searching)}</small>
              </span>
              <span className="nt-hit-add">Add</span>
            </button>
          )}
        </div>
      )}
      {stays.length > 1 &&
        (stays.length > days ? (
          <p className="nt-err mt-3 mx-1" role="alert">
            {stays.length} places need at least {stays.length} days. Remove one, or make the trip longer.
          </p>
        ) : (
          <>
            <h4 className="nt-h">Days in each place</h4>
            <ol className="nt-box">
              {toDestinations(stays).map((d, i) => (
                <li key={d.id} className="nt-row">
                  <PlaceThumb photo={photos[i]} />
                  <span className="nt-grow">
                    <b>{d.name}</b>
                    <small>{daysWords(d.fromDay, d.toDay)}</small>
                  </span>
                  <DaysStepper
                    value={stays[i].days}
                    name={d.name}
                    less={stays[i].days > 1}
                    more={stays.some((s, j) => j !== i && s.days > 1)}
                    onChange={(by) => {
                      setByHand(true);
                      const next = moveDay(
                        stays.map((s) => s.days),
                        i,
                        by,
                      );
                      onChange(stays.map((s, j) => ({ ...s, days: next[j] })));
                    }}
                  />
                </li>
              ))}
            </ol>
          </>
        ))}
      <CreditsButton credits={credits} />
    </div>
  );
}
