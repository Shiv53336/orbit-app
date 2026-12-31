import { useId } from "react";
import { cn } from "../ui/cn";
import type { TabKey } from "@/lib/types";

/**
 * The sign of one tab at the foot of a trip. The open tab has a touch of gold. `draw` plays its movement once, for a tap:
 * each tab has its own (paper.css, .tb-*), all of them over in two thirds of a second. The sign itself never goes away
 * for it: only what makes it the open one is drawn in. The Vault keeps still on purpose:
 * tickets and papers are where people look in a hurry. With Reduce Motion on, none of them moves.
 */
export function TabSign({ tab, open, draw, className }: { tab: TabKey; open: boolean; draw: boolean; className?: string }) {
  const id = useId();
  return (
    <svg className={cn("tb-sign", open && "tb-open", draw && "tb-draw", className)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SIGNS[tab](id)}
    </svg>
  );
}

/** pathLength 1, so a line draws itself from nothing to whole whatever its length */
const line = (part: string, d: string) => <path className={part} pathLength={1} d={d} />;

const SIGNS: Record<TabKey, (id: string) => React.ReactNode> = {
  // The travellers gather: the first one nods, the others move up
  manage: () => (
    <>
      <circle className="tb-head" cx="9" cy="7" r="4" />
      <path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" />
      <path className="tb-join" d="M16 3.13a4 4 0 0 1 0 7.75M22 21v-2a4 4 0 0 0-3-3.87" />
    </>
  ),
  // The page gets its tick
  itinerary: () => (
    <>
      <path className="tb-day" d="M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
      <path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
      <path d="M4 10h16" />
      <path className="tb-rings" d="M8 3v4M16 3v4" />
      {line("tb-tick", "M8.8 15l2.3 2.2 4.2-4.4")}
    </>
  ),
  // The sun comes up from behind the hills
  photos: (id) => (
    <>
      <clipPath id={id}>
        <path d="M4 4h16v13l-4-4-3 3-4.5-4.5L4 16z" />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <circle className="tb-sun" cx="15.3" cy="8.8" r="2.1" />
      </g>
      <path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
      {line("tb-hills", "M4 16l4.5-4.5L13 16l3-3 4 4")}
    </>
  ),
  // Three things, ticked off one after the other
  todo: () => (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i} className={`tb-row-${i}`}>
          <path className="tb-check" d={`M4 ${6 + i * 6}l1.5 1.5L8 ${4.5 + i * 6}`} />
          <path d={`M12 ${6.2 + i * 6}h8`} />
        </g>
      ))}
    </>
  ),
  // A coin drops into the wallet
  expenses: (id) => (
    <>
      <clipPath id={id}>
        <path d="M0-12h24V5H0z" />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <circle className="tb-coin" cx="11.5" cy="2" r="3" />
      </g>
      <g className="tb-wallet">
        <path d="M5 6h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h10" />
        <circle className="tb-clasp" cx="16" cy="12.5" r="1" />
      </g>
    </>
  ),
  vault: () => (
    <>
      <path className="tb-lock" d="M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
};
