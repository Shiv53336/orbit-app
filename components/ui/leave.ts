"use client";

/**
 * Leaving: a page, a sheet or a question that is taken off the page at once leaves a copy of itself behind, which goes
 * out the way the real one came in. It is only a picture: nothing can tap, find or read it, and what is under it works
 * straight away. lib/leaving.ts decides how it goes.
 */
import { useLayoutEffect, type RefObject } from "react";
import { WIDE_MIN } from "@/lib/desk";
import { handOver } from "@/lib/keptPicture";
import { leavePlan, type LeaveWay } from "@/lib/leaving";
import { isMinWidth } from "../desk/useMinWidth";
import { reducedMotion } from "./motion";

/** The app's layer for everything laid over it (AppShell.tsx) */
export const OVERLAY_ROOT_ID = "orbit-overlay-root";

const LEAVE_MS = 200;
/** A little longer than a page takes to arrive (--animate-drawer) */
const COVERED_MS = 300;

/** What lies under `el` in the overlay layer. Asked as it opens: once it is closed its place there is gone. */
export function openUnder(el: Element | null): Element[] {
  const all = Array.from(document.getElementById(OVERLAY_ROOT_ID)?.children ?? []);
  return all.slice(0, Math.max(0, el ? all.indexOf(el) : 0));
}

/**
 * Call it from a layout effect's cleanup, while the real one is still whole. `wrap` is what lies in the overlay layer
 * and `box` the part that moves: a sheet inside its dimmed backdrop, or the same element for a full page.
 */
export function leaveCopy(wrap: HTMLElement, box: HTMLElement, way: LeaveWay, before: Element[]) {
  const root = document.getElementById(OVERLAY_ROOT_ID);
  if (!root?.parentElement || reducedMotion()) return;
  const page = wrap === box;
  const ghost = wrap.cloneNode(true) as HTMLElement;
  const panel = page ? ghost : (ghost.children[Array.from(wrap.children).indexOf(box)] as HTMLElement | undefined);
  if (!panel) return;
  const parts = Array.from(box.querySelectorAll<HTMLElement>("*"));
  const copies = panel.querySelectorAll<HTMLElement>("*");
  // A copy starts at the top of its lists, its drawings empty and its pictures not yet loaded
  const pictures: [HTMLImageElement, HTMLImageElement][] = [];
  const scrolled: [HTMLElement, number, number][] = [];
  const note = (el: HTMLElement, copy?: HTMLElement) => copy && (el.scrollTop || el.scrollLeft) && scrolled.push([copy, el.scrollTop, el.scrollLeft]);
  note(box, panel);
  parts.forEach((el, i) => {
    const copy = copies[i];
    note(el, copy);
    if (el instanceof HTMLImageElement && copy instanceof HTMLImageElement) {
      if (!el.complete) return;
      copy.loading = "eager";
      el.decoding = copy.decoding = "sync";
      pictures.push([el, copy]);
    } else if (el instanceof HTMLCanvasElement && copy instanceof HTMLCanvasElement && el.width && el.height) copy.getContext("2d")?.drawImage(el, 0, 0);
  });
  // Closed while it was still arriving: it turns round where it is
  const now = box.isConnected ? getComputedStyle(box) : null;
  const at = now?.transform && now.transform !== "none" ? now.transform : "translate(0, 0)";
  const seen = now?.opacity || "1";
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.dataset.leaving = page ? "page" : "";
  // The names inside a drawing stay: its colours are looked up by them
  for (const el of [ghost, panel, ...Array.from(ghost.querySelectorAll<HTMLElement>("[id], [role], [autofocus]"))]) if (!el.closest("svg")) for (const a of ["id", "role", "aria-modal", "aria-labelledby", "autofocus"]) el.removeAttribute(a);

  // Once React has finished: only then is it known what stayed open and what opened in its place
  queueMicrotask(() => {
    if (wrap.isConnected || !root.parentElement) return;
    const under = before.some((el) => el.isConnected);
    const fresh = Array.from(root.children).filter((el) => !before.includes(el));
    const next = fresh.some((el) => el.getAttribute("role") === "dialog") ? "page" : fresh.length ? "sheet" : null;
    const plan = leavePlan({ page, way, reduced: false, morph: !!document.documentElement.dataset.morph, wide: isMinWidth(WIDE_MIN), under, next });
    if (!plan) return;
    const layer = document.createElement("div");
    layer.className = "orbit-leaving absolute inset-0 z-50 pointer-events-none overflow-hidden";
    // A page on a wide window stands on a dimmed one, which clears as it goes (components/desk/desk.css)
    if (page && !under && plan.move !== "still") layer.dataset.dim = "";
    layer.append(ghost);
    if (plan.above) root.after(layer);
    else root.before(layer);
    handOver(pictures);
    for (const [el, top, left] of scrolled) {
      el.scrollTop = top;
      el.scrollLeft = left;
    }
    panel.style.animation = "none";
    ghost.style.animation = "none";
    // What rose or drew itself in as the page opened has long done so: it doesn't start again in the copy
    for (const a of layer.getAnimations?.({ subtree: true }) ?? []) {
      if (a.timeline !== document.timeline) continue;
      try {
        a.finish();
      } catch {
        /* one that never ends goes on turning */
      }
    }
    const last = { duration: LEAVE_MS, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" } as const;
    if (plan.move === "fade") {
      if (page) layer.animate([{ opacity: seen }, { opacity: 0 }], { ...last, easing: "ease-out" });
      else panel.animate([{ opacity: seen }, { opacity: 0 }], { ...last, easing: "ease-out" });
    } else if (plan.move === "right") panel.animate([{ transform: at }, { transform: "translateX(100%)" }], last);
    // A sheet that was being dragged down is held by `translate`, and goes on from there
    else if (plan.move === "down") panel.animate([{ translate: panel.style.translate || "0 0", transform: at }, { translate: "0 100%", transform: "translate(0, 0)" }], last);
    if (!page) ghost.animate([{}, { backgroundColor: "transparent" }], { ...last, easing: "ease-out" });
    setTimeout(() => layer.remove(), plan.move === "still" ? COVERED_MS : LEAVE_MS);
  });
}

/** For a full page: however it is closed, it goes out the way it came in. `page` is the element in the overlay layer. */
export function useLeaving(page: RefObject<HTMLElement | null>, way: LeaveWay) {
  useLayoutEffect(() => {
    const before = openUnder(page.current);
    return () => {
      // Read now and not as it opened: this runs before React lets go of it
      const el = page.current;
      if (el) leaveCopy(el, el, way, before);
    };
  }, [page, way]);
}
