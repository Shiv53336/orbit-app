import type { Trip, UserId } from "./types";

/**
 * Versions up to 0.9.0 could fill Home with made-up trips ("look around with two demo trips").
 * They were saved to the person's account, so they outlive the button. Home offers to remove them.
 *
 * A trip counts only when its name and at least three of its made-up stops match word for word:
 * someone's own "Varanasi Getaway" is never offered up for deletion.
 */
const DEMO_STOPS: Record<string, readonly string[]> = {
  "South India Circuit": [
    "Srisailam — Mallikarjuna Jyotirlinga",
    "Depart Mahanandi (via Kadapa)",
    "Srikalahasti — Vayu Linga",
    "Tirumala — Sri Venkateswara Darshan",
    "Srirangam — Vishwaroopa Darshan",
    "Thanjavur — Brihadeeswarar Temple",
    "Rameswaram — Spatika Linga & 22 Kunds",
    "Madurai — Meenakshi Amman Temple",
    "Namakkal — 18 ft Anjaneya",
    "Lepakshi — Veerabhadra Temple",
    "Alampur — Jogulamba Shakti Peetha",
    "Arrive Hyderabad — Trip Complete",
  ],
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
  const places = new Set(trip.days.flatMap((d) => d.stops.map((s) => s.place)));
  return known.filter((p) => places.has(p)).length >= ENOUGH;
}

/** The demo trips this person can delete: only the owner may. */
export function removableDemoTrips(trips: Trip[], uid: UserId): Trip[] {
  return trips.filter((t) => t.ownerId === uid && isDemoTrip(t));
}
