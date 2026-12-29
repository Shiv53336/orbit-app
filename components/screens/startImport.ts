import { track } from "@/lib/analytics";
import { reserveTrip, tripMade } from "@/lib/billing";
import { addDays, toISODate } from "@/lib/dates";
import { IMPORT_NAME } from "@/lib/leftoverImport";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import type { AppUser } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";

/**
 * "Import a plan" from Home: no form first. The trip starts with a stand-in name and one day, the import
 * opens on it straight away, and the plan brings the name, the dates and the days (ImportFlow).
 * Throws PaymentRequired when a new trip needs a pass or Pro.
 */
export async function startImportTrip(user: AppUser, /** Before the import opens: what it should read (a shared file) */ before?: (tripId: string) => void): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error("Connect to the internet to import a plan");
  const slot = await reserveTrip(user.id);
  const trip = await repo().createTrip({ ...slot, name: IMPORT_NAME, startDate: toISODate(addDays(new Date(), 7)), dayCount: 1, travelerNames: [], theme: "orbit" }, user);
  tripMade(user.id);
  track("trip_created", { plan: slot.plan ?? "none", places: 1, days: 1, via: "import" });
  before?.(trip.id);
  patchTripUI(trip.id, { importOpen: true, nameFromPlan: true });
  navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
}
