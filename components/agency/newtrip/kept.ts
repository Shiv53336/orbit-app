import type { CurrencyCode, Trip } from "@/lib/types";
import type { CheckStop } from "./CheckStops";
import type { Plan, Step } from "./NewClientTrip";

/** Everything an agency has filled in on New client trip */
export interface ClientTripInMaking {
  step: Step;
  plan: Plan | null;
  name: string;
  /** The name was typed, not taken from the plan */
  own: boolean;
  startDate: string | null;
  /** There are no dates yet */
  unsure: boolean;
  days: number;
  names: string;
  seats: string;
  currency: CurrencyCode;
  price: string;
  payBy: string;
  pasted: string;
  stops: CheckStop[];
  keepPdf: boolean;
  /** A date, a length or a price was chosen by hand */
  touched: boolean;
}

/**
 * The client trip somebody was making when the page was closed: as with a trip of their own
 * (screens/newtrip/kept.ts) it is there again the next time, until the trip is made or they start over. Kept while
 * the app is open, for that person only.
 */
const kept = new Map<string, ClientTripInMaking>();
export const keptClientTrip = (uid: string): ClientTripInMaking | undefined => kept.get(uid);
export const keepClientTrip = (uid: string, t: ClientTripInMaking) => void kept.set(uid, t);
export const forgetClientTrip = (uid: string) => void kept.delete(uid);

/** Something was filled in that would be a pity to lose. `copied`: the trip it was opened to copy, which is no work yet. */
export function hasClientWork(t: ClientTripInMaking, copied?: string): boolean {
  const { plan } = t;
  return plan?.src === "import" || plan?.src === "later" || (plan?.src === "copy" && plan.trip.id !== copied) || !!t.pasted.trim() || !!t.names.trim() || (t.own && !!t.name.trim()) || t.touched;
}

/** What was kept, as it can go on now: a first day that has gone is asked for again, and a trip to copy is taken as it is today. */
export function goOn(t: ClientTripInMaking, today: string, trips: Trip[]): ClientTripInMaking {
  const startDate = t.startDate && t.startDate >= today ? t.startDate : null;
  const plan = t.plan?.src === "copy" ? { ...t.plan, trip: trips.find((x) => x.id === (t.plan as { trip: Trip }).trip.id) ?? t.plan.trip } : t.plan;
  return { ...t, plan, startDate, step: t.step === "who" && !startDate && !t.unsure ? "when" : t.step };
}
