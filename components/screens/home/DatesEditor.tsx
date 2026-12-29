"use client";

import { useEffect, useState } from "react";
import { fmtSpan, tripEndISO } from "@/lib/dates";
import { setTripDates } from "@/lib/ops";
import { repo } from "@/lib/repo";
import type { Expense, Photo, Trip, TripDoc } from "@/lib/types";
import { DateRangeSheet } from "../../ui/DateRangeSheet";
import { toast } from "../../ui/Toast";

/** Changing dates from Home: waits for the trip's photos, expenses and files so it never cuts a day that holds them. */
export function DatesEditor({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const [refs, setRefs] = useState<{ photos?: Photo[]; expenses?: Expense[]; docs?: TripDoc[] }>({});
  useEffect(() => {
    const offs = [
      repo().listen(trip.id, "photos", (photos) => setRefs((r) => ({ ...r, photos }))),
      repo().listen(trip.id, "expenses", (expenses) => setRefs((r) => ({ ...r, expenses }))),
      repo().listen(trip.id, "docs", (docs) => setRefs((r) => ({ ...r, docs }))),
    ];
    return () => offs.forEach((off) => off());
  }, [trip.id]);
  return (
    <DateRangeSheet
      start={trip.startDate}
      end={tripEndISO(trip)}
      title="Trip dates"
      onClose={onClose}
      onConfirm={async (a, b) => {
        const { photos, expenses, docs } = refs;
        if (!photos || !expenses || !docs) {
          toast("Still loading the trip. Try again in a moment.");
          return false;
        }
        const refused = await setTripDates(trip, a, b, { photos, expenses, docs });
        if (refused) {
          toast(refused);
          return false;
        }
        toast(`New dates: ${fmtSpan(a, b)}`);
      }}
    />
  );
}
