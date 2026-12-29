"use client";

import { fmtDateTime } from "@/lib/dates";
import { removalLine } from "@/lib/moneyTrace";
import type { MoneyLogEntry } from "@/lib/types";
import { useTripData } from "../TripContext";
import { useFold } from "./BigSettle";
import { Sec } from "./parts";

/** Expenses and settle-ups that were taken out of the books, newest first, with who did it (lib/moneyTrace.ts). */
export function Removed({ list }: { list: MoneyLogEntry[] }) {
  const { trip, user } = useTripData();
  const fold = useFold(list.length, "removals", 8, 8);
  if (!list.length) return null;
  return (
    <>
      <Sec title="Removed" side="Kept so nothing leaves unseen" />
      <div className="mn-box !mt-1">
        {list.slice(0, fold.shown).map((l) => (
          <p key={l.id} className="px-4 py-3 t-body text-ink">
            {removalLine(l, trip.members, user.id)}
            <span className="block t-label text-muted">{fmtDateTime(l.at)}</span>
          </p>
        ))}
        {fold.more}
      </div>
    </>
  );
}
