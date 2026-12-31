"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import type { Map as MLMap } from "maplibre-gl";
import { useOnline } from "@/lib/hooks";
import { besideTools, fit, isClear, kmPerPx, numberRoom, toolsInPairs, zoomAt, type Insets } from "@/lib/mapCamera";
import type { MapExtras } from "@/lib/mapExtras";
import { buildMarkers, scaleBar, unwrapDays, type Box, type MapDay } from "@/lib/mapMarkers";
import { MAP_SOURCE } from "@/lib/mapStyle";
import { textScale } from "@/lib/textSize";
import { nearLng } from "@/lib/travel";
import { useSavedMap } from "@/lib/tripPack/useSavedMap";
import type { LatLng } from "@/lib/types";
import type { DistanceUnit } from "@/lib/units";
import { Icon, type IconName } from "../ui/Icon";
import { addSign, askAgain, loadMapLibre, startMap, styleFor, useDark } from "./map/core";
import { Marks } from "./map/Marks";
import { Sketch } from "./map/Sketch";
import { Stage } from "./map/stage";
import "./map/map.css";
import { WAYS, drawWays, waysOf, type Way } from "./map/ways";

export type { MapDay } from "@/lib/mapMarkers";

/** Not closer than this when the map is brought to a day by itself: a street or two round one stop */
const NEAR_ZOOM = 16;
/** Round the marks, so their pictures and names are inside the map too */
const ROOM = { top: 40, side: 34, bottom: 52 };
/** Pieces of the map that did not come are asked for again after this long */
const AGAIN_MS = 20_000;

export interface MapTool {
  icon: IconName;
  label: string;
  onClick: () => void;
  on?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/** A pin stands still in the middle and the map moves under it (PinDrop) */
export interface Aim {
  /** Where the map opens */
  start: LatLng;
  zoom: number;
  /** Go there: once for each new key */
  to?: { key: string; at: LatLng; zoom: number } | null;
  /** The place under the pin, each time the map comes to rest */
  onAim: (at: LatLng) => void;
}

export interface RouteMapProps {
  days: MapDay[];
  /** The picked day: its stops are numbered and named, the other days faint. Null: the whole trip. */
  focus: number | null;
  /** The stop whose card is open: its mark is ringed */
  selected: string | null;
  /** It was tapped just now: the map brings it into view (a stop that stands on the card by itself does not move the map) */
  tapped?: boolean;
  /** A mark was tapped (its stop and day), or the map itself (null) */
  onSelect: (stopId: string | null, day?: number) => void;
  /** km or miles on the distance scale */
  unit: DistanceUnit;
  /** With it, the map draws from the trip pack's saved map file when the online map can't be had */
  tripId?: string;
  /** What to show on top of the route: my dot, the meeting point, places near a stop, people (lib/mapExtras.ts) */
  extras?: MapExtras;
  /** A numbered place near a stop was tapped */
  onMark?: (id: string) => void;
  /** Round buttons of the screen the map is on, over and under the zoom buttons */
  above?: MapTool[];
  below?: MapTool[];
  /** How much of the map's foot a card covers (px) */
  bottom?: number;
  /** Shown instead of the map when nothing has a place yet */
  empty?: ReactNode;
  aim?: Aim;
}

/** How the real map is doing */
type Live = "waiting" | "on" | "gone";

/**
 * The trip's map. It fills the box it is put in. The route is there at once, drawn from the saved stops; the real map
 * comes in under it when it has loaded, and what stands on the map is the same in both (map/Marks.tsx).
 */
export function RouteMap({ days: given, focus, selected, tapped = false, onSelect, unit, tripId, extras, onMark, above = [], below = [], bottom = 0, empty, aim }: RouteMapProps) {
  const online = useOnline();
  const dark = useDark();
  const days = useMemo(() => unwrapDays(given), [given]);
  const { pins, dots, stops } = useMemo(() => buildMarkers(days, focus), [days, focus]);
  const saved = useSavedMap(tripId);
  /** Pieces of the online map are missing on the screen */
  const [gaps, setGaps] = useState(false);
  /** The online map let us down while the trip's own map is on this phone: that one, until the signal comes back */
  const [netBad, setNetBad] = useState(false);
  const pack = saved && (!online || netBad) ? saved : null;
  useEffect(() => setNetBad(false), [online]);
  const [live, setLive] = useState<Live>("waiting");
  const [attempt, setAttempt] = useState(0);
  /** Moved or zoomed by hand since it was last brought to a view */
  const [moved, setMoved] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const box = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const [holder, setHolder] = useState<HTMLElement | null>(null);
  const map = useRef<MLMap | null>(null);
  const [started, setStarted] = useState<MLMap | null>(null);
  const failed = useRef(new Map<string, { z: number; x: number; y: number }>());
  const now = useRef({ tap: (_: LatLng) => {}, dark, saved, ways: [] as Way[], styled: false });
  Object.assign(now.current, { dark, saved });

  // What the map is about: the picked day, else everything
  const spots = useMemo<LatLng[]>(() => {
    const day = focus === null ? undefined : days.find((d) => d.day === focus && d.points.length);
    return (day ? [day] : days).flatMap((d) => [...d.points.map((p) => p.coords), ...(d.night && !day ? [d.night.coords] : [])]);
  }, [days, focus]);
  const lines = useMemo<LatLng[]>(() => {
    const day = focus === null ? undefined : days.find((d) => d.day === focus && d.points.length);
    return (day ? [day] : days).flatMap((d) => (d.legs ?? []).flatMap((l) => l.line));
  }, [days, focus]);
  const markSpots = extras?.marks;
  const about = useMemo(() => (spots.length ? spots : (markSpots ?? []).map((m) => m.coords)), [spots, markSpots]);
  const has = about.length > 0 || !!extras?.me || !!aim;

  /** The phone's text size, which the stops' numbers grow with */
  const [tz] = useState(textScale);
  const [stage] = useState(() => {
    if (aim) return new Stage({ center: aim.start, zoom: aim.zoom });
    const start = fit(about.length ? about : [{ lat: 20, lng: 15 }], { w: 360, h: 430 }, { top: ROOM.top + numberRoom(tz).up, right: besideTools(false, tz), bottom: 150, left: ROOM.side }, about.length ? NEAR_ZOOM : 1);
    return new Stage(start ?? { center: { lat: 20, lng: 15 }, zoom: 1 });
  });
  stage.side = aim ? aim.start.lng : about.length ? (Math.min(...about.map((c) => c.lng)) + Math.max(...about.map((c) => c.lng))) / 2 : stage.side;

  // A tap on the map itself puts the open card away; while a pin is placed it brings that spot under the pin
  now.current.tap = (at) => (aim ? stage.go({ center: at, zoom: stage.cam.zoom }, 300) : onSelect(null));

  /** The buttons, the scale and the card, where they are on the map */
  const blocked = useCallback((): Box[] => {
    const frame = box.current?.getBoundingClientRect();
    if (!frame) return [];
    const over = [...((box.current?.closest(".om-host") ?? box.current?.parentElement)?.querySelectorAll("[data-map-over]") ?? [])].map((el) => el.getBoundingClientRect());
    return over.filter((r) => r.width && r.height).map((r) => ({ x: r.left - frame.left - 3, y: r.top - frame.top - 3, w: r.width + 6, h: r.height + 6 }));
  }, []);
  /** The map did not come: a line at the top of it says so and stays there */
  const trouble = !pack && !aim && (live === "gone" || gaps || (!online && live !== "on"));
  const pairs = toolsInPairs(above.length + 2 + below.length, size.h - bottom);
  const over = useRef({ foot: bottom, head: 0, side: besideTools(false, tz) });
  over.current = { foot: bottom, head: trouble ? 38 : 0, side: besideTools(pairs, tz) };
  const insets = useCallback((foot = over.current.foot): Insets => ({ top: ROOM.top + numberRoom(tz).up + over.current.head, right: over.current.side, bottom: foot + ROOM.bottom, left: ROOM.side }), [tz]);

  // The size of the box, kept up to date (full screen, a card that comes and goes, the phone turned)
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const read = () => {
      const { width: w, height: h } = node.getBoundingClientRect();
      if (!w || !h) return;
      stage.size = { w, h };
      setSize((s) => (Math.abs(s.w - w) < 1 && Math.abs(s.h - h) < 1 ? s : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [stage, has]);

  // The real map, under the marks once it has something to show
  useEffect(() => {
    if (!has) return;
    let gone = false;
    let got = false;
    let pieces = false;
    let mine: MLMap | null = null;
    setLive("waiting");
    setGaps(false);
    failed.current.clear();
    (async () => {
      try {
        const ml = await loadMapLibre();
        if (gone || !glass.current) return;
        const m = startMap(ml, glass.current, { saved: null, dark: now.current.dark, camera: stage.cam });
        mine = map.current = m;
        now.current.styled = false;
        // With every look, the first one too: the road signs' plate and the route's lines go on again
        m.on("style.load", () => {
          now.current.styled = true;
          addSign(m, now.current.dark);
          drawWays(m, now.current.ways, now.current.dark);
        });
        const show = () => {
          if (gone || got || !m.loaded()) return;
          got = true;
          // It takes over where the drawn route is
          stage.stop();
          m.jumpTo({ center: [stage.cam.center.lng, stage.cam.center.lat], zoom: stage.cam.zoom });
          stage.map = m;
          setHolder(m.getCanvasContainer());
          setLive("on");
        };
        m.on("move", () => stage.map === m && stage.follow({ center: { lat: m.getCenter().lat, lng: m.getCenter().lng }, zoom: m.getZoom() }));
        m.on("moveend", () => stage.map === m && stage.settle());
        m.on("movestart", (e) => stage.map === m && (e as { originalEvent?: unknown }).originalEvent && setMoved(true));
        m.on("click", (e) => !(e.originalEvent.target as Element | null)?.closest?.("[data-m],[data-tap]") && now.current.tap({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
        m.on("sourcedata", (e) => {
          const tile = (e as { tile?: { hasData?: () => boolean } }).tile;
          if (e.sourceId !== WAYS && tile?.hasData?.()) pieces = true;
        });
        // One piece that did not come is a gap, not the end of the map: it is asked for again
        m.on("error", (e) => {
          const at = (e as { tile?: { tileID?: { canonical: { z: number; x: number; y: number } } } }).tile?.tileID?.canonical;
          if (!at) return;
          failed.current.set(`${at.z}/${at.x}/${at.y}`, { z: at.z, x: at.x, y: at.y });
          setGaps(true);
          if (now.current.saved && navigator.onLine) setNetBad(true);
        });
        m.on("idle", () => {
          if (pieces) show();
          if (!failed.current.size) setGaps(false);
        });
        setStarted(m);
      } catch {
        if (!gone) setLive("gone");
      }
    })();
    return () => {
      gone = true;
      stage.map = null;
      map.current = null;
      setHolder(null);
      setStarted(null);
      mine?.remove();
    };
  }, [has, attempt, stage]);

  // Its look: by day or in the dark, the online map or the trip's saved one
  const look = useRef<string>("");
  const ways = useMemo(() => waysOf(days, focus), [days, focus]);
  now.current.ways = ways;
  useEffect(() => {
    if (!started) return void (look.current = "");
    const want = `${pack ? "pack" : "net"}|${dark}`;
    const first = !look.current;
    if (look.current !== want) {
      look.current = want;
      if (first && !pack) return;
      failed.current.clear();
      now.current.styled = false;
      void loadMapLibre().then((ml) => map.current === started && started.setStyle(styleFor(ml, pack, dark), { diff: false }));
    }
  }, [started, dark, pack]);
  useEffect(() => {
    if (started && now.current.styled) drawWays(started, ways, now.current.dark);
  }, [started, ways]);

  // The missing pieces again: at once when the signal is back, then every little while
  useEffect(() => {
    if (!started || !gaps || !online) return;
    askAgain(started, failed.current);
    const t = setInterval(() => askAgain(started, failed.current), AGAIN_MS);
    return () => clearInterval(t);
  }, [started, gaps, online]);

  // Until it is on show the real map loads what the drawn route is looking at
  const followDrawn = useCallback(() => {
    if (stage.map || !map.current) return;
    map.current.jumpTo({ center: [stage.cam.center.lng, stage.cam.center.lat], zoom: stage.cam.zoom });
  }, [stage]);

  // The whole route in view: once per view (a day picked), never because a road arrived or the plan was saved while the
  // person looks somewhere else
  const whole = useCallback(
    (ms = 500) => {
      const to = fit([...about, ...(spots.length ? lines : [])], stage.size, insets(), NEAR_ZOOM);
      if (to) stage.go(to, ms);
      setMoved(false);
    },
    [about, lines, spots, stage, insets],
  );
  const fitted = useRef({ view: "", spots: "", w: 0, h: 0, over: "", at: 0 });
  const opened = useRef(0);
  const view = extras?.view ?? null;
  const viewKey = view?.points.length ? view.key : null;
  useEffect(() => {
    if (!size.w || !about.length || aim) return;
    const was = fitted.current;
    // A tapped stop's card comes and goes over the view as it is
    const covered = `${bottom}|${trouble}`;
    const now = { over: tapped ? was.over : covered, at: performance.now(), view: `${focus}`, spots: about.map((c) => `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`).join("|"), w: size.w, h: size.h };
    fitted.current = now;
    if (!was.view) opened.current = now.at;
    if (viewKey && was.view === now.view) return;
    if (was.view !== now.view) return whole(was.view ? 500 : 0);
    if (moved) return;
    if (was.spots !== now.spots) whole(500);
    else if (was.w !== now.w || was.h !== now.h) whole(0);
    // The day's card is measured just after the day was picked: the glide goes on to where the stops clear it
    else if (was.over !== now.over) whole(opened.current && now.at - opened.current < 1200 ? 0 : 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, focus, about, viewKey, bottom, trouble, tapped]);

  // Somewhere a button of the page sends the map, and back again when that is over. Near a stop the places come one
  // after the other, each with a view of its own: the way back is to where the map was before the first of them.
  const came = useRef<{ cam: typeof stage.cam; moved: boolean } | null>(null);
  useEffect(() => {
    if (!stage.size.w) return;
    if (came.current && !view?.back) {
      const { cam, moved: was } = came.current;
      came.current = null;
      stage.go(cam, 400);
      setMoved(was);
      return;
    }
    if (!view || !viewKey) return;
    if (view.back) came.current ??= { cam: stage.cam, moved };
    const to = fit(view.points, stage.size, insets(view.bottom), NEAR_ZOOM);
    if (to) stage.go(to);
    setMoved(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey, stage, size.w > 0]);

  const to = aim?.to ?? null;
  useEffect(() => {
    if (to) stage.go({ center: to.at, zoom: to.zoom }, 600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to?.key, stage]);

  // The stop somebody tapped comes out from under the card and the buttons
  useEffect(() => {
    if (!tapped || !selected || !stage.size.w) return;
    const at = [...stops.map((s) => ({ ids: s.ids, c: s.coords })), ...pins.map((p) => ({ ids: [p.id], c: p.coords })), ...dots.map((d) => ({ ids: [d.id], c: d.coords }))].find((m) => m.ids.includes(selected))?.c;
    if (!at) return;
    const room = { top: 34 + numberRoom(tz).up, right: 34, bottom: bottom + 40, left: 34 };
    if (isClear(stage.at(at), stage.size, room, blocked())) return;
    // To the middle of the part that is free
    const c = fit([at], stage.size, insets(), stage.cam.zoom);
    if (c) stage.go(c, 350);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, tapped, bottom]);

  // What lies over the map moved: the names are laid out again once it stands there, and once the app's font is in
  useEffect(() => {
    const t = requestAnimationFrame(() => stage.settle());
    return () => cancelAnimationFrame(t);
  }, [stage, bottom, trouble, moved, live]);
  useEffect(() => {
    let on = true;
    void document.fonts?.ready.then(() => on && stage.settle());
    return () => {
      on = false;
    };
  }, [stage]);

  // The finger on the height graph may point outside the map
  const finger = extras?.scrub ?? null;
  useEffect(() => {
    if (finger && !isClear(stage.at(finger), stage.size, { top: 8, right: 8, bottom: bottom + 8, left: 8 })) stage.go({ ...stage.cam, center: { lat: finger.lat, lng: nearLng(finger.lng, stage.side) } }, 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finger]);

  const bar = useRef<HTMLDivElement>(null);
  const aimed = useRef("");
  const onAim = useRef(aim?.onAim);
  onAim.current = aim?.onAim;
  const onRest = useCallback(() => {
    followDrawn();
    const { lat, lng } = stage.cam.center;
    const at = `${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (onAim.current && at !== aimed.current) {
      aimed.current = at;
      // Not in the middle of drawing
      queueMicrotask(() => onAim.current?.({ lat, lng: ((((lng + 180) % 360) + 360) % 360) - 180 }));
    }
    const s = scaleBar(kmPerPx(stage.cam), 84, unit);
    const node = bar.current;
    if (!node) return;
    node.hidden = !s;
    if (!s) return;
    node.style.setProperty("--w", `${Math.round(s.px)}px`);
    node.firstElementChild!.textContent = s.label;
    node.setAttribute("aria-label", `Scale: this line is ${s.label}`);
  }, [stage, unit, followDrawn]);

  if (!has) return <div className="om-none">{empty ?? <p className="t-label text-ink">Nothing on the map yet</p>}</div>;

  const zoom = (by: number) => {
    setMoved(true);
    stage.go(zoomAt(stage.cam, by, { x: stage.size.w / 2, y: (stage.size.h - bottom) / 2 }, stage.size), 250);
  };
  const tool = (t: MapTool) => (
    <button key={t.label} ref={t.ref} type="button" onClick={t.onClick} aria-label={t.label} title={t.label} aria-pressed={t.on} className="om-tool">
      <Icon name={t.icon} strokeWidth={2} />
    </button>
  );
  const marks = (
    <Marks
      stage={stage}
      days={days}
      pins={pins}
      dots={dots}
      stops={stops}
      focus={focus}
      selected={selected}
      extras={extras}
      insets={insets}
      blocked={blocked}
      onSelect={onSelect}
      onMark={onMark}
      onSpread={() => setMoved(true)}
      onRest={onRest}
      around={`${bottom}|${trouble}|${moved}`}
    />
  );
  const again = () => {
    if (live === "gone") setAttempt((n) => n + 1);
    else if (started) askAgain(started, failed.current);
  };
  const say = pack
    ? live === "on" && { text: "Saved map, no signal needed" }
    : live === "gone"
      ? { text: "The map can't be shown now", again: true }
      : !online
        ? { text: live === "on" ? (gaps ? "No signal. The rest of the map comes later" : "") : "No signal. This is your route" }
        : gaps
          ? { text: "Part of the map did not load", again: true }
          : live === "waiting" && { text: "Loading the map" };

  const zooms = [tool({ icon: "plus", label: "Zoom in", onClick: () => zoom(1) }), tool({ icon: "minus", label: "Zoom out", onClick: () => zoom(-1) })];

  return (
    <div ref={box} className="om">
      <div ref={glass} className="om-glass" data-on={live === "on" || undefined} />
      {live === "on" && holder ? (
        createPortal(marks, holder)
      ) : (
        <Sketch stage={stage} days={days} focus={focus} onUser={() => setMoved(true)} onTap={(p) => now.current.tap(stage.where(p))}>
          {marks}
        </Sketch>
      )}
      <div className="om-top" data-pairs={pairs || undefined}>
        {moved && !aim && (spots.length > 0 || !!about.length) && (
          <button type="button" data-map-over className="om-pill" onClick={() => whole()}>
            {focus === null || !stops.length ? "Whole route" : "Whole day"}
          </button>
        )}
        {say && say.text && (
          <p data-map-over role="status" className="om-say">
            {say.text}
            {"again" in say && say.again && (
              <button type="button" onClick={again}>
                Try again
              </button>
            )}
          </p>
        )}
      </div>
      {/* Two by two, the zoom buttons are still one over the other */}
      <div className="om-tools" data-pairs={pairs || undefined} data-map-over>
        {pairs ? [...zooms, ...above.map(tool), ...below.map(tool)] : [...above.map(tool), ...zooms, ...below.map(tool)]}
      </div>
      <div className="om-foot" style={{ bottom }}>
        <div ref={bar} data-map-over role="img" className="om-scale">
          <span />
        </div>
        <Credit pack={!!pack} />
      </div>
    </div>
  );
}

/** Whose map it is. The short form is always in sight, a tap gives the rest. */
function Credit({ pack }: { pack: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <span data-map-over className="om-credit">
      {open ? (
        <>
          Map data ©{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            OpenStreetMap
          </a>
          {!pack && (
            <>
              ,{" "}
              <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">
                OpenMapTiles
              </a>
              ,{" "}
              <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">
                OpenFreeMap
              </a>
            </>
          )}
        </>
      ) : (
        <button type="button" onClick={() => setOpen(true)} aria-label="Map data by OpenStreetMap. Show all credits">
          © OpenStreetMap
        </button>
      )}
    </span>
  );
}
