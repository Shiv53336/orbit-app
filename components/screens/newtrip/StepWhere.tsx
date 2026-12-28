"use client";

import { useRef, useState } from "react";
import type { PlaceHit } from "@/lib/geo";
import { TRIP_IDEAS, countryOf } from "@/lib/newTrip";
import { photoKey, type PlacePhoto } from "@/lib/placePhoto";
import { usePlacePhotos } from "@/lib/usePlacePhotos";
import type { LatLng } from "@/lib/types";
import { byNameHint, usePlaceSearch } from "../../trip/usePlaceSearch";
import { useStayPhotos } from "../../trip/useStayPhotos";
import { Icon } from "../../ui/Icon";
import { reducedMotion } from "../../ui/motion";
import { cn } from "../../ui/cn";
import type { TripPlace } from "./NewTripFlow";
import { PicCard, PlaceThumb, placeSources } from "./pieces";

/** Countries, states and islands: their middle is a wide area, so a photo of them may stand far from the pin */
const WIDE = /^(?:boundary:|place:(?:country|state|region|province|county|district|island|archipelago)$)/;

const IDEA_STAYS = TRIP_IDEAS.map((i) => ({ name: i.name, coords: i.coords }));

/**
 * Step 1: where. A search, the places picked so far in the order they are visited, and a few ideas with pictures
 * for somebody who has none yet.
 */
export function StepWhere({
  stays,
  photos,
  arts,
  online,
  hint,
  onAdd,
  onRemove,
  onEarlier,
  onImport,
  onCredits,
  onStartOver,
}: {
  stays: TripPlace[];
  photos: (PlacePhoto | null)[];
  arts: string[];
  online: boolean;
  hint?: string;
  onAdd: (p: { name: string; coords: LatLng | null; detail?: string; wide?: boolean; art?: string }) => void;
  onRemove: (id: string) => void;
  onEarlier: (i: number) => void;
  onImport?: () => void;
  onCredits: (photos: PlacePhoto[]) => void;
  /** Empties the form; missing while there is nothing to empty */
  onStartOver?: () => void;
}) {
  const [q, setQ] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const route = useRef<HTMLHeadingElement>(null);
  const near = [...stays].reverse().find((s) => s.coords)?.coords ?? null;
  const { hits, searching, slow, byName } = usePlaceSearch(q, near, online);
  // Pictures for the results once the search has settled, not for every letter
  const settled = searching ? [] : hits.map((h) => ({ name: h.label, coords: h.coords }));
  const hitPhotos = usePlacePhotos(settled, online);
  const ideas = !stays.length;
  const ideaPhotos = useStayPhotos(ideas ? IDEA_STAYS : [], online);
  const typed = q.trim();
  const stayOf = (name: string, coords: LatLng | null) => stays.find((s) => s.name.toLowerCase() === name.toLowerCase() && (!coords || !s.coords || (Math.abs(s.coords.lat - coords.lat) < 0.5 && Math.abs(s.coords.lng - coords.lng) < 0.5)));

  /** Adds or takes out what was tapped, and brings the ticket back into view: that is where it lands */
  function choose(p: Parameters<typeof onAdd>[0], byKey = false) {
    const on = stayOf(p.name, p.coords);
    if (on) onRemove(on.id);
    else onAdd(p);
    setQ("");
    if (byKey) return;
    // The row that was tapped is gone, and so is the reason for the keyboard
    field.current?.blur();
    requestAnimationFrame(() => route.current?.focus({ preventScroll: true }));
  }
  const pickHit = (h: PlaceHit, byKey = false) => choose({ name: h.label, coords: h.coords, detail: h.detail || undefined, wide: WIDE.test(h.kind ?? "") }, byKey);

  // `photos` is also the photo a name alone has found ("Goa with friends"), which is on the ticket
  const named = (list: (PlacePhoto | null | undefined)[]) => list.filter((p, i): p is PlacePhoto => !!p && list.findIndex((x) => x?.source === p.source) === i);
  const credits = named([...photos, ...ideaPhotos]);
  const hitCredits = named([...photos, ...settled.map((h) => hitPhotos[photoKey(h.name, h.coords)])]);
  return (
    <>
      <label className="nt-search">
        <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        <input
          ref={field}
          value={q}
          onChange={(e) => setQ(e.target.value)}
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
            if (hits[0]) pickHit(hits[0], true);
            else if (byName) choose({ name: typed, coords: null }, true);
          }}
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          placeholder={stays.length ? "Add another place" : "City, town or country"}
          aria-label="Search for a place"
          aria-controls="nt-hits"
        />
        {searching && <span className="nt-spin" aria-hidden />}
        {!searching && q && (
          <button type="button" className="nt-icon -mr-3" aria-label="Clear the search" onClick={() => (setQ(""), field.current?.focus())}>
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
          {(hits.length > 0 || byName) && (
            <div className="nt-box mt-2.5">
              {hits.map((h, i) => {
                const on = !!stayOf(h.label, h.coords);
                return (
                  <button key={`${h.label}-${i}`} type="button" className="nt-hit" onClick={() => pickHit(h)}>
                    <PlaceThumb photo={hitPhotos[photoKey(h.label, h.coords)]} />
                    <span className="nt-grow">
                      <b>{h.label}</b>
                      {h.detail && <small>{h.detail}</small>}
                    </span>
                    <span className={cn("nt-hit-add", on && "nt-hit-on")}>{on ? "Added" : "Add"}</span>
                  </button>
                );
              })}
              {byName && (
                <button type="button" className="nt-hit" onClick={() => choose({ name: typed, coords: null })}>
                  <span className="nt-grow pl-1.5">
                    <b>Use “{typed}”</b>
                    <small>{byNameHint(online, searching)}</small>
                  </span>
                  <span className={cn("nt-hit-add", stayOf(typed, null) && "nt-hit-on")}>{stayOf(typed, null) ? "Added" : "Add"}</span>
                </button>
              )}
            </div>
          )}
          {hitCredits.length > 0 && (
            <button type="button" className="nt-credits" onClick={() => onCredits(hitCredits)}>
              Photo credits
            </button>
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
                    <PlaceThumb photo={photos[i]} art={arts[i]} />
                    <span className="nt-grow">
                      <b>
                        {i + 1}. {s.name}
                      </b>
                      <small>{countryOf(s.detail) || (s.coords || photos[i]?.at ? "Added by you" : "Added by you, not on the map yet")}</small>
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
              <p className="nt-note">Going to more than one place? Search and add it too.</p>
            </>
          ) : (
            <>
              <h3 ref={route} tabIndex={-1} className="nt-h">
                Ideas to start with
              </h3>
              <div className="nt-cards">
                {TRIP_IDEAS.map((idea, i) => (
                  <PicCard
                    key={idea.name}
                    sources={placeSources(ideaPhotos[i], `/art/${idea.art}.jpg`)}
                    title={idea.name}
                    sub={idea.country}
                    on={false}
                    onToggle={() => choose({ name: idea.name, coords: idea.coords, detail: idea.country, art: idea.art, wide: idea.name === "Bali" })}
                  />
                ))}
              </div>
            </>
          )}
          {hint && ideas && <p className="nt-note">{hint}</p>}
          {onImport && (
            <button type="button" onClick={onImport} className="nt-import">
              <Icon name="file" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
              <span>
                <b>Got a plan already?</b>
                <small>Import a PDF, screenshot or message</small>
              </span>
              <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
            </button>
          )}
          <div className="nt-foot">
            {onStartOver && (
              <button type="button" className="nt-credits" onClick={onStartOver}>
                Start over
              </button>
            )}
            {credits.length > 0 && (
              <button type="button" className="nt-credits" onClick={() => onCredits(credits)}>
                Photo credits
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
