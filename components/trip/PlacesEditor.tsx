"use client";

import { useRef, useState } from "react";
import { toDestinations, type PlaceStay } from "@/lib/destinations";
import { newId } from "@/lib/ids";
import { daysWords, enteredPlace, moveDay, placeCase, shareDays, sharedEvenly } from "@/lib/newTrip";
import { softBreaks } from "@/lib/planText";
import { placeScene, sceneFile } from "@/lib/silhouette";
import { DaysStepper, PlaceThumb, SearchFailed, firstHit } from "../screens/newtrip/pieces";
import { Icon } from "../ui/Icon";
import { byNameHint, useEnter, usePlaceSearch } from "./usePlaceSearch";
import { useStaySpots } from "./useStaySpots";

/** Stays that add up to the trip's length (or more places than days, which the form flags). */
export function staysFit(stays: PlaceStay[], days: number): boolean {
  return stays.length < 2 || stays.reduce((a, b) => a + b.days, 0) === days;
}

/**
 * The places of a trip that exists, in order, each with its days (Trip info). Places are found with a search
 * while online; offline, or when nothing matches, a place can be added by name and its pin comes later.
 */
export function PlacesEditor({ stays, onChange, days, online, idPrefix = "places" }: { stays: PlaceStay[]; onChange: (s: PlaceStay[]) => void; days: number; online: boolean; idPrefix?: string }) {
  const [q, setQ] = useState("");
  const field = useRef<HTMLInputElement>(null);
  /** The days were set by a person: here, or before (they are too far apart to have been shared out) */
  const [byHand, setByHand] = useState(() => !sharedEvenly(stays.map((s) => s.days)));
  const { spots } = useStaySpots(stays, online);
  const artOf = (name: string, coords: PlaceStay["coords"]) => sceneFile(placeScene({ name, coords }));
  const near = [...stays].reverse().find((x) => x.coords)?.coords ?? null;
  const { hits: found, answered, searching, slow, failed, retry, byName } = usePlaceSearch(q, near, online);
  const hits = found.filter((h) => !stays.some((x) => x.name === h.label)).slice(0, 5);
  const typed = q.trim();
  const offerByName = byName && !stays.some((x) => x.name.toLowerCase() === typed.toLowerCase());

  function add(name: string, coords: PlaceStay["coords"]) {
    onChange(shareDays([...stays, { id: newId(), name: coords ? name : placeCase(name), coords, days: 1 }], days, byHand));
    setQ("");
    field.current?.focus();
  }
  const enter = useEnter(q, answered || !online || slow || failed, () => {
    const p = enteredPlace(q, answered ? hits : [], near);
    // Several places have this name: one of them has to be picked in the list
    if (p === "ask") firstHit(`${idPrefix}-hits`)?.focus();
    else if (p && p !== "words") add(p.label, p.coords);
    else if (p || offerByName) add(typed, null);
  });
  const earlier = (i: number) => {
    const next = [...stays];
    next.splice(i - 1, 0, ...next.splice(i, 1));
    onChange(next);
  };

  return (
    <div>
      {stays.length > 0 && (
        <ol className="nt-box" aria-label="Places, in order">
          {stays.map((s, i) => (
            <li key={s.id} className="nt-row">
              <PlaceThumb art={artOf(s.name, s.coords ?? spots[i]?.at)} />
              <span className="nt-grow">
                <b>
                  {i + 1}. {softBreaks(s.name)}
                </b>
                {!s.coords && !spots[i] && <small>Not on the map yet</small>}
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
            enter();
          }}
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          placeholder={stays.length ? "Add a place" : "City or place"}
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
      {failed && <SearchFailed onRetry={retry} />}
      {(hits.length > 0 || offerByName) && (
        <div id={`${idPrefix}-hits`} className="nt-box mt-2.5">
          {hits.map((h, i) => (
            <button key={`${h.label}-${i}`} type="button" onClick={() => add(h.label, h.coords)} className="nt-hit">
              <PlaceThumb art={artOf(h.label, h.coords)} />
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
                <small>{byNameHint(online, searching, failed)}</small>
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
                <li key={d.id} className="nt-row nt-row-days">
                  <PlaceThumb art={artOf(d.name, d.coords ?? spots[i]?.at)} />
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
    </div>
  );
}
