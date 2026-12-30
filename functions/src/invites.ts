import { HttpsError, onCall } from "firebase-functions/https";
import { makeLimiter, type InviteOp } from "../../lib/invites";
import { db } from "./db";
import { codeArg, InviteError, inviteOps, str } from "./inviteOps";
import { invitePush, type InviteEvent } from "../../lib/notify";
import type { Trip } from "../../lib/types";
import { countingMisses, durableLimiter, overLimit } from "./limits";
import { pushTo } from "./push";

/**
 * Tells people by notification that someone joined, asked to join, or was let in (lib/notify.ts invitePush).
 * It never fails the join it follows: whatever goes wrong is logged and the join stands.
 */
async function announce(event: InviteEvent, tripId: string, subject: string): Promise<void> {
  try {
    const trip = (await db().collection("trips").doc(tripId).get()).data() as Trip | undefined;
    const msg = trip && invitePush(event, trip, subject);
    if (!msg) return;
    const sent = await pushTo(msg.to, { title: msg.title, body: msg.body, data: { tripId, tab: msg.tab, open: msg.open ?? "" }, tag: `${tripId}-${event}` });
    if (sent === 0) console.warn(`invite: "${event}" on trip ${tripId} reached no phone: none of ${msg.to.length} people has notifications turned on`);
  } catch (e) {
    console.error(`invite: announcing "${event}" on trip ${tripId} failed`, e);
  }
}

/**
 * invite: everything that adds someone to a trip, which the app's security
 * rules don't allow from a phone. One callable, `op` picks the action:
 *
 *   register {tripId}                        member: make sure the trip's code is registered and unique
 *   lookup   {code}                          anyone signed in: preview of the trip behind a code
 *   peek     {code}                          anyone, signed out too: name, dates, places and first names
 *   join     {tripId, code, claimMemberId?}  open trips
 *   request  {tripId, code}                  approval-only trips
 *   approve / decline {tripId, userId}       owner
 *   withdraw {tripId}                        the requester
 *   rotate   {tripId}                        owner: a new code; links with the old one stop working
 *   handover {tripId, userId}                owner of a friends' trip: someone on it runs it from now on
 */

const lookups = makeLimiter(20, 10 * 60_000);
const writes = makeLimiter(30, 10 * 60_000);
/**
 * An organiser letting people in: a full bus can ask within minutes. Only they can do it, on their own trip, and it
 * tells nobody anything about a code, so memory is enough.
 */
const decisions = makeLimiter(400, 10 * 60_000);
/** By address, for people who haven't signed in: looks under way at once, and codes that found nothing (limits.ts countingMisses) */
const peeks = makeLimiter(60, 10 * 60_000);
// The same limits, kept in the database, so they hold across instances and cold starts (limits.ts)
const lookupsKept = durableLimiter(db, "lookup", 20, 10 * 60_000);
const writesKept = durableLimiter(db, "write", 30, 10 * 60_000);
const peeksKept = durableLimiter(db, "peek", 15, 10 * 60_000);

export const invite = onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 30, maxInstances: 5 }, async (req) => {
  const uid = req.auth?.uid;
  if ((req.data as { op?: string } | undefined)?.op === "peek") {
    try {
      const code = codeArg((req.data as { code?: unknown }).code);
      const looked = await countingMisses(peeks, peeksKept, uid ?? req.rawRequest.ip ?? "?", () => inviteOps(db()).peek(code), (r) => !r.peek);
      if (!looked) throw new HttpsError("resource-exhausted", "Too many codes tried — wait a few minutes");
      return looked.found;
    } catch (e) {
      if (e instanceof InviteError) throw new HttpsError(e.code, e.message);
      throw e;
    }
  }
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to join a trip");
  const token = (req.auth?.token ?? {}) as Record<string, unknown>;
  const data = (req.data ?? {}) as Record<string, unknown>;
  const op = data.op as InviteOp;
  const over = op === "lookup" ? await overLimit(lookups, lookupsKept, uid) : op === "approve" || op === "decline" ? decisions.hit(uid) : op !== "register" && (await overLimit(writes, writesKept, uid));
  if (over) {
    throw new HttpsError("resource-exhausted", op === "lookup" ? "Too many codes tried — wait a few minutes" : "Too many changes — wait a few minutes");
  }

  const ops = inviteOps(db());
  try {
    switch (op) {
      case "register":
        return await ops.register(uid, str(data.tripId, "trip"));
      case "lookup":
        return await ops.lookup(uid, codeArg(data.code));
      case "join": {
        const res = await ops.join(uid, token, str(data.tripId, "trip"), codeArg(data.code), typeof data.claimMemberId === "string" ? data.claimMemberId : null);
        if (res.joined) await announce("joined", res.tripId, uid);
        return { tripId: res.tripId };
      }
      case "request": {
        const res = await ops.request(uid, token, str(data.tripId, "trip"), codeArg(data.code));
        if (res.status === "pending") await announce("request", str(data.tripId, "trip"), uid);
        return res;
      }
      case "approve":
      case "decline": {
        const res = await ops.decide(uid, str(data.tripId, "trip"), str(data.userId, "user"), op === "approve");
        if (res.approved) await announce("approved", str(data.tripId, "trip"), str(data.userId, "user"));
        return { ok: true };
      }
      case "withdraw":
        return await ops.withdraw(uid, str(data.tripId, "trip"));
      case "rotate":
        return await ops.rotate(uid, str(data.tripId, "trip"));
      case "handover":
        return await ops.handover(uid, str(data.tripId, "trip"), str(data.userId, "user"));
      default:
        throw new InviteError("invalid-argument", "Unknown invite action");
    }
  } catch (e) {
    if (e instanceof InviteError) throw new HttpsError(e.code, e.message);
    throw e;
  }
});
