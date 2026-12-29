import { newId } from "./ids";
import { NAME_MAX, nameOverlap, sameName } from "./names";
import { movePay } from "./pay/plan";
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
 * The place on the list a person joining under this name should take, or undefined when it isn't clear.
 * The same name wins, whatever its capitals, spacing or title ("Mrs. Asha KULKARNI" is "asha kulkarni").
 * Next comes the one free name that holds every word of theirs, or the other way round, when at least two
 * words agree: "Wan Nur Aisyah" takes "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli". Two names that fit
 * equally well are left for the organiser to link.
 */
export function slotFor(members: Member[], name: string): Member | undefined {
  const free = members.filter((m) => m.userId === null);
  const exact = free.find((m) => sameName(m.name, name));
  if (exact) return exact;
  const close = free.filter((m) => nameOverlap(m.name, name) >= 2);
  return close.length === 1 ? close[0] : undefined;
}

/**
 * Adds user to trip: takes the requested traveler slot, else the unjoined slot
 * with their name (slotFor), else appends a new member.
 *
 * On an agency's trip nobody takes a name on the list by joining, whatever they ask for or call themselves:
 * a name there carries that client's tickets, payments and room. They join beside the list and the agency
 * links them (linkMember).
 */
export function addMember(t: Trip, user: Pick<AppUser, "id" | "name" | "upiId">, claimMemberId: string | null, now = Date.now()): Trip {
  if (t.memberUserIds.includes(user.id)) return t;
  const free = (m: Member) => m.userId === null;
  const slot = t.agency ? undefined : ((claimMemberId ? t.members.find((m) => m.id === claimMemberId && free(m)) : undefined) ?? slotFor(t.members, user.name));
  const upiId = user.upiId ?? null;
  const members = slot
    ? t.members.map((m) => (m.id === slot.id ? { ...m, userId: user.id, upiId: upiId ?? m.upiId ?? null, joinedAt: now } : m))
    : [...t.members, { id: newId(), name: user.name.slice(0, NAME_MAX), color: nextColor(t.members), userId: user.id, role: "member" as const, upiId, joinedAt: now }];
  return { ...t, members, memberUserIds: [...t.memberUserIds, user.id] };
}

export interface LinkHint {
  /** Someone who joined under their own name and is not one of the names on the list */
  joined: Member;
  /** The name on the list they are most likely to be */
  listed: Member;
}

/**
 * People who joined beside the list instead of taking their place on it, each with the unjoined name they most
 * likely are: the same first name, or one name inside the other. The organiser links them in one tap.
 * `skip` holds user ids that run the trip (the agency, its tour leaders).
 */
export function linkHints(members: Member[], skip: UserId[] = []): LinkHint[] {
  const free = members.filter((m) => m.userId === null);
  const out: LinkHint[] = [];
  const taken = new Set<string>();
  for (const joined of members) {
    if (!joined.userId || skip.includes(joined.userId)) continue;
    const best = free
      .filter((m) => !taken.has(m.id))
      .map((m) => ({ m, n: sameName(m.name, joined.name) ? 99 : nameOverlap(m.name, joined.name) }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n);
    // Two names that fit equally well: not a hint, the organiser picks by hand
    if (!best.length || (best[1] && best[1].n === best[0].n)) continue;
    taken.add(best[0].m.id);
    out.push({ joined, listed: best[0].m });
  }
  return out;
}

/**
 * Makes one person of a name on the list and someone who joined beside it. They keep the account and whatever
 * they added in the app (their member id), and take the name, payments, room, roll-call tick and record kept
 * for the name on the list, which then leaves the list. Returns only the parts of the trip that change.
 */
export function linkMember(trip: Pick<Trip, "members" | "people" | "pay" | "stays" | "rollCall" | "groups">, listedId: string, joinedId: string): Partial<Pick<Trip, "members" | "people" | "pay" | "stays" | "rollCall" | "groups">> {
  const listed = trip.members.find((m) => m.id === listedId && m.userId === null);
  const joined = trip.members.find((m) => m.id === joinedId && m.userId !== null);
  if (!listed || !joined) return {};
  const swap = (ids: string[]) => [...new Set(ids.map((id) => (id === listedId ? joinedId : id)))];
  // They stand where the name stood, so the list keeps its order
  const members = trip.members.filter((m) => m.id !== joinedId).map((m) => (m.id === listedId ? { ...joined, name: listed.name, was: [...(joined.was ?? []), ...(listed.was ?? []), listedId] } : m));
  const out: Partial<Pick<Trip, "members" | "people" | "pay" | "stays" | "rollCall" | "groups">> = { members };
  const kept = trip.people?.[listedId];
  if (kept) {
    const own = trip.people?.[joinedId];
    out.people = {
      ...trip.people,
      [joinedId]: { phone: kept.phone || own?.phone || "", food: kept.food || own?.food || "", emergency: kept.emergency || own?.emergency || "", idReceived: kept.idReceived || !!own?.idReceived },
      [listedId]: { phone: "", food: "", emergency: "", idReceived: false },
    };
  }
  const pay = trip.pay ? movePay(trip.pay, listedId, joinedId) : null;
  if (pay) out.pay = pay;
  if (trip.stays?.some((s) => s.rooms.some((r) => r.members.includes(listedId)))) {
    out.stays = trip.stays.map((s) => {
      // Their own room choice gives way to the one the organiser made for the name
      const placed = s.rooms.some((r) => r.members.includes(listedId));
      return { ...s, rooms: s.rooms.map((r) => ({ ...r, members: swap(placed ? r.members.filter((id) => id !== joinedId) : r.members) })) };
    });
  }
  if (trip.rollCall?.here.includes(listedId) || trip.rollCall?.away?.includes(listedId)) out.rollCall = { ...trip.rollCall, here: swap(trip.rollCall.here), ...(trip.rollCall.away ? { away: swap(trip.rollCall.away) } : {}) };
  // Their bus and family follow too
  if (trip.groups?.some((g) => g.members.includes(listedId))) out.groups = trip.groups.map((g) => (g.members.includes(listedId) ? { ...g, members: swap(g.members.filter((id) => id !== joinedId)) } : g));
  return out;
}

/** The trip after its admin removes someone, or they leave: their slot stays (so old expenses and photos still show a name), their access goes. A tour leader stops being one, or joining again would hand them back the group's payments and health answers. */
export function withoutMemberAccess(trip: Pick<Trip, "members" | "memberUserIds" | "ownerId" | "agency">, userId: UserId): Pick<Trip, "members" | "memberUserIds"> & Partial<Pick<Trip, "agency">> {
  if (userId === trip.ownerId) throw new Error("The organiser can't be removed");
  return {
    members: trip.members.map((m) => (m.userId === userId ? { ...m, userId: null, upiId: null } : m)),
    memberUserIds: trip.memberUserIds.filter((id) => id !== userId),
    ...(trip.agency?.leaders?.includes(userId) ? { agency: { ...trip.agency, leaders: trip.agency.leaders.filter((id) => id !== userId) } } : {}),
  };
}

/**
 * A friends' trip goes to someone else on it: they run it from now on, and the one who did stays on as everyone else.
 * A trip that has Pro from the one who made it keeps it from them (Trip.proBy), as before. Null when it can't be done.
 */
export function handOver(trip: Trip, to: UserId): Partial<Trip> | null {
  if (trip.agency || to === trip.ownerId || !trip.memberUserIds.includes(to) || !trip.members.some((m) => m.userId === to)) return null;
  return {
    ownerId: to,
    members: trip.members.map((m) => (m.userId === to ? { ...m, role: "owner" as const } : m.role === "owner" ? { ...m, role: "member" as const } : m)),
    ...(trip.lookers?.includes(to) ? { lookers: trip.lookers.filter((id) => id !== to) } : {}),
    ...(trip.plan === "pro" && !trip.proBy ? { proBy: trip.ownerId } : {}),
  };
}

type Listed = Pick<Trip, "members" | "people" | "stays" | "groups">;

/**
 * Takes a name off the list everywhere it counts: the list itself, their room at each hotel, their bus and family,
 * and the record kept for them. What they paid stays on the payment record (it stops counting with the name, and
 * counts again if the removal is undone), as do the forms they signed. Returns only the parts that change.
 */
export function withoutMember(trip: Listed, memberId: string): Partial<Listed> {
  const out: Partial<Listed> = { members: trip.members.filter((m) => m.id !== memberId) };
  const drop = (ids: string[]) => ids.filter((id) => id !== memberId);
  if (trip.people?.[memberId]) out.people = { ...trip.people, [memberId]: { phone: "", food: "", emergency: "", idReceived: false } };
  if (trip.stays?.some((s) => s.rooms.some((r) => r.members.includes(memberId))))
    out.stays = trip.stays.map((s) => (s.rooms.some((r) => r.members.includes(memberId)) ? { ...s, rooms: s.rooms.map((r) => (r.members.includes(memberId) ? { ...r, members: drop(r.members) } : r)) } : s));
  if (trip.groups?.some((g) => g.members.includes(memberId))) out.groups = trip.groups.map((g) => (g.members.includes(memberId) ? { ...g, members: drop(g.members) } : g));
  return out;
}

/** The parts of the trip `withoutMember` changed, as they were before it: for Undo. */
export function putBack(before: Listed, removed: Partial<Listed>): Partial<Listed> {
  return Object.fromEntries((Object.keys(removed) as (keyof Listed)[]).map((k) => [k, before[k]]));
}
