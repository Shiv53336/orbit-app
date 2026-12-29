"use client";

import { PAPER_KEYS, PAPERS, paperOf, usualPaper } from "@/lib/paperAsked";
import { repo } from "@/lib/repo";
import type { PaperAsked } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { SheetTitle } from "../manage/bits";

const WHY: Record<PaperAsked, string> = {
  id: "Any card with their photo, for hotels and tickets",
  passport: "For a trip to another country",
  consent: "Signed by a parent, for a school trip",
};

/** What each traveller of this trip sends the agency: the word on every screen and in every reminder. */
export function PaperSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const now = trip.agency?.paper ?? usualPaper(trip);
  async function pick(paper: PaperAsked) {
    onClose();
    if (paper === now || !trip.agency) return;
    try {
      await repo().updateTrip(trip.id, { agency: { ...trip.agency, paper } }, trip);
      toast(`This trip now asks for ${paperOf({ ...trip, agency: { ...trip.agency, paper } }).more}`);
    } catch (e) {
      toastError((e as Error).message || "Couldn't save it. Try again.");
    }
  }
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>What you ask them for</SheetTitle>}>
      <div className="pp-card mg-list" role="radiogroup" aria-label="What each traveller sends you">
        {PAPER_KEYS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={k === now} onClick={() => void pick(k)} className="mg-p press w-full text-left">
            <span className="mg-row-t">
              <b>{PAPERS[k].One}</b>
              <small>{WHY[k]}</small>
            </span>
            {k === now && <Icon name="check" className="w-[19px] h-[19px] shrink-0 text-success" strokeWidth={3} />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
