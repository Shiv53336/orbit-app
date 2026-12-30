import { dropTitles } from "./names";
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

export type InviteOp = "register" | "lookup" | "join" | "request" | "approve" | "decline" | "withdraw" | "rotate" | "handover" | "peek";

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
 * dates, look and traveller names (to claim their slot; not on an agency's trip).
 * No stops, notes, UPI IDs or other people's user ids.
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
    // A client trip's travellers don't know each other, and a name on the agency's list is not for a joiner to pick:
    // someone who isn't in the trip sees only the organiser and themselves
    members: t.members
      .filter((m) => !t.agency || member || m.role === "owner" || m.userId === viewer)
      // Someone holding the code sees who has joined by first name only. A name nobody has joined as stays whole:
      // it is theirs to pick if it is them.
      .map((m) => ({ id: m.id, name: member || !m.userId || m.userId === viewer ? m.name : m.name.trim().split(/\s+/)[0], color: m.color, role: m.role, userId: m.userId === viewer ? viewer : m.userId ? JOINED : null })),
    // Someone the admin removed is shown the trip as approval-only, so their app offers "Request access"
    joinPolicy: (t.removed ?? []).includes(viewer) ? "approval" : (t.joinPolicy ?? "open"),
    joinRequests: own,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

/** What anyone holding the invite link sees before signing in: no ids, surnames, contacts or plan. */
export interface InvitePeek {
  name: string;
  startDate: string;
  dayCount: number;
  places: string[];
  /** First names, the organiser's first */
  people: string[];
  peopleCount: number;
  /** The organiser approves each person */
  approval: boolean;
  /** The travel agency running it */
  agency?: string;
}

export function peekOf(t: Trip): InvitePeek {
  const joined = t.members.filter((m) => m.userId).sort((a, b) => Number(b.role === "owner") - Number(a.role === "owner"));
  return {
    name: t.name,
    startDate: t.startDate,
    dayCount: t.days.length,
    places: [...new Set((t.destinations ?? []).map((d) => d.name.split(",")[0].trim()).filter(Boolean))].slice(0, 6),
    // A client trip's travellers don't know each other: only the agency is named
    people: t.agency ? [] : joined.slice(0, 5).map((m) => dropTitles(m.name).split(/\s+/)[0].slice(0, 20)),
    peopleCount: t.agency ? 0 : joined.length,
    approval: (t.joinPolicy ?? "open") === "approval",
    ...(t.agency ? { agency: t.agency.name } : {}),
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
    /** Takes back a try counted at `now`: it turned out to be no guess */
    undo(key: string, now: number) {
      const recent = hits.get(key);
      const i = recent?.lastIndexOf(now) ?? -1;
      if (i >= 0) recent!.splice(i, 1);
    },
    reset() {
      hits.clear();
    },
  };
}

/**
 * An address as it is kept on a join request: "k•••o@gmail.com". The trip's record is read by every member,
 * so the whole address of someone who only asked to join does not belong on it. With the name, this much
 * still lets the admin tell who is asking.
 */
export function maskEmail(email: string | null | undefined): string | null {
  const at = email?.lastIndexOf("@") ?? -1;
  if (!email || at < 1) return null;
  const local = email.slice(0, at);
  return `${local[0]}•••${local.length > 2 ? local[local.length - 1] : ""}${email.slice(at)}`;
}

