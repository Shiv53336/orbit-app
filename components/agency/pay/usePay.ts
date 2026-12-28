"use client";

import { useCallback, useSyncExternalStore } from "react";
import { patchAgency, useAgencyState } from "@/lib/agency";
import { toISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { payDate, howFor, hasHow, withHow, type Wording } from "@/lib/pay/remind";
import type { Situation } from "@/lib/pay/plan";
import { payDay } from "@/lib/pay/view";
import { repo } from "@/lib/repo";
import { readJSON, writeJSON } from "@/lib/storage";
import type { PayHow, TripPay } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { toastError } from "../../ui/Toast";

/** A tour leader has no agency settings of their own: their wording stays on their phone, per agency. */
const WORDING_KEY = (agencyOwner: string) => `orbit.v1.payWording.${agencyOwner}`;
const NONE: Wording = {};
const kept = new Map<string, Wording>();
const watchers = new Set<() => void>();
const watch = (cb: () => void) => {
  watchers.add(cb);
  return () => void watchers.delete(cb);
};
function keptWording(agencyOwner: string): Wording {
  let w = kept.get(agencyOwner);
  if (!w) kept.set(agencyOwner, (w = readJSON<Wording>(WORDING_KEY(agencyOwner), NONE)));
  return w;
}
function keepWording(agencyOwner: string, next: Wording) {
  kept.set(agencyOwner, next);
  writeJSON(WORDING_KEY(agencyOwner), next);
  watchers.forEach((w) => w());
}

/**
 * What every payments screen needs on this trip: today, how amounts and dates read, how travellers pay,
 * the agency's reminder wording, and saving.
 */
export function usePay() {
  const { trip, user } = useTripData();
  const { agency } = useAgencyState(user.id);
  const ownerId = trip.agency?.ownerId ?? trip.ownerId;
  const owner = ownerId === user.id && !!agency;
  const pay = trip.pay ?? null;
  const currency = pay?.currency ?? "INR";
  const today = toISODate(new Date());
  const fmt = useCallback((n: number) => formatMoney(n, currency), [currency]);
  /** A date inside a message to a traveller: short, and with its year when that is not this year */
  const date = useCallback((iso: string) => payDate(iso, today), [today]);
  /** A date on the screen: "1 January" */
  const day = useCallback((iso: string) => payDay(iso, today), [today]);

  // This trip's own way to pay, else the agency's usual one, else (as before plans) the UPI ID on the agency's own profile
  const profileUpi = trip.members.find((m) => m.userId === ownerId)?.upiId ?? null;
  const usual: PayHow | null = owner && hasHow(agency?.how) ? (agency?.how ?? null) : null;
  const how: PayHow | null = howFor(pay, usual) ?? (profileUpi ? { upi: profileUpi } : null);

  const mine = useSyncExternalStore(
    watch,
    () => keptWording(ownerId),
    () => NONE,
  );
  const wording: Wording = owner ? (agency?.wording ?? NONE) : mine;

  const savePay = useCallback(
    (next: TripPay) =>
      repo()
        .updateTrip(trip.id, { pay: withHow(next, usual ?? (owner && next.currency === "INR" && profileUpi ? { upi: profileUpi } : null)) }, trip)
        .catch((e: Error) => toastError(e.message || "Couldn't save")),
    [trip, usual, owner, profileUpi],
  );

  /** Keeps the organiser's wording for one kind of reminder; null goes back to Orbit's. */
  const saveWording = useCallback(
    (situation: Situation, text: string | null) => {
      // Written as empty rather than taken out: the account record is merged field by field
      const next: Wording = { ...wording, [situation]: text ?? "" };
      if (owner) void patchAgency(user.id, { wording: next }, repo().kind === "firebase");
      else keepWording(ownerId, next);
    },
    [wording, owner, user.id, ownerId],
  );

  /** The agency's usual way to pay, for trips that have none of their own. Only the agency itself can set it. */
  const saveUsualHow = useCallback(
    (next: PayHow) => {
      if (owner) void patchAgency(user.id, { how: next }, repo().kind === "firebase");
    },
    [owner, user.id],
  );

  return { trip, user, agency, pay, currency, today, fmt, date, day, how, usual, owner, wording, savePay, saveWording, saveUsualHow };
}
