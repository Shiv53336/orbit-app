"use client";

import { useState } from "react";
import { canManage, feedbackOpen } from "@/lib/agency";
import { useNow } from "@/lib/hooks";
import { useTripUI } from "@/lib/ui-state";
import { PaperButton, Ticket } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { FeedbackForm } from "../feedback/FeedbackForm";
import { StarRow, StarShape } from "../feedback/stars";
import "./see.css";

/**
 * Whether this person is asked to rate the trip now: a traveller, from the last day until two weeks after. null: no.
 * `look`: they run the trip and are seeing it as a traveller, so their taps are not an answer.
 */
export function useRateAsk(): { look: boolean } | null {
  const { trip, user } = useTripData();
  const [ui] = useTripUI(trip.id);
  const now = useNow(60_000);
  const runs = canManage(trip, user.id);
  return (!runs || ui.asTraveller) && feedbackOpen(trip, now) ? { look: runs } : null;
}

/**
 * "How was the trip?": a star here opens the form with it already picked. Once they have answered it says thank you
 * and lets them change it. `look`: whoever runs the trip sees it as a traveller does, and nothing is sent.
 * `flat={false}` when it is the ticket over the foot of the trip's picture.
 */
export function RateTicket({ look, flat = true }: { look?: boolean; flat?: boolean }) {
  const { trip, me } = useTripData();
  /** The star they tapped, 0 for the button, null while the form is closed */
  const [star, setStar] = useState<number | null>(null);
  const agency = trip.agency;
  if (!agency) return null;
  const given = look ? 0 : (trip.feedback?.[me.id]?.overall ?? 0);
  return (
    <>
      <Ticket
        flat={flat}
        live
        label="Rate the trip"
        stub={
          <div className="pp-acts">
            <PaperButton tone={given ? "line" : "gold"} onClick={() => setStar(0)}>
              {given ? "Change my answer" : "Rate the trip"}
            </PaperButton>
          </div>
        }
      >
        {given ? (
          <div className="see-ok">
            <i aria-hidden>
              <Icon name="check" className="w-7 h-7" strokeWidth={2.6} />
            </i>
            <div>
              <h2 className="pp-tk-title !mt-0">Thank you</h2>
              <p>
                <StarRow value={given} size={20} />
              </p>
            </div>
          </div>
        ) : (
          <>
            <h2 className="pp-tk-title !mt-0">How was the trip?</h2>
            <p className="pp-note">Four quick ratings for {agency.name}.</p>
            <div className="see-five" role="group" aria-label="Rate the whole trip">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setStar(n)} aria-label={`${n} star${n === 1 ? "" : "s"}`}>
                  <StarShape />
                </button>
              ))}
            </div>
          </>
        )}
      </Ticket>
      {star !== null && <FeedbackForm star={star} look={look} onClose={() => setStar(null)} />}
    </>
  );
}
