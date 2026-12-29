"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { fmtDistance, fmtHeight, heightAt, profileStats, profileSummary, type HeightProfile, type ProfilePlace, type Units } from "@/lib/track";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { cn } from "../ui/cn";

/**
 * The height graph of a walk or a drive: height against distance, with the start and the end named,
 * the highest point marked, and a marker that follows a position along the line.
 *
 *   <HeightGraph profile={profileOfTrack(day.track)!} startName="Phakding" endName="Namche Bazaar" />
 *
 * `profile` is { d, h }: metres from the start and metres above sea level (lib/track, or a router).
 * `position` (metres from the start) puts a dot on the line, for "the group is about here".
 * `onScrub` is told where a finger, the mouse or the arrow keys are along the line (null when it
 * lets go of nothing), so a map can move a marker with it: pointAlong(points, metres) gives the spot.
 * Heights follow the device's km or miles choice (metres or feet) unless `unit` is given.
 * `color` is the line's colour (a day's colour); left out, it is the app's navy, which also follows
 * dark mode. Screen readers get the graph as a sentence, and the line as a slider.
 */
export interface HeightGraphProps {
  profile: HeightProfile;
  startName?: string;
  endName?: string;
  /** Named points along the way, so the highest point can be called by its name */
  places?: ProfilePlace[];
  unit?: Units;
  position?: number | null;
  onScrub?: (metres: number | null) => void;
  color?: string;
  className?: string;
}

const W = 1000;
const H = 300;
/** A graph never stretches less than this many metres of height over its full height: a flat walk must look flat */
const MIN_SPAN_M = 120;

export function HeightGraph({ profile, startName, endName, places, unit: unitProp, position = null, onScrub, color, className }: HeightGraphProps) {
  const deviceUnit = useDistanceUnit();
  const unit = unitProp ?? deviceUnit;
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [scrub, setScrub] = useState<number | null>(null);

  const g = useMemo(() => {
    const n = Math.min(profile.d.length, profile.h.length);
    if (n < 2) return null;
    const d0 = profile.d[0];
    const total = profile.d[n - 1] - d0;
    if (!(total > 0)) return null;
    const s = profileStats(profile);
    const pad = Math.max(0, MIN_SPAN_M - (s.high - s.low)) / 2;
    const lo = s.low - pad;
    const hi = s.high + pad;
    const x = (d: number) => ((d - d0) / total) * W;
    // 14% of the height is kept clear above the line for the highest point's label
    const y = (h: number) => H * 0.14 + (1 - (h - lo) / (hi - lo)) * H * 0.8;
    let line = "";
    for (let i = 0; i < n; i++) line += `${i ? "L" : "M"}${x(profile.d[i]).toFixed(1)} ${y(profile.h[i]).toFixed(1)}`;
    return { d0, total, s, x, y, line, area: `${line}L${W} ${H}L0 ${H}Z` };
  }, [profile]);

  if (!g) return null;
  const summary = profileSummary(profile, { unit, startName, endName, places });
  const at = (metres: number) => ({ left: `${(g.x(metres) / W) * 100}%`, top: `${(g.y(heightAt(profile, metres)) / H) * 100}%` });
  const clamp = (metres: number) => Math.max(g.d0, Math.min(g.d0 + g.total, metres));

  const move = (metres: number | null) => {
    setScrub(metres);
    onScrub?.(metres);
  };
  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || r.width <= 0) return;
    move(clamp(g.d0 + ((e.clientX - r.left) / r.width) * g.total));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const now = scrub ?? position ?? g.d0;
    const step = g.total / 50;
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp" ? now + step
      : e.key === "ArrowLeft" || e.key === "ArrowDown" ? now - step
      : e.key === "PageUp" ? now + step * 5
      : e.key === "PageDown" ? now - step * 5
      : e.key === "Home" ? g.d0
      : e.key === "End" ? g.d0 + g.total
      : null;
    if (e.key === "Escape" && scrub !== null) {
      e.stopPropagation();
      move(null);
      return;
    }
    if (next === null) return;
    e.preventDefault();
    move(clamp(next));
  };

  const shown = scrub ?? position;
  const readout = (metres: number) => `${fmtDistance(metres - g.d0, unit)} from the start, ${fmtHeight(heightAt(profile, metres), unit)}`;
  const highLeft = (g.x(g.s.highAt) / W) * 100;
  const stroke = color ?? "currentColor";

  return (
    <figure className={cn("m-0", className)} aria-labelledby={`${id}-sum`}>
      <figcaption id={`${id}-sum`} className="sr-only">
        {summary}
      </figcaption>
      {/* One line that changes with the finger: where it is, or what the graph shows */}
      <p className="t-label text-muted min-h-[1.5em] mb-[2.6em]" aria-hidden>
        {scrub !== null ? <span className="font-semibold text-ink">{readout(scrub)}</span> : "Slide along the line for heights."}
      </p>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="Point along the route"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.round(g.total)}
        aria-valuenow={Math.round((shown ?? g.d0) - g.d0)}
        aria-valuetext={readout(shown ?? g.d0)}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" || e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !e.currentTarget.hasPointerCapture(e.pointerId)) move(null);
        }}
        className="relative h-32 w-full select-none touch-pan-y rounded-xl text-orbit-600 outline-none focus-visible:ring-2 focus-visible:ring-orbit-500/60 cursor-crosshair"
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <path d={g.area} fill={stroke} fillOpacity={0.14} />
          <path d={g.line} fill="none" stroke={stroke} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {scrub !== null && <line x1={g.x(scrub)} x2={g.x(scrub)} y1={0} y2={H} className="stroke-control" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* The highest point: a ring on the line and its height above it, kept inside the box */}
        <span aria-hidden className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-card" style={{ ...at(g.s.highAt), borderColor: stroke }} />
        <span
          aria-hidden
          className="absolute -translate-y-full pb-1.5 t-caption font-semibold text-ink whitespace-nowrap"
          style={{ top: at(g.s.highAt).top, ...(highLeft > 78 ? { right: `${100 - highLeft}%` } : highLeft < 22 ? { left: `${highLeft}%` } : { left: `${highLeft}%`, transform: "translate(-50%, -100%)" }) }}
        >
          {fmtHeight(g.s.high, unit)}
        </span>
        {position !== null && (
          <span aria-hidden className="absolute w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-orbit-600 border-[3px] border-card shadow-sm" style={at(clamp(position))} />
        )}
        {scrub !== null && <span aria-hidden className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold-400 border-2 border-card shadow-sm" style={at(scrub)} />}
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-3 t-label text-muted" aria-hidden>
        <span className="min-w-0">
          {startName ? `${startName}, ` : ""}
          {fmtHeight(profile.h[0], unit)}
        </span>
        <span className="min-w-0 text-right">
          {endName ? `${endName}, ` : ""}
          {fmtHeight(profile.h[Math.min(profile.d.length, profile.h.length) - 1], unit)}
        </span>
      </div>
    </figure>
  );
}
