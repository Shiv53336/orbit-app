"use client";

import { useEntitlement } from "@/lib/billing";
import { closeUnlock, useUnlockRequest } from "@/lib/paywall";
import type { AppUser } from "@/lib/types";
import { PaywallSheet } from "../screens/PaywallSheet";
import { useTripData } from "./TripContext";

/**
 * Shows "Unlock this trip" when a Pro feature is tapped in a free trip (lib/paywall.ts).
 * After a purchase the paywall shows its receipt; Done closes it.
 */
export function PaywallHost({ user }: { user: AppUser }) {
  const req = useUnlockRequest();
  const { trip } = useTripData();
  const entitlement = useEntitlement(req ? user.id : null);
  if (!req) return null;
  return (
    <PaywallSheet
      user={user}
      reason="unlock"
      tripId={req.tripId}
      tripName={trip.id === req.tripId ? trip.name : undefined}
      feature={req.feature}
      entitlement={entitlement}
      onClose={closeUnlock}
      onDone={closeUnlock}
    />
  );
}
