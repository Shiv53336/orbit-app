"use client";

import { useEffect, useRef } from "react";
import { placeStep } from "@/lib/screenFocus";
import { OVERLAY_ROOT_ID } from "./leave";

/** What took the focus last: gone from the page, the focus was lost with it */
let last: Element | null = null;
if (typeof document !== "undefined") document.addEventListener("focusin", (e) => (last = e.target as Element), true);

const onPage = (el: Element) => !el.closest(`[inert], #${OVERLAY_ROOT_ID}`) && el.getClientRects().length > 0;

/** The heading of the screen that shows. The last one: on a wide window the agency's desk stands before the trip that is open beside it. */
const heading = () => [...document.querySelectorAll<HTMLElement>("#app-shell h1")].filter(onPage).at(-1) ?? null;

/**
 * Puts a screen reader on the new screen's heading when `screen` changes, as a sheet does with its own: the button that
 * was tapped went with the old screen, and nothing said that there is a new one. Not on the first screen, and not where
 * something has the focus already. For a part of a screen, `to` says where to go, and only a focus that was lost moves:
 * what somebody else in the group changed must not take a reader away from where they are.
 */
export function useKeepPlace(screen: string | number, to?: () => HTMLElement | null): void {
  const was = useRef(screen);
  const find = useRef(to);
  useEffect(() => {
    find.current = to;
  });
  useEffect(() => {
    if (was.current === screen) return;
    was.current = screen;
    const part = find.current;
    let from = performance.now();
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const active = document.activeElement;
      const target = (part ?? heading)();
      // The screen or its trip is still on its way (late.tsx, TripLoading.tsx): the waiting starts when that is over
      const loading = !part && !target && !!document.querySelector("#app-shell [data-loading]");
      if (loading) from = performance.now();
      const step = placeStep({
        waited: performance.now() - from,
        // What `to` finds may stand in an overlay itself (the bar for picked photos)
        covered: !target?.closest(`#${OVERLAY_ROOT_ID}`) && !!document.getElementById(OVERLAY_ROOT_ID)?.childElementCount,
        held: (!!active && active !== document.body && active.isConnected) || (!!part && (!last || last.isConnected)),
        ready: !!target,
        loading,
      });
      if (step === "wait") timer = setTimeout(look, 80);
      if (step !== "go" || !target) return;
      if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      // Only so that a screen reader starts here: no focus box is drawn round a heading
      if (target.getAttribute("tabindex") === "-1") target.style.outline = "none";
      target.focus({ preventScroll: true });
    };
    // A field with autoFocus and a sheet that closes come first
    timer = setTimeout(look, 80);
    return () => clearTimeout(timer);
  }, [screen]);
}

/** For a part of a screen: its heading */
export const toHeading = heading;
