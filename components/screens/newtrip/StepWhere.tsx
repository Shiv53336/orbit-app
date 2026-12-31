"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { PlaceHit } from "@/lib/geo";
import type { NearPlace } from "@/lib/nearPlaces";
import { TRIP_IDEAS, countryOf, enteredPlace, typedPlace } from "@/lib/newTrip";
import { placeScene, sceneFile } from "@/lib/silhouette";
import type { LatLng } from "@/lib/types";
import { byNameHint, useEnter, usePlaceSearch } from "../../trip/usePlaceSearch";
import { Icon } from "../../ui/Icon";
import { reducedMotion } from "../../ui/motion";
import { cn } from "../../ui/cn";
import type { TripPlace } from "./NewTripFlow";
import { PicCard, PlaceThumb, SearchFailed, firstHit } from "./pieces";

/** Countries, states and islands: their middle is a wide area, so the place people go to may stand far from the pin */
const WIDE = /^(?:boundary:|place:(?:country|state|region|province|county|district|island|archipelago)$)/;

/** A place as step 1 hands it over */
export type NewPlace = Omit<TripPlace, "id" | "days" | "coords"> & { coords: LatLng | null };

/** What is typed and not tapped, and the place in the list it may be the start of */
export interface WaitingPlace {
  place: NewPlace;
  meant: NewPlace | null;
  /** The whole name is typed, and several places have it */
  several?: boolean;
}

export const fromHit = (h: PlaceHit): NewPlace => ({ name: h.label, coords: h.coords, detail: h.detail || undefined, wide: WIDE.test(h.kind ?? "") });

const artOf = (p: { name: string; coords: LatLng | null }) => sceneFile(placeScene(p));

/**
 * Step 1: where. A search, the places picked so far in the order they are visited, and a few ideas with pictures
 * for somebody who has none yet.
 */
export function StepWhere({
  start,
  stays,
  placed,
  nearby,
  arts,
  online,
  hint,
  waiting,
  onTyping,
  onAdd,
  onRemove,
  onEarlier,
  onImport,
  onStartOver,
}: {
  /** What stands in the search box at first */
  start: string;
  stays: TripPlace[];
  /** Which of them are on the map */
  placed: boolean[];
  /** Well-known places a short way from them */
  nearby: NearPlace[];
  /** Each one's drawing */
  arts: string[];
  online: boolean;
  hint?: string;
  /** Filled in here: the place that is typed but not added yet, for the button that goes on */
  waiting: RefObject<WaitingPlace | null>;
  /** Something else is typed than a moment ago */
  onTyping: () => void;
  onAdd: (p: NewPlace) => void;
  onRemove: (id: string) => void;
  onEarlier: (i: number) => void;
  onImport?: () => void;
  /** Empties the form; missing while there is nothing to empty */
  onStartOver?: () => void;
}) {
  const [q, setQ] = useState(start);
  const field = useRef<HTMLInputElement>(null);
  const route = useRef<HTMLHeadingElement>(null);
  const near = [...stays].reverse().find((s) => s.coords)?.coords ?? null;
  const { hits, answered, searching, slow, failed, retry, byName } = usePlaceSearch(q, near, online);
  const ideas = !stays.length;
  const typed = q.trim();
  const isStay = (s: TripPlace, name: string, coords: LatLng | null) => s.name.toLowerCase() === name.toLowerCase() && (!coords || !s.coords || (Math.abs(s.coords.lat - coords.lat) < 0.5 && Math.abs(s.coords.lng - coords.lng) < 0.5));
  const last = stays[stays.length - 1];
  /** Tapping the place that was added last takes it out again. An earlier one is added once more: a round trip ends where it began. */
  const added = (name: string, coords: LatLng | null) => !!last && isStay(last, name, coords);
  /** The list for exactly these words. One for the words before could have only one of several places */
  const list = answered ? hits : [];
  useEffect(() => {
    const p = typedPlace(q, list, last, near);
    waiting.current = p && { place: p.hit ? fromHit(p.hit) : { name: p.name, coords: null, asTyped: !answered }, meant: p.meant && fromHit(p.meant), several: p.several };
    return () => void (waiting.current = null);
  });
  const addWord = (name: string, coords: LatLng | null) => (added(name, coords) ? "Added" : stays.some((s) => isStay(s, name, coords)) ? "Add again" : "Add");

  /** Adds or takes out what was tapped, and brings the ticket back into view: that is where it lands */
  function choose(p: Parameters<typeof onAdd>[0], byKey = false) {
    if (added(p.name, p.coords)) onRemove(last.id);
    else onAdd(p);
    setQ("");
    if (byKey) return;
    // The row that was tapped is gone, and so is the reason for the keyboard
    field.current?.blur();
    requestAnimationFrame(() => route.current?.focus({ preventScroll: true }));
  }
  const pickHit = (h: PlaceHit, byKey = false) => choose(fromHit(h), byKey);
  const enter = useEnter(q, answered || !online || slow || failed, () => {
    const p = enteredPlace(q, list, near);
    // Several places have this name: the keyboard goes, and the list is there to tap or to step through
    if (p === "ask") firstHit()?.focus();
    else if (p && p !== "words") pickHit(p, true);
    else if (p || byName) choose({ name: typed, coords: null, asTyped: !answered }, true);
  });

  return (
    <>
      <label className="nt-search">
        <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        <input
          ref={field}
          value={q}
          onChange={(e) => (setQ(e.target.value), onTyping())}
          onFocus={(e) => {
            // Under the bar, so the results have the rest of the screen above the keyboard
            const box = e.currentTarget.closest(".nt-search")!;
            const page = e.currentTarget.closest(".nt-scroll");
            setTimeout(() => {
              if (!page) return;
              const y = box.getBoundingClientRect().top - page.getBoundingClientRect().top - 78;
              if (y > 0) page.scrollBy({ top: y, behavior: reducedMotion() ? "auto" : "smooth" });
            }, 60);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            enter();
          }}
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          placeholder={stays.length ? "Add a place" : "City or place"}
          aria-label="Search for a place"
          aria-controls="nt-hits"
        />
        {searching && <span className="nt-spin" aria-hidden />}
        {!searching && q && (
          <button type="button" className="nt-icon -mr-3" aria-label="Clear the search" onClick={() => (setQ(""), onTyping(), field.current?.focus())}>
            <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
          </button>
        )}
      </label>
      <p className="sr-only" role="status">
        {searching ? "Searching" : typed.length >= 2 && hits.length ? `${hits.length} ${hits.length === 1 ? "place" : "places"} found` : ""}
      </p>

      {typed.length >= 2 ? (
        <div id="nt-hits" className="nt-hits">
          {searching && !hits.length && !byName && <p className="nt-note">{slow ? "Still searching. The map search is slow right now" : "Searching places"}</p>}
          {failed && <SearchFailed onRetry={retry} />}
          {(hits.length > 0 || byName) && (
            <div className="nt-box mt-2.5">
              {hits.map((h, i) => {
                const on = added(h.label, h.coords);
                return (
                  <button key={`${h.label}-${i}`} type="button" className="nt-hit" onClick={() => pickHit(h)}>
                    <PlaceThumb art={artOf({ name: h.label, coords: h.coords })} />
                    <span className="nt-grow">
                      <b>{h.label}</b>
                      {h.detail && <small>{h.detail}</small>}
                    </span>
                    <span className={cn("nt-hit-add", on && "nt-hit-on")}>{addWord(h.label, h.coords)}</span>
                  </button>
                );
              })}
              {byName && (
                <button type="button" className="nt-hit" onClick={() => choose({ name: typed, coords: null, asTyped: !answered })}>
                  <span className="nt-grow pl-1.5">
                    <b>Use “{typed}”</b>
                    <small>{byNameHint(online, searching, failed)}</small>
                  </span>
                  <span className={cn("nt-hit-add", added(typed, null) && "nt-hit-on")}>{addWord(typed, null)}</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {stays.length > 0 ? (
            <>
              <h3 ref={route} tabIndex={-1} className="nt-h">
                Your route
              </h3>
              <ol className="nt-box">
                {stays.map((s, i) => (
                  <li key={s.id} className="nt-row">
                    <PlaceThumb art={arts[i]} />
                    <span className="nt-grow">
                      <b>
                        {i + 1}. {s.name}
                      </b>
                      <small>{countryOf(s.detail) || (placed[i] ? "Added by you" : "Added by you, not on the map yet")}</small>
                    </span>
                    {i > 0 && (
                      <button type="button" className="nt-icon" aria-label={`Move ${s.name} earlier`} onClick={() => onEarlier(i)}>
                        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                          <path d="M12 19V5M6 11l6-6 6 6" />
                        </svg>
                      </button>
                    )}
                    <button type="button" className="nt-icon" aria-label={`Remove ${s.name}`} onClick={() => onRemove(s.id)}>
                      <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
                    </button>
                  </li>
                ))}
              </ol>
              {nearby.length > 0 ? (
                <>
                  <h3 className="nt-h">Easy to add nearby</h3>
                  <div className="nt-cards">
                    {nearby.map((p) => (
                      <PicCard key={p.name} sources={[artOf(p)]} title={p.name} sub={p.country} on={false} onToggle={() => choose({ name: p.name, coords: p.coords, detail: p.country })} />
                    ))}
                  </div>
                </>
              ) : (
                <p className="nt-note">Going to more than one place? Search and add it too.</p>
              )}
            </>
          ) : (
            <>
              <h3 ref={route} tabIndex={-1} className="nt-h">
                Ideas to start with
              </h3>
              <div className="nt-cards">
                {TRIP_IDEAS.map((idea) => (
                  <PicCard
                    key={idea.name}
                    sources={[artOf(idea)]}
                    title={idea.name}
                    sub={idea.country}
                    on={false}
                    onToggle={() => choose({ name: idea.name, coords: idea.coords, detail: idea.country, wide: idea.name === "Bali" })}
                  />
                ))}
              </div>
            </>
          )}
          {hint && ideas && <p className="nt-note">{hint}</p>}
          {onImport && (
            <button type="button" onClick={onImport} className="nt-import">
              <Icon name="plan" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
              <span>
                <b>Import a plan</b>
                <small>From a PDF, photo or message</small>
              </span>
              <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
            </button>
          )}
          {onStartOver && (
            <div className="nt-foot">
              <button type="button" className="nt-under" onClick={onStartOver}>
                Start over
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
