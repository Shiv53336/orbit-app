"use client";

import { fmtAgo } from "@/lib/agency";
import type { JoinRequest, Trip } from "@/lib/types";
import { Face } from "../../trip/info/rows";
import { JoinRequestActions } from "../JoinRequestActions";

/** "5 min ago", "yesterday", "20 Dec": fmtAgo in the middle of a line */
const agoWords = (at: number) => fmtAgo(at, Date.now()).replace(/^(Just|Yesterday)/, (w) => w.toLowerCase());

/** Someone who used the invite code and waits for the organiser's yes. The same card on Home and in Notifications. */
export function JoinCard({ trip, request }: { trip: Pick<Trip, "id" | "name">; request: Pick<JoinRequest, "userId" | "name" | "requestedAt"> }) {
  return (
    <article className="hm-card">
      <div className="hm-card-top">
        <Face member={{ name: request.name, color: "violet" }} />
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
