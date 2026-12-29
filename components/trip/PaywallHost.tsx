"use client";

import { useEntitlement } from "@/lib/billing";
import { newId } from "@/lib/ids";
import { formatMoney } from "@/lib/money";
import { closeUnlock, useUnlockRequest } from "@/lib/paywall";
import { tripHasPro } from "@/lib/plans";
import { repo } from "@/lib/repo";
import type { AppUser } from "@/lib/types";
import { priceCurrency, readPrice } from "../screens/priceText";
import { PaywallSheet } from "../screens/PaywallSheet";
import { confirmAction } from "../ui/Confirm";
import { toast, toastError } from "../ui/Toast";
import { useTripData } from "./TripContext";

/**
 * Shows the unlock screen when a paid feature is tapped, or the trip is out of room (lib/paywall.ts).
 * After a pass is bought it offers to put its price in the trip's expenses, split across the group.
 */
export function PaywallHost({ user }: { user: AppUser }) {
  const req = useUnlockRequest();
  const { trip, me } = useTripData();
  const entitlement = useEntitlement(req ? user.id : null);
  if (!req) return null;

  async function offerSplit(price: string | null, name: string) {
    const p = readPrice(price);
    // An agency's pass is its own cost, and alone there's nobody to split with
    if (!p || trip.agency || trip.members.length < 2) return;
    // Google Play bills in the account's country, which may not be the phone's language: booked only
    // when the price's own sign or code names the currency, or fits the phone's region ("Rs" alone is not India)
    const currency = priceCurrency(p, navigator.language);
    if (!currency) return;
    const amountPaise = Math.round(p.value * 100);
    const each = formatMoney(Math.round(amountPaise / trip.members.length), currency);
    const ok = await confirmAction({ title: `Split the ${price}?`, message: `Add it to the trip's expenses, about ${each} each. You paid, so it's owed to you.`, confirmLabel: "Add and split" });
    if (!ok) return;
    try {
      const id = newId();
      await repo().add(trip.id, "expenses", { id, tripId: trip.id, title: `Orbit ${name}`, amountPaise, currency, category: "Misc", paidBy: me.id, paidByName: me.name, splitMode: "equal", splitAmong: trip.members.map((m) => m.id), exactShares: null, shareUnits: null, day: null, stopId: null, receipt: null, createdAt: Date.now(), createdBy: user.id });
      toast("Added to expenses, split across the group");
    } catch (e) {
      toastError((e as Error).message);
    }
  }

  return (
    <PaywallSheet
      user={user}
      reason="unlock"
      tripId={req.tripId}
      tripName={trip.id === req.tripId ? trip.name : undefined}
      feature={req.feature}
      // An unlocked trip only has more people to gain; a client trip has its own pass
      big={req.feature === "people" || (!!trip.agency && (trip.terms ?? 0) >= 2) || (tripHasPro(trip) && !trip.big)}
      entitlement={entitlement}
      onClose={closeUnlock}
      onDone={(bought) => {
        closeUnlock();
        if (bought?.kind === "pass" || bought?.kind === "big") void offerSplit(bought.price, bought.kind === "big" ? "Big Group Pass" : "Trip Pass");
      }}
    />
  );
}
