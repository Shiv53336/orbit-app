import { HttpsError, onCall } from "firebase-functions/https";
import { makeLimiter, type InviteOp } from "../../lib/invites";
import { db } from "./db";
import { codeArg, InviteError, inviteOps, str } from "./inviteOps";
import { durableLimiter, overLimit } from "./limits";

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
 */

const lookups = makeLimiter(20, 10 * 60_000);
const writes = makeLimiter(30, 10 * 60_000);
/** By address, for people who haven't signed in. A whole hostel can share one, so it's not much lower. */
const peeks = makeLimiter(15, 10 * 60_000);
// The same limits, kept in the database, so they hold across instances and cold starts (limits.ts)
const lookupsKept = durableLimiter(db, "lookup", 20, 10 * 60_000);
const writesKept = durableLimiter(db, "write", 30, 10 * 60_000);
const peeksKept = durableLimiter(db, "peek", 15, 10 * 60_000);

export const invite = onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 30, maxInstances: 5 }, async (req) => {
  const uid = req.auth?.uid;
  if ((req.data as { op?: string } | undefined)?.op === "peek") {
    if (await overLimit(peeks, peeksKept, uid ?? req.rawRequest.ip ?? "?")) throw new HttpsError("resource-exhausted", "Too many codes tried — wait a few minutes");
    try {
      return await inviteOps(db()).peek(codeArg((req.data as { code?: unknown }).code));
    } catch (e) {
      if (e instanceof InviteError) throw new HttpsError(e.code, e.message);
      throw e;
    }
  }
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to join a trip");
  const token = (req.auth?.token ?? {}) as Record<string, unknown>;
  const data = (req.data ?? {}) as Record<string, unknown>;
  const op = data.op as InviteOp;
  if (op === "lookup" ? await overLimit(lookups, lookupsKept, uid) : op !== "register" && (await overLimit(writes, writesKept, uid))) {
    throw new HttpsError("resource-exhausted", op === "lookup" ? "Too many codes tried — wait a few minutes" : "Too many changes — wait a few minutes");
  }

  const ops = inviteOps(db());
  try {
    switch (op) {
      case "register":
        return await ops.register(uid, str(data.tripId, "trip"));
      case "lookup":
        return await ops.lookup(uid, codeArg(data.code));
      case "join":
        return await ops.join(uid, token, str(data.tripId, "trip"), codeArg(data.code), typeof data.claimMemberId === "string" ? data.claimMemberId : null);
      case "request":
        return await ops.request(uid, token, str(data.tripId, "trip"), codeArg(data.code));
      case "approve":
      case "decline":
        return await ops.decide(uid, str(data.tripId, "trip"), str(data.userId, "user"), op === "approve");
      case "withdraw":
        return await ops.withdraw(uid, str(data.tripId, "trip"));
      case "rotate":
        return await ops.rotate(uid, str(data.tripId, "trip"));
      default:
        throw new InviteError("invalid-argument", "Unknown invite action");
    }
  } catch (e) {
    if (e instanceof InviteError) throw new HttpsError(e.code, e.message);
    throw e;
  }
});
