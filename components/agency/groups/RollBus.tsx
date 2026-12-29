"use client";

import { forwardRef, useLayoutEffect, useRef } from "react";
import type { Member } from "@/lib/types";
import { initialOf } from "../../ui/Avatar";
import { hueOf } from "../manage/bits";

const HUE = ["#3f5a8c", "#8d3a4d", "#1d6b4a", "#9a5a14", "#6a4a8c"];
/** Seat size and the gaps, in the drawing's own units */
const SEAT = 21;
const GAP = 5;
const LEFT = 16;
const rowY = (r: number) => 11 + r * (SEAT + 3) + (r > 1 ? 11 : 0) + (r === 0 ? 1 : 0);

/** The bus from above, a seat for everyone counted: it fills up as people come. The count beside it says the same in words. */
export const RollBus = forwardRef<SVGSVGElement, { people: Member[]; here: Set<string> }>(function RollBus({ people, here }, ref) {
  const columns = Math.max(5, Math.ceil(people.length / 4));
  const w = LEFT + columns * (SEAT + GAP) + 60;
  // Only someone who has just come in is seen sitting down, not the whole bus at every tap
  const before = useRef(new Set(here));
  const seated = before.current;
  useLayoutEffect(() => {
    before.current = new Set(here);
  });
  return (
    <svg ref={ref} className="mg-bus" viewBox={`0 0 ${w + 4} 128`} aria-hidden>
      <g fill="#14213d">
        <rect x="30" y="0" width="30" height="8" rx="4" />
        <rect x={w - 62} y="0" width="30" height="8" rx="4" />
        <rect x="30" y="118" width="30" height="8" rx="4" />
        <rect x={w - 62} y="118" width="30" height="8" rx="4" />
      </g>
      <rect x="2" y="4" width={w} height="118" rx="20" fill="#c2402f" />
      <rect x="7" y="9" width={w - 10} height="108" rx="15" fill="#fffaf0" />
      <path d={`M${w - 25} 9h13a15 15 0 0 1 9 14v80a15 15 0 0 1 -9 14h-13z`} fill="#a9c7e6" />
      <rect x={w - 29} y="9" width="4" height="108" fill="#e9c46a" />
      <rect x={w - 52} y={rowY(3)} width={SEAT - 3} height={SEAT - 2} rx="6" fill="#14213d" />
      <path d={`M${w - 31} ${rowY(3) + 3}v13`} stroke="#14213d" strokeWidth="3.5" strokeLinecap="round" />
      {people.map((m, i) => {
        const x = LEFT + Math.floor(i / 4) * (SEAT + GAP);
        const y = rowY(i % 4);
        const on = here.has(m.id);
        return (
          <g key={m.id} className={on && !seated.has(m.id) ? "mg-sit" : undefined}>
            <rect x={x} y={y} width={SEAT} height={SEAT} rx="7" fill={on ? HUE[hueOf(m.name)] : "#ece5d5"} stroke={on ? undefined : "#cfc6b1"} strokeWidth={on ? undefined : 1.2} />
            {on && (
              <text x={x + SEAT / 2} y={y + SEAT / 2 + 4.2} textAnchor="middle" fontSize="12" fontWeight="800" fill="#fff">
                {initialOf(m.name)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
});
