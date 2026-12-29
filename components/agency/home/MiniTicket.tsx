"use client";

import type { ReactNode } from "react";
import { feedbackSummary, payState } from "@/lib/agency";
import { guestsJoined } from "@/lib/crew";
import { toISODate, tripWhen } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { paidAndFree } from "@/lib/pay/view";
import type { Trip } from "@/lib/types";
import { Img, useTripPicture } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { cn } from "../../ui/cn";

/** "26 of 28 joined": the line under a coming trip */
export function joinedLine(trip: Trip): string {
  const { joined, total } = guestsJoined(trip);
  return total ? `${joined} of ${total} joined` : "No travellers yet";
}

/** What there is to say about a finished trip: how people rated it, else where its payments stand */
export function finishedLine(trip: Trip, now: Date): string {
  const fb = feedbackSummary(trip);
  if (fb.answered) return `${fb.avg.overall.toFixed(1)} stars from ${fb.answered} rating${fb.answered === 1 ? "" : "s"}`;
  if (!guestsJoined(trip).total) return "No travellers were added";
  const pay = trip.pay ? payState(trip, toISODate(now)) : null;
  const { paid, free } = pay ? paidAndFree(pay) : { paid: [], free: [] };
  const payers = pay ? paid.length + pay.pending.length + pay.overdue.length : 0;
  return payers ? (paid.length === payers ? "Paid in full" : `${paid.length} of ${payers} paid`) : free.length ? "Nothing to pay" : "No ratings yet";
}

/** A trip as a small ticket lying on its side. `act`: one more thing to tap on its right. */
export function MiniTicket({ trip, day, line, live, act, onOpen }: { trip: Trip; /** Today's day of the trip, for a trip to several places */ day?: number; line: ReactNode; live?: boolean; act?: { icon: IconName; label: string; onClick: () => void }; onOpen: () => void }) {
  const picture = useTripPicture(trip, day);
  const now = useNow(60_000);
  return (
    <div className={cn("ah-mini", act && "ah-mini-act")}>
      <button type="button" onClick={onOpen} className="pp-mini">
        <span className="pp-mini-pic" aria-hidden>
          <Img sources={picture.sources} />
        </span>
        <span className="pp-mini-text">
          <b>
            <span className="line-clamp-2">{trip.name}</span>
          </b>
          <small>{tripWhen(trip, now)}</small>
          <em className={cn(live && "ah-live")}>
            {live && <i aria-hidden />}
            <span>{line}</span>
          </em>
        </span>
      </button>
      {act && (
        <button type="button" onClick={act.onClick} aria-label={act.label} title={act.label} className="ah-mini-do">
          <Icon name={act.icon} strokeWidth={1.9} />
        </button>
      )}
    </div>
  );
}
