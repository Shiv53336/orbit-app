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

/** The stop a booking is for and its day; for a whole day, or a stop that was deleted since, the day alone. */
export function bookingAt(b: Pick<Booking, "stopId"> & Partial<Pick<Booking, "day">>, stops: Map<string, { stop: Stop; day: number }>): { stop: Stop; day: number } | undefined {
  return (b.stopId ? stops.get(b.stopId) : undefined) ?? (b.day ? { stop: { id: "", time: "", place: "", note: "" }, day: b.day } : undefined);
}

/**
 * Bookings in the order of the trip: by the day of the stop they are for, then that
 * stop's time, then when they were added. Whole-trip bookings come first, since they
 * are usually the ones to sort out before leaving (flights, the car).
 */
export function sortBookings<B extends Pick<Booking, "stopId" | "createdAt"> & Partial<Pick<Booking, "day">>>(bookings: B[], stops: Map<string, { stop: Stop; day: number }>): B[] {
  const key = (b: B) => {
    const at = bookingAt(b, stops);
    return { day: at ? at.day : 0, time: at?.stop.time || "" };
  };
  return [...bookings].sort((a, b) => {
    const x = key(a), y = key(b);
    return x.day - y.day || x.time.localeCompare(y.time) || a.createdAt - b.createdAt;
  });
}

/** Booked, but its ticket isn't in the Vault yet. Something still to book can't have a ticket, so it isn't asked for one. */
export function needsTicket(b: Booking, docs: TripDoc[]): boolean {
  return bookingStatus(b) === "booked" && !b.docId && !ticketsOf(b, docs).length;
}
