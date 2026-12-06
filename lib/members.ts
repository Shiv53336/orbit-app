import { newId } from "./ids";
import { MEMBER_COLORS, type AppUser, type Member, type Trip, type UserId } from "./types";

/**
 * Trip membership rules shared by the app (LocalRepository) and the server
 * (the invite Cloud Function). Pure: no storage, no browser APIs.
 */

export function nextColor(members: Member[]) {
  const used = new Set(members.map((m) => m.color));
  return MEMBER_COLORS.find((c) => !used.has(c)) ?? MEMBER_COLORS[members.length % MEMBER_COLORS.length];
}

/**
 * Adds user to trip: takes the requested traveler slot, else an unjoined slot
 * with the same name (case-insensitive), else appends a new member.
 */
export function addMember(t: Trip, user: Pick<AppUser, "id" | "name" | "upiId">, claimMemberId: string | null): Trip {
  if (t.memberUserIds.includes(user.id)) return t;
  const free = (m: Member) => m.userId === null;
  const slot =
    (claimMemberId ? t.members.find((m) => m.id === claimMemberId && free(m)) : undefined) ??
    t.members.find((m) => free(m) && m.name.trim().toLowerCase() === user.name.trim().toLowerCase());
  const upiId = user.upiId ?? null;
  const members = slot
    ? t.members.map((m) => (m.id === slot.id ? { ...m, userId: user.id, upiId: upiId ?? m.upiId ?? null } : m))
    : [...t.members, { id: newId(), name: user.name, color: nextColor(t.members), userId: user.id, role: "member" as const, upiId }];
  return { ...t, members, memberUserIds: [...t.memberUserIds, user.id] };
}

/** The trip after its admin removes someone: their slot stays (so old expenses and photos still show a name), their access goes. */
export function withoutMemberAccess(trip: Pick<Trip, "members" | "memberUserIds" | "ownerId">, userId: UserId): Pick<Trip, "members" | "memberUserIds"> {
  if (userId === trip.ownerId) throw new Error("The trip's admin can't be removed");
  return {
    members: trip.members.map((m) => (m.userId === userId ? { ...m, userId: null, upiId: null } : m)),
    memberUserIds: trip.memberUserIds.filter((id) => id !== userId),
  };
}
