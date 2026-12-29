"use client";

import { useState } from "react";
import { bookingStatus, needsTicket, sortBookings, ticketsOf } from "@/lib/bookings";
import { todayIndex, tripPhase } from "@/lib/dates";
import { paperNoun } from "@/lib/papers";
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

/** Bookings whose paper should be here and isn't, by day: urgent ones still to book, then booked ones with no ticket yet. Only while their day is ahead. */
export function MissingTickets({ stops, now, onAdd }: { stops: Map<string, StopAt>; now: Date; onAdd: (b: Booking) => void }) {
  const { trip, bookings, docs } = useTripData();
  const [all, setAll] = useState(false);
  const over = tripPhase(trip, now).phase === "done";
  const today = todayIndex(trip, now);
  const dayOf = (b: Booking) => (b.stopId ? stops.get(b.stopId)?.day : undefined) ?? b.day ?? null;
  const ahead = (b: Booking) => {
    const at = b.stopId ? stops.get(b.stopId) : undefined;
    return at ? !at.stop.done && minutesTo(trip, at, now) >= 0 : (dayOf(b) ?? today) >= today;
  };
  // Once its day is over, or the trip is, nobody needs the paper any more
  const sorted = over ? [] : sortBookings(bookings, stops).filter((b) => (dayOf(b) ?? today) >= today);
  const list = [...sorted.filter((b) => isUrgent(b) && ahead(b) && !ticketsOf(b, docs).length), ...sorted.filter((b) => needsTicket(b, docs))];
  if (!list.length) return null;
  const more = all ? 0 : Math.max(0, list.length - FIRST);
  return (
    <section aria-label="Bookings with no paper here">
      {list.slice(0, list.length - more).map((b) => {
        const booked = bookingStatus(b) === "booked";
        const on = dayOf(b);
        const noun = paperNoun(b.category);
        // Two bookings can have the same name ("Hotel stay"): the day and the kind tell them apart
        const day = on ? dayShort(trip, on, now) : "Whole trip";
        return (
          <div key={b.id} className={cn("vt-miss", !booked && "vt-miss-red")}>
            <span>
              <b className="line-clamp-2">{b.title}</b>
              <small>{booked ? `Booked, but no ${noun} here` : "Not booked yet"}</small>
              <small className="vt-miss-for">{`${day}, ${vaultCategoryLabel(b.category)}`}</small>
            </span>
            {booked ? (
              <button type="button" aria-label={`Add the ${noun} for ${b.title}, ${day}`} onClick={() => onAdd(b)}>
                {noun === "ticket" ? "Add ticket" : "Add paper"}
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
          <PaperRow onClick={() => setAll(true)}>Show {more} more with no paper</PaperRow>
        </div>
      )}
    </section>
  );
}
