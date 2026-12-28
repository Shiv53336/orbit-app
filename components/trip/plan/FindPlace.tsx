"use client";

import { useEffect, useMemo, useState } from "react";
import { dayDate, sortStops } from "@/lib/dates";
import { cachedPlaces, fmtKm, haversineKm, searchPlaces, type PlaceHit } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { readMapLink } from "@/lib/mapLink";
import { fetchSights, type PlacePhoto, type Sight } from "@/lib/placePhoto";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { sayStop, weekdayOf } from "@/lib/planWords";
import type { LatLng, Stop } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Img } from "../../paper";
import { Icon } from "../../ui/Icon";
import { PhotoCreditsSheet } from "../PhotoCredits";
import { useTripData } from "../TripContext";

/** What was picked: a well-known place with its photo, a place from the map search, or just a name */
export interface FoundPlace {
  kind: "sight" | "map" | "own";
  name: string;
  coords: LatLng | null;
  about: string;
  photo: PlacePhoto | null;
}

/** The small map with a pin that stands for a stop of the group's own, drawn for this app */
export const OWN_PIC = "/art/own-stop.jpg";

/** Lists already fetched this session, so the page opens at once the second time */
const seen = new Map<string, Sight[]>();
const spotKey = (at: LatLng) => `${at.lat.toFixed(2)},${at.lng.toFixed(2)}`;
/** Pictures shown before anything is typed */
const SHOWN = 8;

/** The first step of Add a stop: places near the day's stops with their photos, a search, or any name at all. */
export function FindPlace({ day, query, onQuery, near, onPick, onSeveral }: { day: number; query: string; onQuery: (q: string) => void; near: { title: string; at: LatLng } | null; onPick: (p: FoundPlace) => void; onSeveral?: (day: number, near: { title: string; at: LatLng }) => void }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const online = useOnline();
  const unit = useDistanceUnit();
  const q = query.trim();
  const link = useMemo(() => readMapLink(q), [q]);
  /** What to look for: the words typed, or the name inside a pasted link */
  const words = link ? (link.coords ? "" : link.name) : q;

  // Well-known places around the day (Wikipedia, with a photo each)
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
  const [credits, setCredits] = useState(false);

  const own = (name: string, sub: string, coords: LatLng | null = null) => (
    <button type="button" className="pl-own" onClick={() => onPick({ kind: "own", name: name.slice(0, 90), coords, about: "", photo: null })}>
      <span className="pl-pic pl-pic-tile" aria-hidden>
        <Img sources={[OWN_PIC]} />
      </span>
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
        <input value={query} onChange={(e) => onQuery(e.target.value)} type="text" enterKeyHint="search" autoComplete="off" placeholder="Search, or paste a map link" aria-label="Search a place, type your own stop or paste a map link" onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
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
            <button key={s.title} type="button" className="pl-pk" onClick={() => onPick({ kind: "sight", name: s.title, coords: s.at, about: s.about, photo: s.photo })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.photo.thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
              <span>
                <b>{s.title}</b>
                <small>{from(s.at) || s.about}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {rows.map((h, i) => (
        <button key={i} type="button" className="pl-own" onClick={() => onPick({ kind: "map", name: h.label, coords: h.coords, about: h.detail, photo: null })}>
          <PinTile />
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
          {!online && <p className="pl-hint">You&apos;re offline. Places with photos show here once you have a connection.</p>}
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
      {cards.length > 0 && !(link && !words) && (
        <button type="button" className="pl-link mt-2 mx-1" onClick={() => setCredits(true)}>
          Photo credits
        </button>
      )}
      {credits && <PhotoCreditsSheet photos={cards.map((c) => c.photo)} onClose={() => setCredits(false)} />}
    </div>
  );
}

function PinTile() {
  return (
    <span className="pl-pic pl-pic-tile" aria-hidden>
      <Icon name="pin" strokeWidth={1.8} />
    </span>
  );
}
