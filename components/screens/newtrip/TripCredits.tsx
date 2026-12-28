"use client";

import { useState } from "react";
import { creditLine, type PlacePhoto } from "@/lib/placePhoto";
import type { Trip } from "@/lib/types";
import { TripThumb, useTripPicture } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { creditFor, CreditRow, useReportCredit, type Credit, type OnCredit } from "../home/Credits";

export { useCredits } from "../home/Credits";

export const photoCredit = (p: PlacePhoto): Credit => ({ title: p.title, text: creditLine(p), url: p.source });

/** A trip's small picture in a list, which tells the list whom it has to be credited to. */
export function CreditedThumb({ trip, onCredit }: { trip: Trip; onCredit: OnCredit }) {
  const picture = useTripPicture(trip);
  useReportCredit(trip.id, creditFor(trip, picture), onCredit);
  return <TripThumb trip={trip} />;
}

/** "Photo credits" under pictures from Wikipedia, whatever they show. Nothing while there are none. */
export function CreditsButton({ credits, className }: { credits: Credit[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const all = credits.filter((c, i) => credits.findIndex((x) => x.url === c.url) === i);
  if (!all.length) return null;
  return (
    <>
      <button type="button" className={cn("nt-credits", className)} onClick={() => setOpen(true)}>
        Photo credits
      </button>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title={<span className="t-headline">Photo credits</span>}>
          <p className="pp-note">These photos come from Wikipedia and Wikimedia Commons. Tap one to see the original, its author and its licence.</p>
          <div className="in-opts mt-2">
            {all.map((c) => (
              <CreditRow key={c.url} credit={c} />
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
