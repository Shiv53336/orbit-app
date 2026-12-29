"use client";

import { useMemo, useState } from "react";
import { departureRows, filterRows, type DepartureRow } from "@/lib/desk";
import { tripWhen } from "@/lib/dates";
import { navigate } from "@/lib/router";
import type { Trip } from "@/lib/types";
import { Img, useTripPicture } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { finishedLine, joinedLine } from "./MiniTicket";

const PARTS: { phase: DepartureRow["phase"]; title: string }[] = [
  { phase: "live", title: "On now" },
  { phase: "upcoming", title: "Coming up" },
  { phase: "done", title: "Finished" },
];

function Thumb({ trip }: { trip: Trip }) {
  const picture = useTripPicture(trip);
  return (
    <span className="pp-thumb" aria-hidden>
      <Img sources={picture.sources} />
    </span>
  );
}

/** How much of the money has come in: "75% paid" */
function paidPart(row: DepartureRow): string {
  const pay = row.pay;
  if (!pay || !pay.people) return "";
  if (!pay.total) return pay.over ? "" : ", nothing to pay";
  // What someone paid too much does not cover what another still owes
  return pay.due === 0 ? ", all paid" : `, ${Math.floor(((pay.received - pay.over) / pay.total) * 100)}% paid`;
}

/**
 * Every trip of the agency with what its card on Home leaves out: when it leaves, its leader, how much is paid.
 * The box finds a trip by its name, its places or anyone on it, as the search on a laptop does (lib/desk.ts).
 */
export function AllTrips({ trips, now, onCopy, onClose }: { trips: Trip[]; now: Date; onCopy: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => departureRows(trips, now), [trips, now]);
  const byId = useMemo(() => new Map(trips.map((t) => [t.id, t])), [trips]);
  const shown = filterRows(rows, query);
  return (
    <Sheet
      open
      onClose={onClose}
      title="All your trips"
      snapPoints={["half", "full"]}
      initialSnap="full"
      headerExtra={
        <label className="ah-find">
          <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={2} />
          <span className="sr-only">Search trips and travellers</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a trip" aria-describedby="ah-find-by" enterKeyHint="search" />
        </label>
      }
    >
      <div className="space-y-5 pb-2">
        {!query && (
          <p id="ah-find-by" className="t-label text-muted px-1">
            Search by a trip, a place or a traveller.
          </p>
        )}
        {shown.length === 0 && (
          <p role="status" className="t-body text-muted">
            No trip or traveller matches. Check the spelling, or clear the search to see every trip.
          </p>
        )}
        {PARTS.map(({ phase, title }) => {
          const list = shown.filter((r) => r.phase === phase);
          if (!list.length) return null;
          return (
            <section key={phase} aria-label={title}>
              <div className="pp-hd mb-2 px-1">
                <h3 className="t-title">{title}</h3>
                <span>{list.length}</span>
              </div>
              <div className="pp-card overflow-hidden">
                {list.map((r) => {
                  const trip = byId.get(r.id)!;
                  const done = r.phase === "done";
                  return (
                    <div key={r.id} className="ah-row">
                      <Thumb trip={trip} />
                      <div className="ah-row-text">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            navigate({ name: "trip", tripId: r.id, tab: "manage" });
                          }}
                          className="ah-row-open"
                        >
                          {r.name}
                        </button>
                        <small>
                          {done ? "" : `${r.status}, `}
                          {tripWhen(trip, now, done)}
                        </small>
                        <em>{done ? finishedLine(trip, now) : `${joinedLine(trip)}${paidPart(r)}`}</em>
                        {!done && <small>{r.leader ? `${r.leaders.length > 1 ? "Leaders" : "Leader"}: ${r.leader}` : "No leader yet"}</small>}
                        {!done && !!r.pay?.overdue && <em className="ah-late">{`${r.pay.overdue} overdue`}</em>}
                      </div>
                      {done && (
                        <button type="button" onClick={() => onCopy(r.id)} aria-label={`Copy this trip: ${r.name}`} title="Copy this trip" className="ah-mini-do">
                          <Icon name="copy" strokeWidth={1.9} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}
