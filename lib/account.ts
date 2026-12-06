import type { Trip, UserId } from "./types";

/**
 * What deleting an account does to one trip it touches. Pure, shared by the
 * deleteAccount Cloud Function and its tests.
 *
 * - Sole member (always the owner): the whole trip goes.
 * - Shared trip: the user leaves. Their traveller slot stays as a name-only
 *   member (like leaving), so expense history still balances, but their UPI ID
 *   is removed. If they owned the trip, the next joined member becomes owner.
 * - Not a member: only a pending join request of theirs is removed.
 */
export type Departure =
  | { kind: "delete" }
  | { kind: "update"; patch: Pick<Trip, "members" | "memberUserIds" | "ownerId" | "joinRequests"> }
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

  const ownerId = trip.ownerId === uid ? (trip.members.find((m) => m.userId && others.includes(m.userId))?.userId ?? others[0]) : trip.ownerId;

  const members = trip.members.map((m) => {
    if (m.userId === uid) return { ...m, userId: null, upiId: null, role: "member" as const };
    if (m.userId === ownerId) return { ...m, role: "owner" as const };
    return m;
  });

  return { kind: "update", patch: { members, memberUserIds: others, ownerId, joinRequests } };
}

/** The exact text the user types to confirm; the function refuses anything else. */
export const DELETE_CONFIRMATION = "DELETE";
