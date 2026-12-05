import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { makeInviteCode, normalizeCode } from "../../lib/ids";
import { previewTrip, withoutRequest, withRequest, type JoinRequestRecord } from "../../lib/invites";
import { addMember } from "../../lib/members";
import type { JoinRequest, Trip } from "../../lib/types";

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
    const email = typeof d.email === "string" ? d.email : typeof token.email === "string" ? token.email : null;
    const name = (typeof d.name === "string" && d.name.trim()) || tokenName.trim() || (email ? email.split("@")[0] : "Traveller");
    return { id: uid, name: name.slice(0, 60), email, upiId: typeof d.upiId === "string" ? d.upiId : null };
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
    if ((await resolveCode(code)) !== tripId) throw new InviteError("not-found", "That invite code doesn't match this orbit — open the invite again");
  }

  async function register(uid: string, tripId: string): Promise<{ code: string }> {
    return db.runTransaction(async (tx) => {
      const tripSnap = await tx.get(trips().doc(tripId));
      if (!tripSnap.exists) throw new InviteError("not-found", "This orbit no longer exists");
      const t = tripSnap.data() as Trip;
      if (!t.memberUserIds.includes(uid)) throw new InviteError("permission-denied", "Only members can share this orbit");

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

  async function lookup(uid: string, code: string): Promise<{ trip: Trip | null }> {
    const tripId = await resolveCode(code);
    if (!tripId) return { trip: null };
    const snap = await trips().doc(tripId).get();
    return { trip: snap.exists ? previewTrip(snap.data() as Trip, uid) : null };
  }

  async function join(uid: string, token: Record<string, unknown>, tripId: string, code: string, claim: string | null): Promise<{ tripId: string }> {
    await checkCode(tripId, code);
    const me = await profileOf(uid, token);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      if (!snap.exists) throw new InviteError("not-found", "This orbit no longer exists");
      const t = snap.data() as Trip;
      if (t.memberUserIds.includes(uid)) return;
      if ((t.joinPolicy ?? "open") === "approval") throw new InviteError("failed-precondition", "This orbit needs the admin's approval to join");
      const next = withoutRequest(addMember(t, me, claim), uid);
      tx.update(snap.ref, { members: next.members, memberUserIds: next.memberUserIds, joinRequests: next.joinRequests ?? [], updatedAt: Date.now() });
    });
    return { tripId };
  }

  async function request(uid: string, token: Record<string, unknown>, tripId: string, code: string): Promise<{ status: "member" | "pending" }> {
    await checkCode(tripId, code);
    const me = await profileOf(uid, token);
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      if (!snap.exists) throw new InviteError("not-found", "This orbit no longer exists");
      const t = snap.data() as Trip;
      if (t.memberUserIds.includes(uid)) return { status: "member" as const };
      const now = Date.now();
      const req: JoinRequest = { userId: uid, name: me.name, email: me.email, upiId: me.upiId, requestedAt: now };
      const next = withRequest(t, req);
      tx.update(snap.ref, { joinRequests: next.joinRequests ?? [], updatedAt: now });
      const record: JoinRequestRecord = { tripId, status: "pending", trip: previewTrip(next, uid), requestedAt: now, updatedAt: now };
      tx.set(requestRef(uid, tripId), record);
      return { status: "pending" as const };
    });
  }

  async function decide(owner: string, tripId: string, userId: string, approve: boolean): Promise<{ ok: true }> {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      if (!snap.exists) throw new InviteError("not-found", "This orbit no longer exists");
      const t = snap.data() as Trip;
      if (t.ownerId !== owner) throw new InviteError("permission-denied", "Only the trip admin can approve requests");
      const req = (t.joinRequests ?? []).find((r) => r.userId === userId);
      if (!req) return;
      const now = Date.now();
      const next = withoutRequest(approve ? addMember(t, { id: req.userId, name: req.name, upiId: req.upiId ?? null }, null) : t, userId);
      tx.update(snap.ref, { members: next.members, memberUserIds: next.memberUserIds, joinRequests: next.joinRequests ?? [], updatedAt: now });
      tx.set(requestRef(userId, tripId), { tripId, status: approve ? "approved" : "declined", trip: previewTrip(next, userId), updatedAt: now }, { merge: true });
    });
    return { ok: true };
  }

  async function withdraw(uid: string, tripId: string): Promise<{ ok: true }> {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(trips().doc(tripId));
      if (snap.exists) {
        const t = snap.data() as Trip;
        if ((t.joinRequests ?? []).some((r) => r.userId === uid)) tx.update(snap.ref, { joinRequests: withoutRequest(t, uid).joinRequests ?? [], updatedAt: Date.now() });
      }
      tx.delete(requestRef(uid, tripId));
    });
    return { ok: true };
  }

  return { register, lookup, join, request, decide, withdraw };
}
