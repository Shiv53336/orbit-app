import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { makeInviteCode, normalizeCode } from "../../lib/ids";
import { maskEmail, peekOf, previewTrip, type InvitePeek, withoutRequest, withRequest, type JoinRequestRecord } from "../../lib/invites";
import { addMember, handOver } from "../../lib/members";
import { NAME_MAX } from "../../lib/names";
import type { JoinRequest, Trip } from "../../lib/types";
import { inTurn } from "./inTurn";

/**
 * The invite actions behind the `invite` callable (invites.ts), on an injected
 * Firestore so tests can run them against a fake. Throws InviteError; the
 * callable turns it into an HttpsError with the same code.
 */

export type InviteErrorCode = "invalid-argument" | "not-found" | "permission-denied" | "failed-precondition" | "resource-exhausted" | "aborted";

export class InviteError extends Error {
  constructor(
    readonly code: InviteErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function str(v: unknown, what: string): string {
  if (typeof v !== "string" || !v.trim() || v.length > 200) throw new InviteError("invalid-argument", `Missing ${what}`);
  return v.trim();
}

export function codeArg(v: unknown): string {
  const code = normalizeCode(str(v, "invite code"));
  if (!/^ORB-[A-Z0-9]{2,12}$/.test(code)) throw new InviteError("invalid-argument", "That doesn't look like an Orbit invite code");
  return code;
}

interface Profile {
  id: string;
  name: string;
  email: string | null;
  upiId: string | null;
}

export function inviteOps(db: Firestore) {
  const trips = () => db.collection("trips");
  const codes = () => db.collection("inviteCodes");
  const requestRef = (uid: string, tripId: string) => db.collection("users").doc(uid).collection("joinRequests").doc(tripId) as DocumentReference<JoinRequestRecord>;

  async function profileOf(uid: string, token: Record<string, unknown>): Promise<Profile> {
    const snap = await db.collection("users").doc(uid).get();
    const d = (snap.data() ?? {}) as { name?: unknown; email?: unknown; upiId?: unknown };
    const tokenName = typeof token.name === "string" ? token.name : "";
    // The address the admin sees on a join request is the one the sign-in proved. The profile's own field can be
    // written by its user, so anyone could ask to join as someone else's address.
    const email = typeof token.email === "string" && token.email && token.email_verified !== false ? token.email : null;
    const name = (typeof d.name === "string" && d.name.trim()) || tokenName.trim() || (email ? email.split("@")[0] : "Traveller");
    return { id: uid, name: name.slice(0, NAME_MAX), email, upiId: typeof d.upiId === "string" ? d.upiId : null };
  }

  /** The trip a code points to: the registry first, then (codes from before the registry) a lookup by field. */
  async function resolveCode(code: string): Promise<string | null> {
    const reg = await codes().doc(code).get();
    if (reg.exists) return (reg.data() as { tripId: string }).tripId;
    const found = await trips().where("code", "==", code).limit(2).get();
    if (found.size !== 1) return null;
    const tripId = found.docs[0].id;
    await codes()
      .doc(code)
      .create({ tripId, createdAt: Date.now() })
      .catch(() => undefined);
    return tripId;
  }

  async function checkCode(tripId: string, code: string) {
    if ((await resolveCode(code)) !== tripId) throw new InviteError("not-found", "That invite code doesn't match this trip — open the invite again");
  }

  async function register(uid: string, tripId: string): Promise<{ code: string }> {
    return db.runTransaction(async (tx) => {
      const tripSnap = await tx.get(trips().doc(tripId));
      if (!tripSnap.exists) throw new InviteError("not-found", "This trip no longer exists");
      const t = tripSnap.data() as Trip;
      if (!t.memberUserIds.includes(uid)) throw new InviteError("permission-denied", "Only members can share this trip");

      const current = await tx.get(codes().doc(t.code));
      if (!current.exists) {
        tx.create(codes().doc(t.code), { tripId, createdAt: Date.now() });
        return { code: t.code };
      }
      if ((current.data() as { tripId: string }).tripId === tripId) return { code: t.code };

      // Taken by another trip: give this one a fresh code.
      for (let i = 0; i < 8; i++) {
        const code = makeInviteCode(t.name);
        if ((await tx.get(codes().doc(code))).exists) continue;
        tx.create(codes().doc(code), { tripId, createdAt: Date.now() });
        tx.update(trips().doc(tripId), { code, updatedAt: Date.now() });
        return { code };
      }
      throw new InviteError("aborted", "Couldn't make an invite code — try again");
    });
  }

  /** The owner takes the old code out of use. People already on the trip stay; old links find nothing. */
  async function rotate(uid: string, tripId: string): Promise<{ code: string }> {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      if (!snap.exists) throw new InviteError("not-found", "This trip no longer exists");
      const t = snap.data() as Trip;
      if (t.ownerId !== uid) throw new InviteError("permission-denied", "Only the organiser can reset the invite link");
      const old = await tx.get(codes().doc(t.code));
      let code: string | null = null;
      for (let i = 0; i < 8 && !code; i++) {
        const c = makeInviteCode(t.name);
        if (c !== t.code && !(await tx.get(codes().doc(c))).exists) code = c;
      }
      if (!code) throw new InviteError("aborted", "Couldn't make a new code — try again");
      const now = Date.now();
      tx.create(codes().doc(code), { tripId, createdAt: now });
      if (old.exists && (old.data() as { tripId?: string }).tripId === tripId) tx.delete(old.ref);
      tx.update(snap.ref, { code, updatedAt: now });
      return { code };
    });
  }

  /** The organiser of a friends' trip lets someone on it run it (lib/members.ts handOver). The old one stays on the trip. */
  async function handover(uid: string, tripId: string, to: string): Promise<{ ok: true }> {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      if (!snap.exists) throw new InviteError("not-found", "This trip no longer exists");
      const t = snap.data() as Trip;
      if (t.ownerId !== uid) throw new InviteError("permission-denied", "Only the organiser can hand the trip over");
      if (t.agency) throw new InviteError("failed-precondition", "A client trip stays with its agency");
      const patch = handOver(t, to);
      if (!patch) throw new InviteError("failed-precondition", "They have to join the trip first");
      tx.update(snap.ref, { ...patch, updatedAt: Date.now() });
    });
    return { ok: true };
  }

  /**
   * Tickets the agency added for a traveller before they joined: now their account is known, so the
   * security rules can let them (and nobody else) read those.
   */
  async function handOverTickets(tripId: string, uid: string) {
    const t = (await trips().doc(tripId).get()).data() as Trip | undefined;
    const me = t?.members.find((m) => m.userId === uid);
    if (!t?.agency || !me) return;
    const found = await trips().doc(tripId).collection("tickets").where("forMemberId", "==", me.id).get();
    await Promise.all(found.docs.map((d) => d.ref.update({ forUid: uid })));
  }

  async function lookup(uid: string, code: string): Promise<{ trip: Trip | null }> {
    const tripId = await resolveCode(code);
    if (!tripId) return { trip: null };
    const snap = await trips().doc(tripId).get();
    return { trip: snap.exists ? previewTrip(snap.data() as Trip, uid) : null };
  }

  /** Before signing in: just enough to know it's the right trip. */
  async function peek(code: string): Promise<{ peek: InvitePeek | null }> {
    const tripId = await resolveCode(code);
    const snap = tripId ? await trips().doc(tripId).get() : null;
    return { peek: snap?.exists ? peekOf(snap.data() as Trip) : null };
  }

  async function join(uid: string, token: Record<string, unknown>, tripId: string, code: string, claim: string | null): Promise<{ tripId: string; joined?: boolean }> {
    await checkCode(tripId, code);
    const me = await profileOf(uid, token);
    /** False when they were on the trip already: a repeated call announces nothing */
    let joined = false;
    await inTurn(tripId, () =>
      db.runTransaction(async (tx) => {
        joined = false;
        const snap = await tx.get(trips().doc(tripId));
        if (!snap.exists) throw new InviteError("not-found", "This trip no longer exists");
        const t = snap.data() as Trip;
        if (t.memberUserIds.includes(uid)) return;
        if ((t.joinPolicy ?? "open") === "approval") throw new InviteError("failed-precondition", "The organiser says yes to each new person on this trip. Ask to join instead");
        // Someone the admin removed still has the old link: it lets them ask, not walk back in
        if ((t.removed ?? []).includes(uid)) throw new InviteError("failed-precondition", "The organiser removed you from this trip. Ask to join again and they can let you back in.");
        const next = withoutRequest(addMember(t, me, claim), uid);
        tx.update(snap.ref, { members: next.members, memberUserIds: next.memberUserIds, joinRequests: next.joinRequests ?? [], updatedAt: Date.now() });
        joined = true;
      }),
    );
    await handOverTickets(tripId, uid);
    return joined ? { tripId, joined } : { tripId };
  }

  async function request(uid: string, token: Record<string, unknown>, tripId: string, code: string): Promise<{ status: "member" | "pending" }> {
    await checkCode(tripId, code);
    const me = await profileOf(uid, token);
    return inTurn(tripId, () =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(trips().doc(tripId));
        if (!snap.exists) throw new InviteError("not-found", "This trip no longer exists");
        const t = snap.data() as Trip;
        if (t.memberUserIds.includes(uid)) return { status: "member" as const };
        const now = Date.now();
        // Kept on the trip, which every member reads: the name, and the address with its middle hidden. The
        // UPI ID is not written here at all; it is read from the person's own profile if they are let in.
        const req: JoinRequest = { userId: uid, name: me.name, email: maskEmail(me.email), requestedAt: now };
        const next = withRequest(t, req);
        tx.update(snap.ref, { joinRequests: next.joinRequests ?? [], updatedAt: now });
        const record: JoinRequestRecord = { tripId, status: "pending", trip: previewTrip(next, uid), requestedAt: now, updatedAt: now };
        tx.set(requestRef(uid, tripId), record);
        return { status: "pending" as const };
      }),
    );
  }

  async function decide(owner: string, tripId: string, userId: string, approve: boolean): Promise<{ ok: true; approved?: boolean }> {
    let approved = false;
    // Their UPI ID comes from their own profile now, not from the request on the trip
    const asked = approve ? ((await db.collection("users").doc(userId).get()).data() as { upiId?: unknown } | undefined) : undefined;
    const upiId = typeof asked?.upiId === "string" && asked.upiId ? asked.upiId : null;
    await inTurn(tripId, () =>
      db.runTransaction(async (tx) => {
        approved = false;
        const snap = await tx.get(trips().doc(tripId));
        if (!snap.exists) throw new InviteError("not-found", "This trip no longer exists");
        const t = snap.data() as Trip;
        if (t.ownerId !== owner) throw new InviteError("permission-denied", "Only the organiser can let people in");
        const req = (t.joinRequests ?? []).find((r) => r.userId === userId);
        if (!req) return;
        const now = Date.now();
        const next = withoutRequest(approve ? addMember(t, { id: req.userId, name: req.name, upiId: upiId ?? req.upiId ?? null }, null) : t, userId);
        // Approved: if the admin had removed them before, that is over
        const removed = approve && t.removed?.includes(userId) ? { removed: t.removed.filter((id) => id !== userId) } : {};
        tx.update(snap.ref, { members: next.members, memberUserIds: next.memberUserIds, joinRequests: next.joinRequests ?? [], ...removed, updatedAt: now });
        tx.set(requestRef(userId, tripId), { tripId, status: approve ? "approved" : "declined", trip: previewTrip(next, userId), updatedAt: now }, { merge: true });
        approved = approve;
      }),
    );
    if (approve) await handOverTickets(tripId, userId);
    return approved ? { ok: true, approved } : { ok: true };
  }

  async function withdraw(uid: string, tripId: string): Promise<{ ok: true }> {
    await inTurn(tripId, () =>
      db.runTransaction(async (tx) => {
        const snap = await tx.get(trips().doc(tripId));
        if (snap.exists) {
          const t = snap.data() as Trip;
          if ((t.joinRequests ?? []).some((r) => r.userId === uid)) tx.update(snap.ref, { joinRequests: withoutRequest(t, uid).joinRequests ?? [], updatedAt: Date.now() });
        }
        tx.delete(requestRef(uid, tripId));
      }),
    );
    return { ok: true };
  }

  return { register, rotate, handover, lookup, peek, join, request, decide, withdraw };
}
