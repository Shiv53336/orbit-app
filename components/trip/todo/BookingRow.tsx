"use client";

import { STATUS_LABEL, bookingStatus, nextStatus } from "@/lib/bookings";
import type { PlacePhoto } from "@/lib/placePhoto";
import { dayBrief, dayLong, type StopAt } from "@/lib/soon";
import { VAULT_STYLE } from "@/lib/theme";
import type { Booking, BookingStatus, Trip } from "@/lib/types";
import { useTripData } from "../TripContext";
import { Pic } from "./bits";

/** Under a booking's name: "Tuesday 29 December", "Today, optional", "Wednesday, 2 tickets attached". */
export function bookingLine(trip: Trip, b: Booking, at: StopAt | undefined, tickets: number, now: Date): string {
  const more = [b.tag === "Optional" ? "optional" : "", tickets ? (tickets === 1 ? "ticket attached" : `${tickets} tickets attached`) : ""].filter(Boolean);
  const day = !at ? "Whole trip" : more.length ? dayBrief(trip, at.day, now) : dayLong(trip, at.day, now);
  return [day, ...more].join(", ");
}

/** One booking. The row opens it; the label on the right says where it stands and a tap moves it on. */
export function BookingRow({ booking: b, at, tickets, photo, now, onOpen, onStatus }: { booking: Booking; at?: StopAt; tickets: number; photo?: PlacePhoto; now: Date; onOpen: () => void; onStatus: (s: BookingStatus) => void }) {
  const { trip } = useTripData();
  const st = bookingStatus(b);
  return (
    <li className="td-tr" data-flip={b.id}>
      <button type="button" onClick={onOpen} className="td-main td-main-bk">
        <Pic photo={photo} icon={VAULT_STYLE[b.category]?.icon ?? "ticket"} />
        <span>
          <b>{b.title}</b>
          <small>{bookingLine(trip, b, at, tickets, now)}</small>
        </span>
      </button>
      <button type="button" onClick={() => onStatus(nextStatus(st))} aria-label={`${b.title}: ${STATUS_LABEL[st]}. Tap to mark ${STATUS_LABEL[nextStatus(st)]}`} className={`td-pl td-pl-${st}`}>
        {STATUS_LABEL[st]}
      </button>
    </li>
  );
}
