"use client";

import { useEffect, type RefObject } from "react";
import { heldIn, NO_ZOOM, zoomAt, ZOOM_TAP, type Zoom } from "@/lib/photoZoom";
import { reducedMotion } from "../../ui/motion";

/**
 * Zoom for the photo on show: two fingers, a double tap, a double click, the mouse wheel with Ctrl, or the + - 0 keys.
 * Zoomed in, one finger (or the mouse) moves the photo and the strip stops swiping. At its own size nothing is
 * touched, so a finger swipes to the next photo as the browser does it. `id` is the photo on show: another one starts plain.
 */
export function useZoom(strip: RefObject<HTMLElement | null>, id: string) {
  useEffect(() => {
    const el = strip.current;
    const photo = el?.querySelector<HTMLElement>(`[data-zoom="${CSS.escape(id)}"]`);
    if (!el || !photo) return;
    let z: Zoom = NO_ZOOM;
    const box = () => ({ w: el.clientWidth, h: el.clientHeight });
    const size = () => ({ w: photo.offsetWidth, h: photo.offsetHeight });
    const mid = (x: number, y: number) => {
      const r = el.getBoundingClientRect();
      return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 };
    };
    const put = (next: Zoom, smooth = false) => {
      z = next;
      photo.style.transition = smooth && !reducedMotion() ? "transform .22s cubic-bezier(.2,.8,.2,1)" : "none";
      photo.style.transform = z.s > 1 ? `translate(${z.x}px,${z.y}px) scale(${z.s})` : "";
      el.classList.toggle("ph-strip-zoomed", z.s > 1);
    };
    const flip = (x: number, y: number) => put(z.s > 1 ? NO_ZOOM : zoomAt(z, ZOOM_TAP, mid(x, y), box(), size()), true);

    let pinch: { d: number; from: Zoom } | null = null;
    let pan: { x: number; y: number; from: Zoom } | null = null;
    let tap = { t: 0, x: 0, y: 0 };
    let moved = false;
    const span = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;

    const start = (e: TouchEvent) => {
      moved = e.touches.length > 1;
      if (e.touches.length === 2) {
        e.preventDefault();
        pinch = { d: span(e.touches), from: z };
        pan = null;
      } else if (e.touches.length === 1 && z.s > 1) pan = { x: e.touches[0].clientX, y: e.touches[0].clientY, from: z };
    };
    const move = (e: TouchEvent) => {
      if (pinch && e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        const at = mid((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
        put(zoomAt(pinch.from, (pinch.from.s * span(e.touches)) / pinch.d, at, box(), size()));
      } else if (pan && e.touches.length === 1) {
        if (e.cancelable) e.preventDefault();
        const dx = e.touches[0].clientX - pan.x;
        const dy = e.touches[0].clientY - pan.y;
        if (Math.hypot(dx, dy) > 6) moved = true;
        put(heldIn({ s: pan.from.s, x: pan.from.x + dx, y: pan.from.y + dy }, box(), size()));
      } else moved = true;
    };
    const end = (e: TouchEvent) => {
      if (e.touches.length === 1 && z.s > 1) pan = { x: e.touches[0].clientX, y: e.touches[0].clientY, from: z };
      if (e.touches.length) return;
      if (pinch && z.s < 1.08) put(NO_ZOOM, true);
      pinch = pan = null;
      const t = e.changedTouches[0];
      if (moved || !t) return;
      if (e.timeStamp - tap.t < 300 && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 30) {
        e.preventDefault();
        tap = { t: 0, x: 0, y: 0 };
        flip(t.clientX, t.clientY);
      } else tap = { t: e.timeStamp, x: t.clientX, y: t.clientY };
    };
    const dbl = (e: MouseEvent) => flip(e.clientX, e.clientY);
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      put(zoomAt(z, z.s * Math.exp(-e.deltaY / 240), mid(e.clientX, e.clientY), box(), size()));
    };
    let drag: { x: number; y: number; from: Zoom } | null = null;
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button === 0 && z.s > 1) {
        drag = { x: e.clientX, y: e.clientY, from: z };
        el.setPointerCapture(e.pointerId);
      }
    };
    const drags = (e: PointerEvent) => drag && put(heldIn({ s: drag.from.s, x: drag.from.x + e.clientX - drag.x, y: drag.from.y + e.clientY - drag.y }, box(), size()));
    const up = () => void (drag = null);
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || el.closest("[inert]") || e.ctrlKey || e.metaKey) return;
      if (e.key === "+" || e.key === "=") put(zoomAt(z, z.s * 1.5, { x: 0, y: 0 }, box(), size()), true);
      else if (e.key === "-") put(zoomAt(z, z.s / 1.5, { x: 0, y: 0 }, box(), size()), true);
      else if (e.key === "0") put(NO_ZOOM, true);
    };

    const live = { passive: false } as const;
    el.addEventListener("touchstart", start, live);
    el.addEventListener("touchmove", move, live);
    el.addEventListener("touchend", end, live);
    el.addEventListener("dblclick", dbl);
    el.addEventListener("wheel", wheel, live);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", drags);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key);
    return () => {
      put(NO_ZOOM);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("dblclick", dbl);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", drags);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
    };
  }, [strip, id]);
}
