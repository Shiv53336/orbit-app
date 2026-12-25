import type { Booking, BookingStatus, Stop, TripDoc } from "./types";

/** Where a booking stands. Bookings saved before "In progress" existed only have `booked`. */
export function bookingStatus(b: Pick<Booking, "status" | "booked">): BookingStatus {
  return b.status ?? (b.booked ? "booked" : "open");
}

export const STATUS_LABEL: Record<BookingStatus, string> = { open: "To book", progress: "In progress", booked: "Booked" };

/** A tap on the status pill moves it one step: To book, In progress, Booked, and round again. */
export function nextStatus(s: BookingStatus): BookingStatus {
  return s === "open" ? "progress" : s === "progress" ? "booked" : "open";
}

/** The fields to save for a status. `booked` follows it, so older app versions stay right. */
export function statusPatch(status: BookingStatus): Pick<Booking, "status" | "booked"> {
  return { status, booked: status === "booked" };
}

/** Every ticket attached to a booking, oldest first: the first one it was given, and any that point back at it. */
export function ticketsOf(b: Pick<Booking, "id" | "docId">, docs: TripDoc[]): TripDoc[] {
  return docs.filter((d) => d.id === b.docId || d.bookingId === b.id).sort((x, y) => x.createdAt - y.createdAt);
}

/**
 * Bookings in the order of the trip: by the day of the stop they are for, then that
 * stop's time, then when they were added. Whole-trip bookings come first, since they
 * are usually the ones to sort out before leaving (flights, the car).
 */
export function sortBookings<B extends Pick<Booking, "stopId" | "createdAt">>(bookings: B[], stops: Map<string, { stop: Stop; day: number }>): B[] {
  const key = (b: B) => {
    const at = b.stopId ? stops.get(b.stopId) : undefined;
    return { day: at ? at.day : 0, time: at?.stop.time || "" };
  };
  return [...bookings].sort((a, b) => {
    const x = key(a), y = key(b);
    return x.day - y.day || x.time.localeCompare(y.time) || a.createdAt - b.createdAt;
  });
}

/** Titles for several files saved at once under one name: "Train tickets (1 of 3)". One file keeps the name as typed. */
export function ticketTitles(title: string, count: number): string[] {
  const t = title.trim();
  if (count <= 1) return [t];
  return Array.from({ length: count }, (_, i) => {
    const tail = ` ${i + 1}/${count}`;
    return t.slice(0, 80 - tail.length) + tail;
  });
}

/** Booked, but its ticket isn't in the Vault yet. Something still to book can't have a ticket, so it isn't asked for one. */
export function needsTicket(b: Booking, docs: TripDoc[]): boolean {
  return bookingStatus(b) === "booked" && !b.docId && !ticketsOf(b, docs).length;
}

/** The bookings that still have to be made: the number on the To-do tab. Optional ones are listed there but don't nag. */
export function leftToBook(bookings: Booking[]): Booking[] {
  return bookings.filter((b) => bookingStatus(b) !== "booked" && b.tag !== "Optional");
}
