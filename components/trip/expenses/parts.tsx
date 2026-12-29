"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { formerNames, memberNow } from "@/lib/money";
import { shortNames } from "@/lib/moneyView";
import { aroundOf, filedArt, stopArt } from "@/lib/stopArt";
import { expenseCategoryLabel } from "@/lib/theme";
import type { Expense, Member } from "@/lib/types";
import { Img } from "../../paper";
import { initialOf } from "../../ui/Avatar";
import { cn } from "../../ui/cn";
import { useStopIndex } from "../parts";
import { useTripData } from "../TripContext";
import { CATEGORY_ART } from "./look";

/** A person's initial on their own colour. Decoration: the name is always beside it. */
export function Face({ member, name }: { member: Member | undefined; name?: string }) {
  return (
    <span className="mn-av" data-c={member?.color} aria-hidden>
      {initialOf(member?.name ?? name ?? "?")}
    </span>
  );
}

/**
 * Names as this screen says them: "You" or "you" for the person looking, first names for the rest. Reads ids
 * from before a name on the list was linked to an account too, as the balances do.
 */
export function useNames() {
  const { trip, me, expenses } = useTripData();
  return useMemo(() => {
    const short = shortNames(trip.members);
    // Someone who paid and was taken off the list meanwhile keeps the name it was saved with
    const former = formerNames(trip.members, expenses);
    const now = (id: string) => memberNow(trip.members, id);
    const plain = (id: string) => short(now(id)?.id ?? id) ?? former.get(id) ?? "Former member";
    const mine = (id: string) => now(id)?.id === me.id;
    return {
      member: now,
      mine,
      plain,
      /** At the start of a line */
      You: (id: string) => (mine(id) ? "You" : plain(id)),
      /** Inside one: "Paid by you" */
      you: (id: string) => (mine(id) ? "you" : plain(id)),
    };
  }, [trip.members, me.id, expenses]);
}

/** Types whose own drawing says more than one picked from the name would: a petrol bill is not a car */
const OWN_ART: Expense["category"][] = ["Fuel & FASTag", "Shopping"];

/**
 * The picture beside an expense: what its own name says it was (a coffee, a cab), else the drawing of the stop it was
 * for, else null (then the one for its type stands there).
 */
export function useExpenseArt(): (e: Expense) => string | null {
  const { trip } = useTripData();
  const stops = useStopIndex();
  return useMemo(() => {
    const around = aroundOf(trip);
    return (e) => {
      if (OWN_ART.includes(e.category)) return null;
      const stop = e.stopId ? stops.get(e.stopId)?.stop : undefined;
      const own = e.title === expenseCategoryLabel(e.category) ? null : filedArt({ title: e.title }, null, stop?.coords ?? around);
      return own ?? (stop ? stopArt(stop, around) : null);
    };
  }, [trip, stops]);
}

/** The square picture of an expense or of a type of expense. */
export function Picture({ category, art, className }: { category: Expense["category"]; art?: string | null; className?: string }) {
  return (
    <span className={cn("pp-thumb", className)} aria-hidden>
      <Img sources={[art ?? CATEGORY_ART[category] ?? CATEGORY_ART.Misc]} />
    </span>
  );
}

/** A bar that grows to its share, with a line across it for someone's own share. The figure is in words beside it. */
export function Bar({ pct, line }: { pct: number; line?: number }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <span className="mn-bar" aria-hidden>
      <span>{pct > 0 && <i style={{ "--w": `${w}%` } as React.CSSProperties} />}</span>
      {line !== undefined && <u style={{ left: `${line}%` }} />}
    </span>
  );
}

/** A section's heading on the page. */
export function Sec({ title, side, first }: { title: ReactNode; side?: ReactNode; first?: boolean }) {
  return (
    <div className={cn("mn-sec", first && "mn-sec-first")}>
      <h2>{title}</h2>
      {side && <span>{side}</span>}
    </div>
  );
}

/** The heading of a sheet in this tab. */
export const SheetTitle = ({ children }: { children: ReactNode }) => <span className="mn-st">{children}</span>;

/**
 * Sets the figures in a box as large as they fit, all of them the same size: everything marked [data-fit] is measured
 * in the space it stands in, and the box's --k is what the largest one has to shrink by. Measured, not worked out from
 * the number of characters: with the phone's text size turned up, that sum came out too large and the end was cut off.
 */
export function useFit<T extends HTMLElement>(...deps: unknown[]): RefObject<T | null> {
  const box = useRef<T>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const parts = [...el.querySelectorAll<HTMLElement>("[data-fit]")];
      el.style.setProperty("--k", "1");
      const k = Math.min(1, ...parts.map((p) => (p.parentElement!.clientWidth && p.scrollWidth > p.parentElement!.clientWidth ? (p.parentElement!.clientWidth / p.scrollWidth) * 0.98 : 1)));
      el.style.setProperty("--k", k.toFixed(3));
    };
    fit();
    void document.fonts?.ready.then(fit);
    // A weight of the font that is used here for the first time comes later than that, and is wider
    document.fonts?.addEventListener?.("loadingdone", fit);
    const done = () => document.fonts?.removeEventListener?.("loadingdone", fit);
    if (typeof ResizeObserver === "undefined") return done;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w) return;
      w = el.clientWidth;
      fit();
    });
    ro.observe(el);
    return () => {
      done();
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return box;
}

/** For a row of choices: Tab goes in and out of it, the arrow keys move and choose, as in any other set of radio buttons. */
export function radioKeys(e: KeyboardEvent<HTMLElement>) {
  const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!by) return;
  const list = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
  const at = list.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  const next = list[(at + by + list.length) % list.length];
  next.focus();
  next.click();
}

/** A row that scrolls sideways opens at what is chosen in it, not at its beginning. */
export function useShowChosen<T extends HTMLElement>(...deps: unknown[]): RefObject<T | null> {
  const row = useRef<T>(null);
  useLayoutEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!el || !on || el.scrollWidth <= el.clientWidth) return;
    const r = on.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (r.left < b.left + 20 || r.right > b.right - 20) el.scrollLeft += r.left + r.width / 2 - (b.left + b.width / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return row;
}
