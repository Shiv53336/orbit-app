"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { memberNow } from "@/lib/money";
import { shortNames } from "@/lib/moneyView";
import { aroundOf, stopArt } from "@/lib/stopArt";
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
  const { trip, me } = useTripData();
  return useMemo(() => {
    const short = shortNames(trip.members);
    const now = (id: string) => memberNow(trip.members, id);
    const plain = (id: string) => short(now(id)?.id ?? id) ?? "Former member";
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
  }, [trip.members, me.id]);
}

/** The picture beside an expense: the drawing of the stop it was for, else null (then the one for its type stands there). */
export function useExpenseArt(): (e: Expense) => string | null {
  const { trip } = useTripData();
  const stops = useStopIndex();
  return useMemo(() => {
    const around = aroundOf(trip);
    return (e) => {
      const stop = e.stopId ? stops.get(e.stopId)?.stop : undefined;
      return stop ? stopArt(stop, around) : null;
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
