"use client";

import { useEffect, useMemo, useState } from "react";
import { dayDate, sortStops } from "@/lib/dates";
import { cachedPlaces, fmtKm, haversineKm, searchPlaces, type PlaceHit } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { readMapLink } from "@/lib/mapLink";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { sayStop, weekdayOf } from "@/lib/planWords";
import { placeScene } from "@/lib/silhouette";
import { aroundOf, OWN_PIC, placeArt, sightCard, stopArt } from "@/lib/stopArt";
import type { LatLng, Stop } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { fetchSights, type Sight } from "@/lib/wikiPlaces";
import { Img } from "../../paper";
import { Icon } from "../../ui/Icon";
import { useTripData } from "../TripContext";

/** What was picked: a well-known place, a place from the map search, or just a name */
export interface FoundPlace {
  kind: "sight" | "map" | "own";
  name: string;
  coords: LatLng | null;
  about: string;
  /** What was typed when it is too long for a name: it starts the stop's note, so none of it is lost */
  note?: string;
}

/** How long a stop's name can be. A longer text ends at a word, and all of it goes into the note. */
export const NAME_MAX = 90;
function asName(text: string): Pick<FoundPlace, "name" | "note"> {
  if (text.length <= NAME_MAX) return { name: text };
  return { name: text.slice(0, NAME_MAX + 1).replace(/\s+\S*$/, "").slice(0, NAME_MAX), note: text };
}

/** Lists already fetched this session, so the page opens at once the second time */
const seen = new Map<string, Sight[]>();
const spotKey = (at: LatLng) => `${at.lat.toFixed(2)},${at.lng.toFixed(2)}`;
/** Pictures shown before anything is typed */
const SHOWN = 8;

/** The first step of Add a stop: places near the day's stops, a search, or any name at all. */
export function FindPlace({ day, query, onQuery, near, onPick, onSeveral }: { day: number; query: string; onQuery: (q: string) => void; near: { title: string; at: LatLng } | null; onPick: (p: FoundPlace) => void; onSeveral?: (day: number, near: { title: string; at: LatLng }) => void }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const online = useOnline();
  const unit = useDistanceUnit();
  const q = query.trim();
  const link = useMemo(() => readMapLink(q), [q]);
  /** What to look for: the words typed, or the name inside a pasted link */
  const words = link ? (link.coords ? "" : link.name) : q;

  // Well-known places around the day (Wikipedia, with a line about each)
  const key = near ? spotKey(near.at) : "";
  const [sights, setSights] = useState<{ key: string; list: Sight[] | "failed" } | null>(key && seen.has(key) ? { key, list: seen.get(key)! } : null);
  useEffect(() => {
    if (!near || !key) return;
    const known = seen.get(key);
    if (known) return setSights({ key, list: known });
    if (!online) return;
    const ctrl = new AbortController();
    fetchSights(near.at, near.title, ctrl.signal)
      .then((list) => {
        seen.set(key, list);
        if (!ctrl.signal.aborted) setSights({ key, list });
      })
      .catch(() => !ctrl.signal.aborted && setSights({ key, list: "failed" }));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, online]);
  const around = sights?.key === key && sights.list !== "failed" ? sights.list : [];
  const waiting = online && !!key && sights?.key !== key;

  // Any place by name (OpenStreetMap), while it is being typed
  const [hits, setHits] = useState<{ q: string; list: PlaceHit[] | "failed" } | null>(null);
  useEffect(() => {
    if (words.length < 3) return setHits(null);
    const known = cachedPlaces(words, near?.at);
    if (known) return setHits({ q: words, list: known });
    if (!online) return setHits(null);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      searchPlaces(words, near?.at, ctrl.signal)
        .then((list) => !ctrl.signal.aborted && setHits({ q: words, list }))
        .catch(() => !ctrl.signal.aborted && setHits({ q: words, list: "failed" }));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, online, key]);

  const stops = useMemo(() => sortStops(trip.days[day - 1]?.stops ?? []).filter((s) => s.coords && !s.done), [trip.days, day]);
  const closest = (at: LatLng): { stop: Stop; km: number } | null => stops.map((stop) => ({ stop, km: haversineKm(at, stop.coords!) })).sort((a, b) => a.km - b.km)[0] ?? null;
  const from = (at: LatLng): string => {
    const c = closest(at);
    return c && c.km < 200 ? `${fmtKm(c.km < 1 ? 0 : Math.round(c.km), false, unit)} from ${sayStop(stopPlace(c.stop, en))}` : "";
  };
  const inPlan = useMemo(() => new Set(trip.days.flatMap((d) => d.stops.flatMap((s) => [s.place, s.placeEn ?? ""])).map((n) => n.toLowerCase())), [trip.days]);
  const cards = around
    .filter((s) => !inPlan.has(s.title.toLowerCase()) && (!words || `${s.title} ${s.about}`.toLowerCase().includes(words.toLowerCase())))
    // Nearest to the day's stops first; with none pinned, the best known first
    .map((s, i) => ({ s, km: closest(s.at)?.km ?? i }))
    .sort((a, b) => a.km - b.km)
    .slice(0, SHOWN)
    .map((x) => x.s);
  const rows = (hits && hits.q === words && hits.list !== "failed" ? hits.list : []).filter((h) => !cards.some((c) => c.title.toLowerCase() === h.label.toLowerCase())).slice(0, 5);
  const searching = online && words.length >= 3 && hits?.q !== words;
  const found = cards.length + rows.length;
  const weekday = weekdayOf(dayDate(trip, day), "long");
  // A card's drawing: what the sight is, else the scene of the place it is in
  const scene = near ? placeScene({ name: near.title, coords: near.at }) : undefined;
  const here = near?.at ?? aroundOf(trip);

  const own = (name: string, sub: string, coords: LatLng | null = null) => (
    <button type="button" className="pl-own" onClick={() => onPick({ kind: "own", ...asName(name), coords, about: "" })}>
      <Tile art={stopArt({ place: name, coords }, here) ?? OWN_PIC} />
      <span>
        <b>{name}</b>
        <small>{sub}</small>
      </span>
      <Icon name="plus" strokeWidth={1.9} />
    </button>
  );
  const heading = link
    ? link.short
      ? null
      : "From your link"
    : words
      ? searching && !found
        ? "Searching…"
        : found
          ? `${found} ${found === 1 ? "place" : "places"} found`
          : "No place found"
      : cards.length || waiting
        ? stops.length
          ? `Near ${weekday}'s stops`
          : `Places in ${near?.title ?? "town"}`
        : null;

  return (
    <div>
      <label className="pl-srch">
        <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        {/* The hint is text of its own: with large letters it goes on to a second line, where a placeholder is cut */}
        <span className="pl-srch-in">
          {!query && <span aria-hidden>Search, or paste a map link</span>}
          <input value={query} onChange={(e) => onQuery(e.target.value)} type="text" enterKeyHint="search" autoComplete="off" aria-label="Search a place, type your own stop or paste a map link" onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </span>
        {query && (
          <button type="button" onClick={() => onQuery("")} aria-label="Clear the search">
            <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
          </button>
        )}
      </label>

      <div aria-live="polite">{heading && <h3 className="pl-h">{heading}</h3>}</div>
      {link?.short && (
        <p className="pl-hint">
          {link.name ? "A short link doesn't say where the place is, so Orbit looked for its name." : "A short link doesn't say where the place is. Open it in your maps app, and type the name you see here."}
        </p>
      )}
      {link?.coords && own(link.name || "Pinned place", "Add this place", link.coords)}
      {!q && waiting && (
        <div className="pl-g2" aria-busy="true" aria-label="Finding places nearby">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="pl-wait" />
          ))}
        </div>
      )}
      {cards.length > 0 && !(link && !words) && (
        <div className="pl-g2">
          {cards.map((s) => (
            <button key={s.title} type="button" className="pl-pk" onClick={() => onPick({ kind: "sight", name: s.title, coords: s.at, about: s.about })}>
              <Img sources={[sightCard({ name: s.title, about: s.about, coords: s.at }, scene)]} />
              <span>
                <b>{s.title}</b>
                <small>{from(s.at) || s.about}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {rows.map((h, i) => (
        <button key={i} type="button" className="pl-own" onClick={() => onPick({ kind: "map", name: h.label, coords: h.coords, about: h.detail })}>
          <Tile art={placeArt({ name: h.label, coords: h.coords, category: h.kind })} />
          <span>
            <b>{h.label}</b>
            <small>{[h.detail, from(h.coords)].filter(Boolean).join(", ")}</small>
          </span>
          <Icon name="plus" strokeWidth={1.9} />
        </button>
      ))}
      {words && own(words, link ? "Add this place" : "Add as your own stop")}
      {words && (hits?.list === "failed" || !online) && <p className="pl-hint">{online ? "The place search can't be reached right now." : "You're offline, so places can't be looked up."} You can add the stop by its name and put it on the map later.</p>}

      {!q && (
        <>
          <p className="pl-hint">Not a place? Type anything, like “Tea with cousins”.</p>
          {!online && <p className="pl-hint">You&apos;re offline. Well-known places show here once you have a connection.</p>}
          {near && online && onSeveral && (
            <button type="button" className="pl-own" onClick={() => onSeveral(day, near)}>
              <span className="pl-pic pl-pic-tile" aria-hidden>
                <Icon name="sparkles" strokeWidth={1.8} />
              </span>
              <span>
                <b>Pick several at once</b>
                <small>Well-known places near {near.title}</small>
              </span>
              <Icon name="chevronRight" strokeWidth={1.9} />
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Tile({ art }: { art: string }) {
  return (
    <span className="pl-pic pl-pic-tile" aria-hidden>
      <Img sources={[art]} eager />
    </span>
  );
}
