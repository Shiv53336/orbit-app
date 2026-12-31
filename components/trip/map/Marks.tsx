"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { fit, world, type Insets } from "@/lib/mapCamera";
import type { MapExtras, MapMark } from "@/lib/mapExtras";
import { groupMarks, middleOf, numberBox, numbersLabel, placeNames, type Box, type DayStop, type MapDay, type Pin, type StopDot } from "@/lib/mapMarkers";
import { textScale } from "@/lib/textSize";
import type { LatLng } from "@/lib/types";
import { cn } from "../../ui/cn";
import type { Stage, Standing } from "./stage";

/** Half the size of each kind of mark (globals.css .om-*) */
const R = { stop: 26, night: 24, dot: 17, plain: 15, small: 7 } as const;
/** The chosen mark is this much bigger */
const GROWN = 1.14;
/** Marks still on each other at this zoom are one spot: a tap goes through them instead of zooming in */
const NEAREST = 18;

interface M {
  key: string;
  kind: "stop" | "night" | "dot" | "dim";
  coords: LatLng;
  r: number;
  ids: string[];
  nums: number[];
  day: number;
  name: string;
  /** For screen readers: the whole of what the mark says */
  say: string;
  color: string;
  art?: string;
  done?: boolean;
  check?: boolean;
}

const stopMark = (s: DayStop): M => ({ key: `s-${s.ids[0]}`, kind: "stop", coords: s.coords, r: s.art ? R.stop : R.plain, ids: s.ids, nums: s.nums, day: s.day, name: s.name, say: `Stop ${s.nums.join(" and ")}: ${s.name}${s.done ? ", done" : ""}${s.check ? ", check this pin" : ""}`, color: s.color, art: s.art, done: s.done, check: s.check });
const nightMark = (p: Pin, dim: boolean): M => ({ key: `n-${p.id}`, kind: dim ? "dim" : "night", coords: p.coords, r: dim ? R.small : p.art ? R.night : R.plain, ids: [p.id], nums: p.days, day: p.days[0], name: p.name, say: `Day ${p.label.replace("·", " and ").replace("–", " to ")}, ${p.name}`, color: p.color, art: p.art, done: p.done });
const dotMark = (d: StopDot, dim: boolean): M => ({ key: `d-${d.id}`, kind: dim ? "dim" : "dot", coords: d.coords, r: dim || !d.art ? R.small : R.dot, ids: [d.id], nums: [], day: d.day, name: d.name, say: `Day ${d.day}: ${d.name}`, color: d.color, art: d.art, done: d.done });

const FLAG = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 21V4" /><path d="M6 4.5h11.5l-2.5 4 2.5 4H6" /></svg>;
const BUS = <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="4" y="4" width="16" height="13" rx="2.5" /><path d="M4 11h16M8 17v2.5M16 17v2.5" /></svg>;

export interface MarksProps {
  stage: Stage;
  days: MapDay[];
  pins: Pin[];
  dots: StopDot[];
  stops: DayStop[];
  focus: number | null;
  /** The stop whose card is open */
  selected: string | null;
  extras?: MapExtras;
  /** What the buttons, the scale and the card leave free */
  insets: () => Insets;
  /** Where buttons, the scale and the card are, on the map */
  blocked: () => Box[];
  onSelect: (stopId: string, day: number) => void;
  /** A numbered place near a stop was tapped */
  onMark?: (id: string) => void;
  /** The map moves to show marks that lay on each other */
  onSpread: () => void;
  /** After each time the marks were laid out (the scale follows) */
  onRest?: () => void;
  /** Changes when a card, a button or a line of words comes or goes over the map: the names make room */
  around?: string;
}

/**
 * Everything that stands on the map: the stops with their pictures and numbers, their names, the km on the lines, the
 * meeting point, people and my own dot. Marks that would lie on each other become one with all their numbers; a tap
 * brings them apart. A name stands where there is room for it and is never laid over another.
 */
export function Marks({ stage, days, pins, dots, stops, focus, selected, extras, insets, blocked, onSelect, onMark, onSpread, onRest, around }: MarksProps) {
  const layer = useRef<HTMLDivElement>(null);
  const marks = useMemo<M[]>(() => {
    const picked = focus !== null && stops.length > 0;
    return [...stops.map(stopMark), ...pins.map((p) => nightMark(p, picked)), ...dots.map((d) => dotMark(d, picked))];
  }, [pins, dots, stops, focus]);
  /** The km of the picked day, on its lines */
  const kms = useMemo(() => (focus === null ? [] : (days.find((d) => d.day === focus)?.legs ?? []).filter((l) => l.far && l.line.length > 1)), [days, focus]);
  const others = extras?.marks ?? [];
  const me = extras?.me ?? null;
  /** For each mark, the ones it stands for as it is on the screen now */
  const holds = useRef<number[][]>([]);

  const layout = () => {
    const root = layer.current;
    if (!root || !stage.size.w) return;
    const find = <T extends HTMLElement>(what: string) => [...root.querySelectorAll<T>(`[data-${what}]`)];
    const [els, nameEls, kmEls, otherEls, otherNames] = [find("m"), find("n"), find("k"), find("o"), find("on")];
    const standing: Standing[] = [];
    const isOn = (m: M) => !!selected && m.ids.includes(selected);

    // Which marks are shown, most important first: the chosen one, then in the order of the plan
    const spots = marks.map((m) => stage.at(m.coords));
    const order = marks.map((_, i) => i).filter((i) => marks[i].kind !== "dim").sort((a, b) => Number(isOn(marks[b])) - Number(isOn(marks[a])));
    const reps = groupMarks(order.map((i) => ({ ...spots[i], r: marks[i].r * (isOn(marks[i]) ? GROWN : 1) })));
    const held: number[][] = marks.map(() => []);
    order.forEach((i, at) => held[order[reps[at]]].push(i));
    const shown = order.filter((i) => held[i].length);
    // The other days' marks stay away from the picked day's
    marks.forEach((m, i) => {
      if (m.kind === "dim" && !shown.some((j) => marks[j].kind !== "dim" && Math.hypot(spots[j].x - spots[i].x, spots[j].y - spots[i].y) < marks[j].r + m.r)) {
        held[i].push(i);
        shown.push(i);
      }
    });
    holds.current = held;
    marks.forEach((m, i) => {
      const el = els[i];
      const on = held[i].length > 0;
      el.classList.toggle("om-in", !on);
      el.tabIndex = on ? 0 : -1;
      standing.push({ el, at: world(m.coords), dx: 0, dy: 0 });
      const same = held[i].filter((j) => marks[j].kind === m.kind);
      const nums = same.flatMap((j) => marks[j].nums);
      const num = el.querySelector<HTMLElement>(".om-num");
      if (num) num.textContent = numbersLabel(nums);
      el.setAttribute("aria-label", same.length > 1 ? `${m.kind === "stop" ? "Stops" : "Days"} ${[...new Set(nums)].sort((a, b) => a - b).join(", ")} close together. Tap to see them apart` : m.say);
      el.classList.toggle("om-many", same.length > 1);
    });

    // My dot, the meeting point, people, places near a stop: always shown, with a name that keeps clear like the others
    const block = [...blocked()];
    const extraSpots = [...others.map((o) => ({ coords: o.coords, r: o.rough || o.kind === "other" ? 5 : o.kind === "near" ? 13 : 17 })), ...(me ? [{ coords: me.coords, r: me.rough ? 4 : 9 }] : [])];
    otherEls.forEach((el, i) => standing.push({ el, at: world(extraSpots[i].coords), dx: 0, dy: 0 }));
    root.querySelectorAll<HTMLElement>("[data-area]").forEach((el) => {
      const [lat, lng, metres] = el.dataset.area!.split(",").map(Number);
      standing.push({ el, at: world({ lat, lng }), dx: 0, dy: 0, metres, lat });
    });
    const finger = root.querySelector<HTMLElement>("[data-scrub]");
    if (finger && extras?.scrub) standing.push({ el: finger, at: world(extras.scrub), dx: 0, dy: 0 });

    // Names: of the extras first, then the stops or nights, then the small ones once the map is near enough
    const size = (el: HTMLElement | undefined) => (el ? { w: Math.ceil(el.offsetWidth), h: Math.ceil(el.offsetHeight) } : { w: 0, h: 0 });
    // At the usual text size a number keeps to its picture's corner, and a name beside it only touches it
    const tz = textScale();
    const numOf = (i: number) => {
      const el = tz > 1 && els[i].classList.contains("om-art") ? els[i].querySelector<HTMLElement>(".om-num") : null;
      return el ? numberBox({ ...spots[i], r: marks[i].r }, el.offsetWidth, el.offsetHeight, tz, isOn(marks[i]) ? GROWN : 1) : undefined;
    };
    const major = shown.filter((i) => marks[i].kind !== "dim");
    const named = [
      ...extraSpots.map((o, i) => ({ el: otherNames.find((n) => n.dataset.on === String(i)), coords: o.coords, r: o.r, show: true, num: undefined })),
      ...major.map((i) => ({ el: nameEls.find((n) => n.dataset.n === String(i)), coords: marks[i].coords, r: marks[i].r * (isOn(marks[i]) ? GROWN : 1), show: marks[i].kind !== "dot" || stage.cam.zoom >= 9.5, num: numOf(i) })),
    ];
    const boxes = placeNames(named.map((n) => ({ ...stage.at(n.coords), r: n.r + 2, num: n.num, ...(n.show ? size(n.el) : { w: 0, h: 0 }) })), stage.size, block);
    [...nameEls, ...otherNames].forEach((el) => el.classList.add("om-off"));
    named.forEach((n, i) => {
      const box = boxes[i];
      if (!n.el || !box) return;
      const p = stage.at(n.coords);
      n.el.classList.remove("om-off");
      standing.push({ el: n.el, at: world(n.coords), dx: box.x - p.x, dy: box.y - p.y });
    });

    // The km of each leg, half way along it, when the leg is long enough on the screen and nothing is there yet
    const taken = [...block, ...boxes.filter((b): b is Box => !!b), ...major.map((i) => ({ x: spots[i].x - marks[i].r, y: spots[i].y - marks[i].r, w: marks[i].r * 2, h: marks[i].r * 2 })), ...extraSpots.map((o) => ({ ...stage.at(o.coords), r: o.r })).map((o) => ({ x: o.x - o.r, y: o.y - o.r, w: o.r * 2, h: o.r * 2 }))];
    kmEls.forEach((el, i) => {
      el.classList.add("om-off");
      const line = kms[i].line;
      // A road has hundreds of points: every few of them say where it runs
      const step = Math.max(1, Math.floor(line.length / 60));
      const run = line.filter((_, j) => j % step === 0 || j === line.length - 1);
      const mid = middleOf(run.map((c) => stage.at(c)));
      const { w, h } = size(el);
      if (!mid || mid.length < w + 24) return;
      const box = { x: mid.x - w / 2, y: mid.y - h / 2, w, h };
      if (box.x < 2 || box.y < 2 || box.x + w > stage.size.w - 2 || box.y + h > stage.size.h - 2 || taken.some((b) => box.x < b.x + b.w && box.x + w > b.x && box.y < b.y + b.h && box.y + h > b.y)) return;
      taken.push(box);
      el.classList.remove("om-off");
      standing.push({ el, at: world(stage.where(mid)), dx: -w / 2, dy: -h / 2 });
    });
    stage.standing = standing;
    stage.put();
    onRest?.();
  };

  useLayoutEffect(() => {
    stage.rest = layout;
    layout();
  });

  function tap(i: number) {
    const m = marks[i];
    const same = (holds.current[i] ?? []).filter((j) => marks[j].kind === m.kind);
    if (same.length > 1) {
      const spread = fit(same.map((j) => marks[j].coords), stage.size, insets(), NEAREST);
      if (spread && spread.zoom > stage.cam.zoom + 0.25 && spread.zoom < NEAREST) {
        onSpread();
        // A little wider than they need, so the ones around them are still there
        return stage.go({ ...spread, zoom: Math.max(stage.cam.zoom + 0.5, spread.zoom - 0.3) }, 450);
      }
    }
    // One spot, more than one stop: each tap shows the next one's card
    const ids = same.length > 1 ? same.flatMap((j) => marks[j].ids) : m.ids;
    const at = selected ? ids.indexOf(selected) : -1;
    const id = ids[(at + 1) % ids.length];
    onSelect(id, marks.find((x) => x.ids.includes(id))?.day ?? m.day);
  }

  const areas = [...others.filter((o) => o.area).map((o) => ({ key: o.id, c: o.coords, m: o.area!, tone: o.tone ?? "old" })), ...(me ? [{ key: "me", c: me.coords, m: me.accuracy, tone: me.current ? "me" : "old" }] : [])];
  return (
    <div ref={layer} data-around={around} className="om-layer">
      {areas.map((a) => (
        <span key={`area-${a.key}`} data-area={`${a.c.lat},${a.c.lng},${a.m}`} className={cn("om-area", `om-area-${a.tone}`)} aria-hidden />
      ))}
      {kms.map((l, i) => (
        <span key={`km-${i}`} data-k={i} className="om-km om-off">
          {l.far}
        </span>
      ))}
      {marks.map((m, i) => (
        <span key={`name-${m.key}`} data-n={i} className="om-name om-off" aria-hidden>
          {m.name}
        </span>
      ))}
      {marks.map((m, i) => (
        <button key={m.key} type="button" data-m={i} aria-pressed={m.ids.includes(selected ?? "")} className={cn("om-mark", `om-${m.kind}`, m.art && m.kind !== "dim" ? "om-art" : "om-plain", m.done && "om-done")} style={{ "--day": m.color, "--r": `${m.r}px` } as React.CSSProperties} onClick={() => tap(i)}>
          <span className="om-face">
            {m.art && m.kind !== "dim" && <img src={m.art} alt="" decoding="async" draggable={false} onError={(e) => e.currentTarget.closest(".om-mark")?.classList.replace("om-art", "om-plain")} />}
            {m.nums.length > 0 && m.kind !== "dim" && <span className="om-num" />}
            {m.check && (
              <span className="om-check" aria-hidden>
                ?
              </span>
            )}
            {m.done && m.kind === "stop" && !m.check && (
              <svg className="om-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        </button>
      ))}
      {others.map((o, i) => (
        <Other key={o.id} o={o} i={i} onTap={o.kind === "near" && onMark ? () => onMark(o.id) : undefined} />
      ))}
      {others.map((o, i) => o.name && (
        <span key={`on-${o.id}`} data-on={i} className="om-name om-off" aria-hidden>
          {o.name}
        </span>
      ))}
      {me && (
        <span data-o={others.length} role="img" aria-label={me.label} className={cn("om-other orbit-me", !me.current && "orbit-me-old")}>
          {!me.rough && <span className="orbit-me-dot" />}
        </span>
      )}
      {me?.age && (
        <span data-on={others.length} className="om-name om-off" aria-hidden>
          {me.age}
        </span>
      )}
      {extras?.scrub && <span data-scrub className="om-other orbit-scrub" aria-hidden />}
    </div>
  );
}

function Other({ o, i, onTap }: { o: MapMark; i: number; onTap?: () => void }) {
  const cls = cn("om-other orbit-mark", `orbit-mark-${o.kind}`, o.tone && `orbit-tone-${o.tone}`);
  const face = o.rough ? null : <span className="orbit-mark-dot">{o.kind === "meeting" ? FLAG : o.kind === "bus" ? BUS : o.text}</span>;
  return onTap ? (
    <button type="button" data-tap data-o={i} aria-label={o.label} className={cn(cls, "om-tap")} onClick={onTap}>
      {face}
    </button>
  ) : (
    <span data-o={i} role="img" aria-label={o.label} className={cls}>
      {face}
    </span>
  );
}
