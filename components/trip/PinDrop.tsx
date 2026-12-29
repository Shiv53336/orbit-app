"use client";

import { useEffect, useRef, useState } from "react";
import { fmtKm, haversineKm, mapsName, parseLatLng, searchPlaces, type PlaceHit } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { readMapLink } from "@/lib/mapLink";
import type { MapExtras } from "@/lib/mapExtras";
import { findPinName, homeSpot, nearKnown } from "@/lib/pinName";
import type { LatLng } from "@/lib/types";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { FullScreen } from "./map/FullScreen";
import { RouteMap } from "./RouteMap";

/** Six decimals is about 10 cm: plenty for a pin, and short enough to read. */
export function roundPin(c: LatLng): LatLng {
  return { lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6 };
}

const phoneZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
};

/** A street or two round the pin, a town with its surroundings, the whole world */
const CLOSE = 16;
const AROUND = 11;
const WORLD = 1.2;
/** Closer than this the map has not been moved */
const STILL_KM = 0.002;
/** What stands at the pin is asked for once the map has been still this long */
const NAME_MS = 900;
const TYPING_MS = 450;
const NO_DAYS: never[] = [];

const opensAt = (start: LatLng | null, near: LatLng | null): { at: LatLng; zoom: number } => (start ? { at: start, zoom: CLOSE } : near ? { at: near, zoom: AROUND } : (homeSpot(phoneZone()) ?? { at: { lat: 20, lng: 15 }, zoom: WORLD }));

export interface PinDropProps {
  /** Which stop it is for: with another one the page starts again on the same map */
  id?: string;
  /** The stop's name */
  title: string;
  /** Where the pin is now, if it has one */
  start: LatLng | null;
  /** With no pin yet: where to open the map (the last pinned stop before it) */
  near: LatLng | null;
  /** The day's other pins, for bearings */
  others?: { name: string; coords: LatLng }[];
  /** With it, the trip's saved map stands in when the online map can't be had, as on the trip's own map */
  tripId?: string;
  /** What the pin is for: "Move the map until the pin is on the stop" */
  what?: string;
  /** One of several stops: "2 of 5" */
  step?: { n: number; of: number };
  onSkip?: () => void;
  onPick: (coords: LatLng) => void;
  onClose: () => void;
}

/**
 * Puts a pin where the person says it is. The pin stands still in the middle and the map moves under it, so no finger
 * hides the spot; a tap brings a spot under the pin. The places the search knows by the stop's name are offered at once,
 * and the field takes any other name, an address, coordinates or a link from a maps app. Nothing here reads the phone's
 * location.
 */
export function PinDrop({ id = "", title, start, near, others = [], tripId, what = "the stop", step, onSkip, onPick, onClose }: PinDropProps) {
  const online = useOnline();
  const unit = useDistanceUnit();
  const [opens] = useState(() => opensAt(start, near));
  const [from, setFrom] = useState(opens.at);
  const [at, setAt] = useState<LatLng>(opens.at);
  const [to, setTo] = useState<{ key: string; at: LatLng; zoom: number } | null>(null);
  const [query, setQuery] = useState("");
  /** What the search found: for the words typed, or for the stop's own name when the page opens */
  const [found, setFound] = useState<{ q: string; hits: PlaceHit[] } | null>(null);
  const [state, setState] = useState<"" | "looking" | "failed">("");
  /** The place picked from the list, while the pin is still on it */
  const [picked, setPicked] = useState<{ name: string; at: LatLng } | null>(null);
  const [said, setSaid] = useState<{ at: LatLng; name: string | null } | null>(null);

  // The next stop, on the same map
  const now = useRef(id);
  useEffect(() => {
    if (now.current === id) return;
    now.current = id;
    const next = opensAt(start, near);
    setFrom(next.at);
    setAt(next.at);
    setTo({ key: id, ...next });
    setQuery("");
    setFound(null);
    setPicked(null);
    setSaid(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const own = start ? "" : mapsName({ place: title });
  const words = query.trim();
  const spot = parseLatLng(words) ?? readMapLink(words)?.coords ?? null;
  const short = !!readMapLink(words)?.short;
  const asked = words ? (spot || short ? "" : (readMapLink(words)?.name ?? words)) : picked ? "" : own;
  useEffect(() => {
    setState("");
    if (asked.length < 3) return setFound(null);
    if (!online) return;
    const ctrl = new AbortController();
    const timer = setTimeout(
      () => {
        setState("looking");
        searchPlaces(asked, near ?? from, ctrl.signal).then(
          (hits) => {
            setFound({ q: asked, hits });
            setState("");
          },
          () => !ctrl.signal.aborted && setState("failed"),
        );
      },
      words ? TYPING_MS : 0,
    );
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, online, id]);

  function go(place: LatLng, name: string) {
    setPicked(name ? { name, at: place } : null);
    setTo({ key: `${Date.now()}`, at: place, zoom: CLOSE });
    setQuery("");
    setFound(null);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }
  const spotKey = spot ? `${spot.lat},${spot.lng}` : "";
  useEffect(() => {
    if (spot) go(spot, "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotKey]);

  const moved = haversineKm(at, from) > STILL_KM;
  const onPlace = picked && haversineKm(picked.at, at) < 0.03 ? picked.name : null;
  // What stands at the pin, once the map is still
  useEffect(() => {
    if (!online || !moved || onPlace) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      findPinName(at, ctrl.signal).then(
        (name) => setSaid({ at, name }),
        () => undefined,
      );
    }, NAME_MS);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [at, moved, onPlace, online]);
  const here = onPlace ?? (said && haversineKm(said.at, at) < 0.03 ? said.name : null) ?? nearKnown(at, unit);

  const extras: MapExtras = { marks: others.map((o, i) => ({ id: `other-${i}`, kind: "other", coords: o.coords, name: o.name, label: o.name })) };
  // The first offers make way once the map is moved by hand
  const list = found && found.q === asked && (words || !moved) ? found.hits.slice(0, words ? 5 : 3) : [];
  const nothing = !!words && !!found && found.q === asked && !found.hits.length;

  return (
    <FullScreen
      title={title}
      sub={step ? `Stop ${step.n} of ${step.of} without a pin` : start ? "Move the pin" : "Place the pin"}
      icon="x"
      closeLabel={step ? "Stop placing pins" : "Close without saving"}
      onClose={onClose}
      top={
        <div className="relative z-20 shrink-0 bg-warmbg border-b border-line px-4 py-2.5">
          <label className="om-find">
            <Icon name="search" className="w-5 h-5 shrink-0 text-muted" strokeWidth={2} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} type="text" enterKeyHint="search" autoComplete="off" placeholder="Name, address or coordinates" aria-label={`Find ${title} on the map`} />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear" className="w-11 h-11 -mr-2 grid place-items-center text-muted">
                <Icon name="x" className="w-5 h-5" strokeWidth={2} />
              </button>
            )}
          </label>
          {(list.length > 0 || nothing || (state && (words || !moved)) || short || (!online && words && !spot)) && (
            <div className="om-hits" role="region" aria-label="Places found" aria-live="polite">
              {list.length > 0 && !words && <p className="px-3.5 pt-2.5 t-label text-muted">Is it one of these?</p>}
              {list.map((h, i) => (
                <button key={i} type="button" onClick={() => go(h.coords, h.label)}>
                  <Icon name="pin" className="w-5 h-5 shrink-0 text-muted" strokeWidth={1.9} />
                  <span className="min-w-0 flex-1">
                    <b>{h.label}</b>
                    <small>{h.detail}</small>
                  </span>
                  {near && <small className="shrink-0">{fmtKm(haversineKm(near, h.coords), false, unit)}</small>}
                </button>
              ))}
              {short ? (
                <p>A short link holds no place. Open it in your maps app and copy the name or the coordinates.</p>
              ) : !online && words && !spot ? (
                <p>No signal, so names can&apos;t be looked up. Coordinates work, like 18.92, 72.83.</p>
              ) : state === "looking" && !list.length ? (
                <p>Looking…</p>
              ) : state === "failed" ? (
                <p>The place search isn&apos;t answering. Move the map instead, or type coordinates, like 18.92, 72.83.</p>
              ) : (
                nothing && <p>Nothing found. Try a town close by, then move the map.</p>
              )}
            </div>
          )}
        </div>
      }
      footer={
        <div className="px-4 pt-3 pb-3 space-y-3">
          <div aria-live="polite">
            {moved || start ? (
              <>
                <p className="t-body font-bold text-ink [overflow-wrap:anywhere]">{here ?? "Your spot"}</p>
                <p className="t-label text-muted tabular-nums">
                  {at.lat.toFixed(5)}, {at.lng.toFixed(5)}
                </p>
              </>
            ) : (
              <p className="t-body text-ink">Move the map until the pin is on {what}, or tap the spot.</p>
            )}
          </div>
          <div className="flex gap-2.5">
            {onSkip && (
              <Button variant="secondary" size="lg" className="flex-1" onClick={onSkip}>
                Skip
              </Button>
            )}
            <Button variant="primary" size="lg" className="flex-[2]" disabled={!moved} onClick={() => onPick(roundPin(at))}>
              Use this spot
            </Button>
          </div>
        </div>
      }
    >
      <RouteMap days={NO_DAYS} focus={null} selected={null} onSelect={() => undefined} unit={unit} tripId={tripId} extras={extras} aim={{ start: opens.at, zoom: opens.zoom, to, onAim: setAt }} />
      <span data-map-over className="om-aim" aria-hidden>
        <svg viewBox="0 0 48 48" width="48" height="48">
          <path d="M24 46C24 46 9 30.5 9 19a15 15 0 0 1 30 0c0 11.5-15 27-15 27z" fill="#14213d" stroke="#fff" strokeWidth="2.5" />
          <circle cx="24" cy="19" r="5.5" fill="#dca63c" />
        </svg>
      </span>
    </FullScreen>
  );
}
