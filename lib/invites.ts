import type { JoinRequest, Trip, UserId } from "./types";

/**
 * Invites across phones. The server (functions/src/invites.ts) owns every write
 * that adds someone to a trip; these helpers are the pure parts, shared with the
 * app and unit-tested.
 *
 *   inviteCodes/{code}                    -> { tripId }  (server-only registry, keeps codes unique)
 *   trips/{tripId}.joinRequests           -> pending requests the owner sees
 *   users/{uid}/joinRequests/{tripId}     -> the requester's own view (read-only for them)
 */

export type InviteOp = "register" | "lookup" | "join" | "request" | "approve" | "decline" | "withdraw" | "rotate";

export type JoinRequestStatus = "pending" | "approved" | "declined";

/** users/{uid}/joinRequests/{tripId} */
export interface JoinRequestRecord {
  tripId: string;
  status: JoinRequestStatus;
  /** What the requester may see before they're in: previewTrip() */
  trip: Trip;
  requestedAt: number;
  updatedAt: number;
}

/** Stands in for other people's user ids in a preview. */
export const JOINED = "joined";

/**
 * What someone holding the invite code sees before joining: the trip's name,
 * dates, look and traveller names (to claim their slot). No stops, notes, UPI IDs
 * or other people's user ids.
 */
export function previewTrip(t: Trip, viewer: UserId): Trip {
  const member = t.memberUserIds.includes(viewer);
  const own = (t.joinRequests ?? []).filter((r) => r.userId === viewer);
  return {
    id: t.id,
    name: t.name,
    code: t.code,
    startDate: t.startDate,
    days: t.days.map(() => ({ title: "", stops: [] })),
    theme: t.theme,
    ...(t.badge ? { badge: t.badge } : {}),
    ownerId: t.ownerId === viewer ? viewer : JOINED,
    memberUserIds: member ? [viewer] : [],
    members: t.members.map((m) => ({ id: m.id, name: m.name, color: m.color, role: m.role, userId: m.userId === viewer ? viewer : m.userId ? JOINED : null })),
    joinPolicy: t.joinPolicy ?? "open",
    joinRequests: own,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

/** The trip as a requester sees it from their own request record. */
export function tripFromRequest(r: JoinRequestRecord, viewer: UserId): Trip {
  return r.status === "pending" ? r.trip : { ...r.trip, memberUserIds: r.status === "approved" ? [viewer] : [], joinRequests: [] };
}

export function withRequest(t: Trip, req: JoinRequest): Trip {
  if (t.memberUserIds.includes(req.userId) || (t.joinRequests ?? []).some((r) => r.userId === req.userId)) return t;
  return { ...t, joinRequests: [...(t.joinRequests ?? []), req] };
}

export function withoutRequest(t: Trip, userId: UserId): Trip {
  return { ...t, joinRequests: (t.joinRequests ?? []).filter((r) => r.userId !== userId) };
}

/** Short-term per-user limit for code lookups (per server instance), so codes can't be guessed in bulk. */
export function makeLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return {
    hit(key: string, now = Date.now()): boolean {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      const over = recent.length >= max;
      if (!over) recent.push(now);
      hits.set(key, recent);
      if (hits.size > 5000) hits.clear();
      return over;
    },
    reset() {
      hits.clear();
    },
  };
}
