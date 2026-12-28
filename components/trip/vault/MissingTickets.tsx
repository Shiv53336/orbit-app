"use client";

import { useState } from "react";
import { bookingStatus, needsTicket, ticketsOf } from "@/lib/bookings";
import { tripPhase } from "@/lib/dates";
import { switchTab } from "@/lib/router";
import { dayShort, minutesTo, type StopAt } from "@/lib/soon";
import { vaultCategoryLabel } from "@/lib/theme";
import { isUrgent } from "@/lib/todo";
import type { Booking } from "@/lib/types";
import { PaperRow } from "../../paper";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";

/** More than this many are folded, so they don't push the wallet off the screen */
const FIRST = 3;

/** Bookings whose ticket should be here and isn't: urgent ones still to book, while their stop is ahead, then booked ones with no ticket yet. */
export function MissingTickets({ stops, now, onAdd }: { stops: Map<string, StopAt>; now: Date; onAdd: (b: Booking) => void }) {
  const { trip, bookings, docs } = useTripData();
  const [all, setAll] = useState(false);
  const over = tripPhase(trip, now).phase === "done";
  const ahead = (b: Booking) => {
    const at = b.stopId ? stops.get(b.stopId) : undefined;
    return !at || (!at.stop.done && minutesTo(trip, at, now) >= 0);
  };
  const list = [...(over ? [] : bookings.filter((b) => isUrgent(b) && ahead(b) && !ticketsOf(b, docs).length)), ...bookings.filter((b) => needsTicket(b, docs))];
  if (!list.length) return null;
  const more = all ? 0 : Math.max(0, list.length - FIRST);
  return (
    <section aria-label="Bookings with no ticket here">
      {list.slice(0, list.length - more).map((b) => {
        const booked = bookingStatus(b) === "booked";
        const at = b.stopId ? stops.get(b.stopId) : undefined;
        // Two bookings can have the same name ("Hotel stay"): the day and the kind tell them apart
        const day = at ? dayShort(trip, at.day, now) : "Whole trip";
        return (
          <div key={b.id} className={cn("vt-miss", !booked && "vt-miss-red")}>
            <span>
              <b className="line-clamp-2">{b.title}</b>
              <small>{booked ? "Booked, but no ticket here" : "Not booked yet"}</small>
              <small className="vt-miss-for">{`${day}, ${vaultCategoryLabel(b.category)}`}</small>
            </span>
            {booked ? (
              <button type="button" aria-label={`Add the ticket for ${b.title}, ${day}`} onClick={() => onAdd(b)}>
                Add ticket
              </button>
            ) : (
              <button type="button" aria-label={`Open To-do for ${b.title}, ${day}`} onClick={() => switchTab(trip.id, "todo")}>
                Open To-do
              </button>
            )}
          </div>
        );
      })}
      {more > 0 && (
        <div className="vt-all">
          <PaperRow onClick={() => setAll(true)}>Show {more} more with no ticket</PaperRow>
        </div>
      )}
    </section>
  );
}
