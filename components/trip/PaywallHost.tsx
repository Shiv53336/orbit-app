"use client";

import { useEntitlement } from "@/lib/billing";
import { closeUnlock, useUnlockRequest } from "@/lib/paywall";
import type { AppUser } from "@/lib/types";
import { PaywallSheet } from "../screens/PaywallSheet";

/** Shows "Unlock this trip" when a Pro feature is tapped in a free trip (lib/paywall.ts). */
export function PaywallHost({ user }: { user: AppUser }) {
  const req = useUnlockRequest();
  const entitlement = useEntitlement(req ? user.id : null);
  if (!req) return null;
  return <PaywallSheet user={user} reason="unlock" tripId={req.tripId} entitlement={entitlement} onClose={closeUnlock} onDone={closeUnlock} />;
}
