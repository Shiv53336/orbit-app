"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * How wide the trip's frame must be before the map fits beside the day list: the 40 rem column the days
 * keep, a 26 rem map, and nothing squeezed. The pane beside an agency's table is never this wide.
 */
const SPLIT_REM = 66;

/**
 * Plan on a wide window: the map (whatever is passed in, placed as it is) sits beside the day list and
 * stays there while the days scroll. On a phone, in the agency's side pane and on a window too narrow for
 * both, this renders nothing and the map is not even loaded: Plan is then exactly the phone's Plan.
 * The trip screen widens its frame when this is on screen (it looks for data-plan-aside).
 */
export function PlanAside({ show, children }: { show: boolean; children: ReactNode }) {
  const probe = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(false);
  useEffect(() => {
    const frame = probe.current?.closest<HTMLElement>("[data-trip-frame]");
    if (!frame || typeof ResizeObserver === "undefined") return;
    const check = () => setFits(frame.clientWidth >= SPLIT_REM * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
    const ro = new ResizeObserver(check);
    ro.observe(frame);
    check();
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <span ref={probe} hidden />
      {show && fits && (
        <aside data-plan-aside aria-label="Map of the trip" className="w-[26rem] shrink-0 min-h-0 overflow-y-auto overscroll-contain no-scrollbar border-l border-line bg-warmbg px-4 pt-4 pb-8 space-y-3">
          {children}
        </aside>
      )}
    </>
  );
}
