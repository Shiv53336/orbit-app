"use client";

import { useWaitingPlan } from "@/lib/hooks";
import { switchTab } from "@/lib/router";
import { patchTripUI } from "@/lib/ui-state";
import { planCalled, startOf } from "@/lib/waitingPlan";
import { useTripData } from "../../trip/TripContext";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import "../manage.css";
import { dropWaiting } from "./waiting";

/**
 * On a trip's Manage and Plan while an itinerary waits to be read into it (waiting.ts): what it is, and the two
 * things to do with it. It goes when the itinerary is read or thrown away. Only on the phone that has the file.
 */
export function WaitingCard({ className }: { className?: string }) {
  const { trip, user, canEdit } = useTripData();
  const plan = useWaitingPlan(trip.id, user.id);
  if (!plan || !canEdit) return null;

  // A file keeps its own name; "your pasted itinerary" starts a sentence with a capital
  const called = planCalled(plan);
  const first = plan.kind === "text" ? startOf(called) : called;
  async function throwAway() {
    const go = await confirmAction({ title: `Throw away ${called}?`, message: "It has not been read into the plan. It goes from this phone, and nothing on the trip changes.", confirmLabel: "Throw away", danger: true });
    if (go) dropWaiting(trip.id);
  }

  return (
    <section className={cn("mg-ask", className)} aria-label="Itinerary to read">
      <div>
        <Icon name="file" className="w-6 h-6 shrink-0 text-orbit-600" strokeWidth={1.9} />
        <p role="status">
          <b>{plan.reading ? "Reading your itinerary" : "Your itinerary is waiting"}</b>
          <small>{plan.reading ? `The stops of ${called} go into the plan when it is read.` : `${first} is not in the plan yet.${plan.problem ? ` ${plan.problem}` : ""}`}</small>
        </p>
      </div>
      {!plan.reading && (
        <div className="pp-acts">
          <button
            type="button"
            onClick={() => {
              patchTripUI(trip.id, { readWaiting: true });
              switchTab(trip.id, "itinerary");
            }}
            className="mg-do mg-do-navy press"
          >
            Read it now
          </button>
          <button type="button" onClick={() => void throwAway()} className="mg-do press">
            Throw away
          </button>
        </div>
      )}
    </section>
  );
}
