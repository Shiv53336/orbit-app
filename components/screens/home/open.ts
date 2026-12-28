import { navigate } from "@/lib/router";
import type { TabKey, Trip } from "@/lib/types";
import { patchTripUI, type TripUI } from "@/lib/ui-state";

/** Opens a trip, on a tab and with something already open in it when asked ("Plan day 3" opens Add a stop on day 3). */
export function openTrip(trip: Pick<Trip, "id">, ui?: Partial<TripUI>, tab: TabKey = "itinerary") {
  if (ui) patchTripUI(trip.id, ui);
  navigate({ name: "trip", tripId: trip.id, tab });
}
