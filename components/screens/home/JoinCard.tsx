"use client";

import { fmtAgo } from "@/lib/agency";
import type { JoinRequest, Trip } from "@/lib/types";
import { initialOf } from "../../ui/Avatar";
import { JoinRequestActions } from "../JoinRequestActions";

/** "5 min ago", "yesterday", "20 Dec": fmtAgo in the middle of a line */
const agoWords = (at: number) => fmtAgo(at, Date.now()).replace(/^(Just|Yesterday)/, (w) => w.toLowerCase());

/** Someone who used the invite code and waits for the organiser's yes. The same card on Home and in Notifications. */
export function JoinCard({ trip, request }: { trip: Pick<Trip, "id" | "name">; request: Pick<JoinRequest, "userId" | "name" | "requestedAt"> }) {
  return (
    <article className="hm-card">
      <div className="hm-card-top">
        <span className="hm-face" aria-hidden>
          {initialOf(request.name)}
        </span>
        <span>
          <b>{request.name} wants to join</b>
          <small>
            {trip.name}, {agoWords(request.requestedAt)}
          </small>
        </span>
      </div>
      <JoinRequestActions trip={trip} userId={request.userId} name={request.name} />
    </article>
  );
}

/** Every open request of a trip, for its organiser */
export function JoinCards({ trip, className }: { trip: Trip; className?: string }) {
  const requests = trip.joinRequests ?? [];
  if (!requests.length) return null;
  return (
    <section aria-label={`Join requests for ${trip.name}`} className={className}>
      {requests.map((r) => (
        <JoinCard key={r.userId} trip={trip} request={r} />
      ))}
    </section>
  );
}
