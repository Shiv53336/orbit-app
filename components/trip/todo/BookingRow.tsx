"use client";

import { STATUS_LABEL, bookingStatus, nextStatus } from "@/lib/bookings";
import { paperNoun } from "@/lib/papers";
import { dayBrief, dayLong, type StopAt } from "@/lib/soon";
import type { Booking, BookingStatus, Trip } from "@/lib/types";
import { shortPlace } from "../placeName";
import { useTripData } from "../TripContext";
import { Pic } from "./bits";
import { Face } from "./Who";

/** Where a booking is for, unless its own name says so: four rows of "Hotel stay" are told apart by it. */
export function bookingPlace(b: Pick<Booking, "title">, at: StopAt | undefined): string {
  const place = at?.stop.place ? shortPlace(at.stop.place) : "";
  return place && !b.title.toLowerCase().includes(place.toLowerCase()) ? place : "";
}

/** "3 tickets attached", "confirmation attached" */
export function attachedWords(b: Pick<Booking, "category">, n: number): string {
  if (!n) return "";
  const noun = paperNoun(b.category);
  return n === 1 ? `${noun} attached` : `${n} ${noun}s attached`;
}

/** Under a booking's name: "Madurai, Tuesday 29 December", "Today, optional", "Wednesday, 2 tickets attached". */
export function bookingLine(trip: Trip, b: Booking, at: StopAt | undefined, tickets: number, now: Date): string {
  const more = [b.tag === "Optional" ? "optional" : "", attachedWords(b, tickets)].filter(Boolean);
  const day = !at ? "Whole trip" : more.length ? dayBrief(trip, at.day, now) : dayLong(trip, at.day, now);
  return [bookingPlace(b, at), day, ...more].filter(Boolean).join(", ");
}

/** One booking. The row opens it; the label on the right says where it stands and a tap moves it on. */
export function BookingRow({ booking: b, at, tickets, art, now, onOpen, onStatus }: { booking: Booking; at?: StopAt; tickets: number; art: string; now: Date; onOpen: () => void; onStatus: (s: BookingStatus) => void }) {
  const { trip } = useTripData();
  const st = bookingStatus(b);
  return (
    <li className="td-tr td-tr-bk" data-flip={b.id}>
      <button type="button" onClick={onOpen} className="td-main td-main-bk">
        <span className="td-pic-who">
          <Pic art={art} />
          <Face trip={trip} id={b.who} />
        </span>
        <span>
          <b>{b.title}</b>
          <small>{bookingLine(trip, b, at, tickets, now)}</small>
        </span>
      </button>
      <button type="button" onClick={() => onStatus(nextStatus(st))} aria-label={`${b.title}: ${STATUS_LABEL[st]}. Tap to mark ${STATUS_LABEL[nextStatus(st)]}`} className="td-pl">
        <span className={`td-pl-${st}`}>{STATUS_LABEL[st]}</span>
      </button>
    </li>
  );
}
