import { locationProvider } from "./provider";
import { sharerFor } from "./sharing";
import { locationStore } from "./store";
import type { UserId } from "../types";

/** Before a person leaves a trip, or it is deleted: their own shared position goes. Never stands in the way of leaving. */
export async function stopSharingOn(tripId: string, uid: UserId): Promise<void> {
  await Promise.all((["leader", "group"] as const).map((audience) => sharerFor({ tripId, uid, audience }, { provider: locationProvider(), store: locationStore() }).stop().catch(() => undefined)));
}

/** Before a trip is deleted: every traveller's shared position goes with it. */
export async function clearShared(tripId: string, uid: UserId): Promise<void> {
  await Promise.all([stopSharingOn(tripId, uid), (async () => (await locationStore()).clearPositions(tripId))().catch(() => undefined)]);
}
