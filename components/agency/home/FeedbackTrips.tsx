"use client";

import { feedbackSummary } from "@/lib/agency";
import { tripWhen } from "@/lib/dates";
import { navigate } from "@/lib/router";
import type { Trip } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { Img, useTripPicture } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";

/** The trips with answers, the newest trip first, and what they come to together */
function scored(trips: Trip[]) {
  const list = trips
    .map((trip) => ({ trip, fb: feedbackSummary(trip) }))
    .filter((x) => x.fb.answered > 0)
    .sort((a, b) => b.trip.startDate.localeCompare(a.trip.startDate));
  const answers = list.reduce((n, x) => n + x.fb.answered, 0);
  // Every answer counts the same, whatever the size of its trip
  const sum = list.reduce((n, x) => n + x.fb.avg.overall * x.fb.answered, 0);
  return { list, answers, avg: answers ? sum / answers : 0 };
}

/** "4.4 out of 5 from 23 answers": the line under Feedback in the agency's menu */
export function feedbackLine(trips: Trip[]): string {
  const { answers, avg } = scored(trips);
  return answers ? `${avg.toFixed(1)} out of 5 from ${answers} answer${answers === 1 ? "" : "s"}` : "Travellers are asked on the last day of a trip";
}

function Row({ trip, now, score, answers, onOpen }: { trip: Trip; now: Date; score: number; answers: number; onOpen: () => void }) {
  const picture = useTripPicture(trip);
  return (
    <div className="ah-row">
      <span className="pp-thumb" aria-hidden>
        <Img sources={picture.sources} />
      </span>
      <div className="ah-row-text">
        <button type="button" onClick={onOpen} className="ah-row-open">
          {trip.name}
        </button>
        <small>{tripWhen(trip, now, true)}</small>
        <em>{`${score.toFixed(1)} from ${answers} answer${answers === 1 ? "" : "s"}`}</em>
      </div>
      <Icon name="chevronRight" className="w-5 h-5 shrink-0 text-muted" strokeWidth={1.9} />
    </div>
  );
}

/** How every trip was rated, in one place. A tap opens that trip's own Feedback. */
export function FeedbackTrips({ trips, now, onClose }: { trips: Trip[]; now: Date; onClose: () => void }) {
  const { list, answers, avg } = scored(trips);
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <>
          <span className="block">Feedback</span>
          {answers > 0 && <span className="block t-label font-semibold text-muted mt-0.5">{`${avg.toFixed(1)} out of 5 from ${answers} answer${answers === 1 ? "" : "s"}`}</span>}
        </>
      }
    >
      {list.length === 0 ? (
        <p className="t-body text-muted pb-2">No answers yet. Travellers who are in Orbit are asked on the last day of their trip, and can answer for two weeks.</p>
      ) : (
        <div className="pp-card overflow-hidden mb-2">
          {list.map(({ trip, fb }) => (
            <Row
              key={trip.id}
              trip={trip}
              now={now}
              score={fb.avg.overall}
              answers={fb.answered}
              onOpen={() => {
                onClose();
                patchTripUI(trip.id, { manageOpen: "feedback" });
                navigate({ name: "trip", tripId: trip.id, tab: "manage" });
              }}
            />
          ))}
        </div>
      )}
    </Sheet>
  );
}
