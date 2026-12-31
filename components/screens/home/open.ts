import { navigate } from "@/lib/router";
import type { TabKey, Trip } from "@/lib/types";
import { patchTripUI, saveScroll, type TripUI } from "@/lib/ui-state";

/** What a tab shows when it is opened from outside the trip: all of it, with no filter left from an earlier visit */
const FRESH: Partial<Record<TabKey, Partial<TripUI>>> = {
  itinerary: { planView: "plan", day: null, mapDay: null, openDays: null, pastOpen: false, planPlace: {} },
  photos: { photoView: "day-stop", photoDay: "all", photoBy: null, photoStop: null },
  expenses: { expView: "expenses", expCategory: "All" },
};

/**
 * Every way into a trip from Home and Notifications. The tab starts fresh: "See tomorrow" shows one day only, and
 * without this "Open today's plan" would still show that day the next time. `ui` says what is open in it
 * (`day: 3`, or `addStopDay: 3` for "Plan day 3").
 */
export function openTrip(trip: Pick<Trip, "id">, ui?: Partial<TripUI>, tab: TabKey = "itinerary") {
  patchTripUI(trip.id, { ...FRESH[tab], ...ui });
  if (FRESH[tab]) saveScroll(trip.id, tab, 0);
  navigate({ name: "trip", tripId: trip.id, tab });
}
