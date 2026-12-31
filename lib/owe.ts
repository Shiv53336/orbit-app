import type { FacedItem } from "./activityFaces";
import { canManage } from "./agency";
import { dayDate, tripPhase } from "./dates";
import { computeLedger, formatMoney, formerNames, memberNow, tripCurrencies } from "./money";
import type { CurrencyCode, Expense, Payment, Trip, UserId } from "./types";

/** "Later" puts the card off for this long */
export const OWE_LATER_MS = 86_400_000;

/** True from the trip's last day on: before that more costs are on their way, and the amounts still change. */
export function oweTime(trip: Trip, now: Date): boolean {
  const p = tripPhase(trip, now);
  return p.phase === "done" || (p.phase === "live" && p.day === trip.days.length);
}

/**
 * What this person still has to pay when the trip ends, from the trip's own books: one line for each person to pay,
 * in each currency, as Settle up has them. Nobody asked for it, so the words only say what is owed. On an agency trip
 * the agency's own people don't share the group's costs.
 */
export function oweItems(trip: Trip, userId: UserId, expenses: Expense[], payments: Payment[]): FacedItem[] {
  const me = trip.members.find((m) => m.userId === userId);
  if (!me || !expenses.length || canManage(trip, userId)) return [];
  const at = dayDate(trip, trip.days.length).getTime();
  const former = formerNames(trip.members, expenses);
  return tripCurrencies(expenses, payments).flatMap((currency: CurrencyCode) =>
    computeLedger(trip.members, expenses, payments, currency, !!trip.agency)
      .transfers.filter((t) => t.from === me.id)
      .map((t) => {
        const who = memberNow(trip.members, t.to);
        return {
          id: `owe-${trip.id}-${currency}-${t.to}`,
          tripId: trip.id,
          at,
          title: `You owe ${(who?.name ?? former.get(t.to))?.split(" ")[0] ?? "someone"} ${formatMoney(t.amountPaise, currency)}`,
          sub: `Your share of the costs · ${trip.name}`,
          tab: "expenses" as const,
          icon: "card" as const,
          face: { who, detail: "Your share of the costs", tripName: trip.name, owe: currency },
        };
      }),
  );
}
