import type { ProFeature } from "./paywall";
import { isProActive, PEOPLE_LIMIT, tripHasPro, type Entitlement, type PlanTrip } from "./plans";

/**
 * Which tickets the paywall offers, which one is ticked first, and what must be said beside one before it is bought.
 * Pure: the prices and what each plan includes are in lib/plans.ts.
 *
 * A Trip Pass and Orbit Pro leave photo sharing at PEOPLE_LIMIT.normal people. On a trip more people than that have
 * joined, only a Big Group Pass lets photos be shared, so it comes first there and the other two say what they don't do.
 */

export type TicketKind = "pass" | "big" | "pro";

/** "profile": opened from Profile, for no trip in particular */
export type PaywallReason = "new-trip" | "unlock" | "profile";

export interface TicketOffer {
  kind: TicketKind;
  /** Paid for already: Orbit Pro is running, or this many passes are left */
  have: number;
  /** This many people have joined, and with this ticket they still can't share photos */
  tooMany?: number;
}

export interface Offer {
  tickets: TicketOffer[];
  first: TicketKind;
}

type OfferTrip = PlanTrip & { memberUserIds: string[]; agency?: unknown };

export function offerFor(o: { reason: PaywallReason; feature?: ProFeature; /** A client trip */ big?: boolean; trip?: OfferTrip | null; entitlement: Entitlement | null; now?: number }): Offer {
  const now = o.now ?? Date.now();
  const have = (kind: TicketKind) => (kind === "pro" ? (isProActive(o.entitlement, now) ? 1 : 0) : Math.max(0, Math.floor((kind === "big" ? o.entitlement?.bigCredits : o.entitlement?.passCredits) ?? 0)));
  const ticket = (kind: TicketKind, tooMany?: number): TicketOffer => ({ kind, have: have(kind), ...(tooMany && kind !== "big" ? { tooMany } : {}) });
  const only = (kind: TicketKind): Offer => ({ tickets: [ticket(kind)], first: kind });

  const trip = o.reason === "unlock" ? o.trip : null;
  // Trips from before the limits have none on people, so a bigger pass adds nothing
  const joined = trip?.memberUserIds.length ?? 0;
  const over = !!trip && (trip.terms ?? 0) >= 2 && !trip.big && joined > PEOPLE_LIMIT.normal;
  const clientTrip = !!trip?.agency && (trip.terms ?? 0) >= 2;
  // An unlocked trip only has more people to gain
  if (o.big || o.feature === "people" || clientTrip || (!!trip && tripHasPro(trip, now) && !trip.big)) return only("big");
  if (over && o.feature === "photos") return only("big");

  const pro = have("pro") > 0;
  if (over) {
    // Pro that is running does everything a pass does, at no cost
    const others: TicketOffer[] = pro ? [ticket("pro", joined)] : [ticket("pass", joined), ticket("pro", joined)];
    // Opened for a thing the smaller ones give too (an import, the video): those stay first, as they cost less
    const small = o.feature === "ai_import" || o.feature === "late_ai" || o.feature === "video_hd";
    const tickets = small ? [...others, ticket("big")] : [ticket("big"), ...others];
    return { tickets, first: tickets[0].kind };
  }
  if (o.reason !== "profile") {
    if (pro) return only("pro");
    if (have("pass") > 0) return only("pass");
  }
  return { tickets: [ticket("pass"), ticket("pro")], first: "pass" };
}

/** The trips this person made that Orbit Pro covers and that are still locked: each is unlocked with Pro at no cost. */
export function lockedOwnTrips<T extends PlanTrip & { ownerId: string; agency?: unknown }>(trips: T[], uid: string, now = Date.now()): T[] {
  return trips.filter((t) => t.ownerId === uid && !t.agency && !tripHasPro(t, now));
}
