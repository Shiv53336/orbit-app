"use client";

import { useEffect, useState } from "react";
import { creditLine } from "@/lib/placePhoto";
import type { Trip } from "@/lib/types";
import type { TripPicture } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";

/** Who made a picture on this screen: the line to show and the page it links to */
export interface Credit {
  /** What the picture shows */
  title: string;
  text: string;
  url: string;
}

/** The credit for the picture a trip shows: the place's own photo, or a cover that was taken from Wikipedia. Null for own photos and drawings. */
export function creditFor(trip: Pick<Trip, "name" | "badge">, picture: TripPicture): Credit | null {
  if (picture.credit) return { title: picture.credit.title, text: creditLine(picture.credit), url: picture.credit.source };
  const c = trip.badge?.kind === "photo" ? trip.badge.credit : undefined;
  return picture.photo && c ? { title: trip.name, text: c.text, url: c.url } : null;
}

export type OnCredit = (key: string, credit: Credit | null) => void;

/** The credits of every picture on a screen, as the pictures come in */
export function useCredits(): [Credit[], OnCredit] {
  const [map, setMap] = useState<Record<string, Credit>>({});
  const [report] = useState<OnCredit>(() => (key: string, credit: Credit | null) =>
    setMap((m) => {
      if ((m[key]?.url ?? null) === (credit?.url ?? null)) return m;
      const next = { ...m };
      if (credit) next[key] = credit;
      else delete next[key];
      return next;
    }),
  );
  const seen = new Set<string>();
  return [Object.values(map).filter((c) => !seen.has(c.url) && !!seen.add(c.url)), report];
}

/** Tells the screen what a picture has to be credited for while it is on show */
export function useReportCredit(key: string, credit: Credit | null, onCredit?: OnCredit) {
  const url = credit?.url ?? null;
  useEffect(() => {
    onCredit?.(key, credit);
    return () => onCredit?.(key, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, url, onCredit]);
}

/** One picture's credit, as a row that opens the original */
export function CreditRow({ credit, title }: { credit: Credit; title?: string }) {
  return (
    <a href={credit.url} target="_blank" rel="noopener noreferrer" className="hm-o">
      <Icon name="image" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
      <span>
        <b>{title ?? credit.title}</b>
        <small>{credit.text}</small>
      </span>
      <Icon name="external" className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
    </a>
  );
}

/** "Photo credits" at the foot of the page, for the pictures that are not in a trip's menu */
export function CreditsLine({ credits }: { credits: Credit[] }) {
  const [open, setOpen] = useState(false);
  if (!credits.length) return <div className="h-7" />;
  return (
    <>
      <button type="button" className="hm-end" onClick={() => setOpen(true)}>
        Photo credits
      </button>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Photo credits">
          <p className="pp-note">These photos come from Wikipedia and Wikimedia Commons. Tap one to see the original, its author and its licence.</p>
          <div className="hm-rows mt-2">
            {credits.map((c) => (
              <CreditRow key={c.url} credit={c} />
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
