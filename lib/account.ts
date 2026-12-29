import { APP_ID } from "./legal";
import { PRODUCTS } from "./plans";
import type { Trip, UserId } from "./types";

/**
 * What deleting an account does to one trip it touches. Pure, shared by the
 * deleteAccount Cloud Function and its tests.
 *
 * - Sole member (always the owner): the whole trip goes.
 * - Shared trip: the user leaves. Their traveller slot stays as a name-only
 *   member (like leaving), so expense history still balances, but their UPI ID
 *   is removed. If they owned the trip, the next joined member becomes owner.
 * - An agency's trip is different: it holds the clients' payments, phone numbers, emergency contacts,
 *   signed health forms and the incident log, which the people who run it can read. When the agency
 *   (or whoever owns the trip) goes, it passes only to a tour leader the agency named. With no
 *   leader left the whole trip goes: it is never handed to a client. A leader who leaves stops being one.
 * - Not a member: only a pending join request of theirs is removed.
 */
export type Departure =
  | { kind: "delete" }
  | { kind: "update"; patch: Pick<Trip, "members" | "memberUserIds" | "ownerId" | "joinRequests"> & Partial<Pick<Trip, "agency">> }
  | { kind: "none" };

export function planDeparture(trip: Trip, uid: UserId): Departure {
  const requests = trip.joinRequests ?? [];
  const joinRequests = requests.filter((r) => r.userId !== uid);

  if (!trip.memberUserIds.includes(uid)) {
    if (joinRequests.length === requests.length) return { kind: "none" };
    return { kind: "update", patch: { members: trip.members, memberUserIds: trip.memberUserIds, ownerId: trip.ownerId, joinRequests } };
  }

  const others = trip.memberUserIds.filter((id) => id !== uid);
  if (others.length === 0) return { kind: "delete" };

  const agency = trip.agency ?? null;
  const leaders = (agency?.leaders ?? []).filter((id) => id !== uid && others.includes(id));
  const ownerLeaves = trip.ownerId === uid;
  if (agency && ownerLeaves && leaders.length === 0) return { kind: "delete" };

  const ownerId = !ownerLeaves ? trip.ownerId : agency ? leaders[0] : (trip.members.find((m) => m.userId && others.includes(m.userId))?.userId ?? others[0]);
  // The agency's own account on the trip follows its new owner; nobody is left named as a leader who has gone or now owns it
  const nextAgency = agency
    ? { ...agency, ownerId: agency.ownerId === uid ? ownerId : agency.ownerId, ...(agency.leaders ? { leaders: leaders.filter((id) => id !== ownerId || trip.ownerId !== uid) } : {}) }
    : null;
  const agencyChanged = !!agency && JSON.stringify(nextAgency) !== JSON.stringify(agency);

  const members = trip.members.map((m) => {
    if (m.userId === uid) return { ...m, userId: null, upiId: null, role: "member" as const };
    if (m.userId === ownerId) return { ...m, role: "owner" as const };
    return m;
  });

  return { kind: "update", patch: { members, memberUserIds: others, ownerId, joinRequests, ...(agencyChanged && nextAgency ? { agency: nextAgency } : {}) } };
}

/** What deleting the account does to this person's trips, to say before they do it: planDeparture's own answers, by trip. */
export interface LeavesBehind {
  /** Gone, and nobody else is on them */
  alone: Trip[];
  /** Gone for everyone on them: client trips with no tour leader to take over */
  forAll: Trip[];
  /** Someone else runs them afterwards */
  passed: { trip: Trip; to: string }[];
  /** They stay as they are, without this person */
  left: Trip[];
}

export function leavesBehind(trips: Trip[], uid: UserId): LeavesBehind {
  const out: LeavesBehind = { alone: [], forAll: [], passed: [], left: [] };
  for (const trip of trips) {
    const d = planDeparture(trip, uid);
    if (d.kind === "delete") (trip.memberUserIds.length > 1 ? out.forAll : out.alone).push(trip);
    else if (d.kind === "update" && trip.memberUserIds.includes(uid)) {
      if (d.patch.ownerId === trip.ownerId) out.left.push(trip);
      else out.passed.push({ trip, to: trip.members.find((m) => m.userId === d.patch.ownerId)?.name ?? "Someone else" });
    }
  }
  return out;
}

/** The exact text the user types to confirm; the function refuses anything else. */
export const DELETE_CONFIRMATION = "DELETE";

/**
 * What a person should hear before they delete their account, from what they have bought (lib/plans Entitlement).
 * Deleting the account can't cancel an Orbit Pro subscription: that lives in Google Play and goes on charging
 * until they cancel it there. Passes they bought and haven't used are gone with the account.
 */
export function deletionWarnings(ent: { proUntil?: number; passCredits?: number; bigCredits?: number } | null | undefined, now = Date.now()): { pro: boolean; passes: number } {
  return { pro: !!ent?.proUntil && ent.proUntil > now, passes: Math.max(0, ent?.passCredits ?? 0) + Math.max(0, ent?.bigCredits ?? 0) };
}

/** Google Play's own page for cancelling a subscription, open at Orbit Pro. */
export const PLAY_SUBSCRIPTIONS_URL = `https://play.google.com/store/account/subscriptions?sku=${PRODUCTS.pro}&package=${APP_ID}`;

/**
 * Deleting an account asks for a sign-in made in the last few minutes. A phone left unlocked, or a session
 * opened weeks ago, was enough to erase everything by typing one word; the person holding the phone now has
 * to be able to sign in as its owner.
 */
export const RECENT_SIGN_IN_MS = 15 * 60_000;
export const RECENT_SIGN_IN_REASON = "recent-login";

/** `authTimeSec` is the sign-in time the server reads from the session (seconds). */
export function signedInRecently(authTimeSec: unknown, now: number): boolean {
  const at = Number(authTimeSec) * 1000;
  return Number.isFinite(at) && at > 0 && now - at < RECENT_SIGN_IN_MS && at - now < 5 * 60_000;
}

/** Whether a refused deletion only wants a fresh sign-in. */
export function wantsFreshSignIn(err: unknown): boolean {
  return (err as { details?: { reason?: string } } | null)?.details?.reason === RECENT_SIGN_IN_REASON;
}

