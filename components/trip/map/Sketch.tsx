"use client";

import { useEffect, useMemo, useRef, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { MAX_ZOOM, pan, world, worldPx, zoomAt } from "@/lib/mapCamera";
import type { MapDay } from "@/lib/mapMarkers";
import type { LatLng } from "@/lib/types";
import { dimmed, waysOf } from "./ways";
import type { Stage } from "./stage";

/** The zoom the lines are written down at; the drawing is scaled from there */
const BASE = 12;

/**
 * The route drawn from the saved stops on squared paper: what stands in for the real map until that is there, or when
 * this phone can't show one. One finger moves it, two zoom it, as on the real map.
 */
export function Sketch({ stage, days, focus, onUser, onTap, children }: { stage: Stage; days: MapDay[]; focus: number | null; /** Moved or zoomed by hand */ onUser: () => void; /** A tap beside every mark, and where */ onTap: (at: { x: number; y: number }) => void; children: ReactNode }) {
  const lines = useRef<SVGGElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const ways = useMemo(() => waysOf(days, focus), [days, focus]);
  const origin = useMemo(() => {
    const first = ways.flatMap((w) => w.line)[0];
    return first ? world(first) : { x: 0.5, y: 0.5 };
  }, [ways]);
  const path = (line: LatLng[]) => line.map((c, i) => `${i ? "L" : "M"}${((world(c).x - origin.x) * worldPx(BASE)).toFixed(2)} ${((world(c).y - origin.y) * worldPx(BASE)).toFixed(2)}`).join("");

  useEffect(() => {
    stage.drawn = (cam) => {
      const o = world(cam.center);
      const px = worldPx(cam.zoom);
      const x = (origin.x - o.x) * px + stage.size.w / 2;
      const y = (origin.y - o.y) * px + stage.size.h / 2;
      lines.current?.setAttribute("transform", `translate(${x} ${y}) scale(${2 ** (cam.zoom - BASE)})`);
      if (paper.current) paper.current.style.backgroundPosition = `${x % 24}px ${y % 24}px`;
    };
    stage.frame();
    return () => {
      stage.drawn = null;
    };
  }, [stage, origin]);

  // Fingers on the drawing
  const touch = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const spot = (e: { clientX: number; clientY: number }) => {
    const r = paper.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: RPointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    stage.stop();
    if (!touch.current.size) dragged.current = false;
    touch.current.set(e.pointerId, spot(e));
  };
  const move = (e: RPointerEvent) => {
    const was = touch.current.get(e.pointerId);
    if (!was) return;
    const now = spot(e);
    const others = [...touch.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    if (!dragged.current && !others.length && Math.hypot(now.x - was.x, now.y - was.y) < 6) return;
    if (!dragged.current) paper.current?.setPointerCapture?.(e.pointerId);
    dragged.current = true;
    touch.current.set(e.pointerId, now);
    if (others.length) {
      const o = others[0];
      const by = Math.log2(Math.hypot(now.x - o.x, now.y - o.y) / Math.max(1, Math.hypot(was.x - o.x, was.y - o.y)));
      stage.cam = zoomAt(pan(stage.cam, (now.x - was.x) / 2, (now.y - was.y) / 2), Number.isFinite(by) ? by : 0, { x: (now.x + o.x) / 2, y: (now.y + o.y) / 2 }, stage.size);
    } else stage.cam = pan(stage.cam, now.x - was.x, now.y - was.y);
    stage.frame();
  };
  const up = (e: RPointerEvent) => {
    if (!touch.current.delete(e.pointerId) || touch.current.size || !dragged.current) return;
    stage.settle();
    onUser();
  };
  useEffect(() => {
    const el = paper.current;
    if (!el) return;
    let done: ReturnType<typeof setTimeout>;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stage.stop();
      stage.cam = zoomAt(stage.cam, Math.max(-1, Math.min(1, -e.deltaY / 240)), spot(e), stage.size);
      stage.frame();
      clearTimeout(done);
      done = setTimeout(() => {
        stage.settle();
        onUser();
      }, 120);
    };
    const twice = (e: MouseEvent) => {
      if ((e.target as Element).closest?.("[data-m],[data-tap]") || stage.cam.zoom >= MAX_ZOOM) return;
      stage.go(zoomAt(stage.cam, 1, spot(e), stage.size), 300);
      onUser();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", twice);
    return () => {
      el.removeEventListener("dblclick", twice);
      clearTimeout(done);
      el.removeEventListener("wheel", wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  return (
    <div
      ref={paper}
      className="om-paper"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClickCapture={(e) => {
        // The end of a drag is no tap
        if (dragged.current) e.stopPropagation();
      }}
      onClick={(e) => {
        if (!(e.target as Element).closest?.("[data-m],[data-tap]")) onTap(spot(e));
      }}
    >
      <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
        <g ref={lines} fill="none" strokeLinejoin="round">
          {ways.map((w, i) => (
            <g key={i} opacity={w.dim ? dimmed : w.done ? 0.5 : 1}>
              {!w.dim && <path d={path(w.line)} className="om-case" strokeWidth={w.width + 4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
              <path d={path(w.line)} stroke={w.color} strokeWidth={w.width} strokeLinecap={w.kind === "dash" ? "butt" : "round"} strokeDasharray={w.kind === "dash" ? "8 6" : w.kind === "guess" ? "0.1 9" : undefined} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </g>
      </svg>
      {children}
    </div>
  );
}
