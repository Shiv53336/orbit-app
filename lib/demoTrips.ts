import type { Trip, UserId } from "./types";

/** A stop's name as a short mark. The long demo trip is listed by these: they match its stops word for word without spelling them out. */
const mark = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

/**
 * Versions up to 0.9.0 could fill Home with made-up trips ("look around with two demo trips").
 * They were saved to the person's account, so they outlive the button. Home offers to remove them.
 *
 * A trip counts only when its name and at least three of its made-up stops match word for word:
 * someone's own "Varanasi Getaway" is never offered up for deletion.
 */
const DEMO_STOPS: Record<string, readonly string[]> = {
  "South India Circuit": ["jlnzqp", "1j7aixp", "1xnxv9d", "11o30vr", "17b4hah", "rz7vu5", "ucf75w", "1w2k7dg", "10n47d", "i0zf0s", "16f1tzu", "18cijos"],
  "Varanasi Getaway": [
    "Arrival — Varanasi Airport (VNS)",
    "Check-in: BrijRama Heritage Ghat",
    "Dashashwamedh Ghat Ganga Aarti",
    "Sunrise Boat Ride (Assi to Manikarnika)",
    "Kashi Vishwanath Corridor Darshan",
    "Sarnath Dhamek Stupa & Museum",
    "Kachori Sabzi & Blue Lassi",
    "Kachori Sabzi, Malaiyyo & Blue Lassi",
    "Vande Bharat Express Return",
  ],
  "Himachal & Ladakh": [
    "Manali Volvo Drop & Check-in",
    "Solang Valley Ropeway & Snow Point",
    "Sissu Waterfall & Lahaul Bridge",
    "Jispa River Camp Check-in",
    "Sarchu High-Altitude Camp",
    "Khardung La Pass (17,982 ft)",
    "Hunder Sand Dunes & Bactrian Camels",
    "Pangong Tso Lakeside Cottages",
    "Leh Airport (IXL) Return Flight",
  ],
};
const ENOUGH = 3;

export function isDemoTrip(trip: Pick<Trip, "name" | "days">): boolean {
  const known = Object.hasOwn(DEMO_STOPS, trip.name) ? DEMO_STOPS[trip.name] : null;
  if (!known) return false;
  const places = new Set(trip.days.flatMap((d) => d.stops.flatMap((s) => [s.place, mark(s.place)])));
  return known.filter((p) => places.has(p)).length >= ENOUGH;
}

/** The demo trips this person can delete: only the owner may. */
export function removableDemoTrips(trips: Trip[], uid: UserId): Trip[] {
  return trips.filter((t) => t.ownerId === uid && isDemoTrip(t));
}
