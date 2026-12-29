import { HttpsError, onCall } from "firebase-functions/https";
import { makeLimiter } from "../../lib/invites";
import { buildPush, NOTIFY_KINDS, type NotifyKind } from "../../lib/notify";
import type { Trip } from "../../lib/types";
import { db } from "./db";
import { readWhenThere } from "./waitFor";
import { pushTo } from "./push";

/**
 * notify: tells the other people on a trip that something happened, as a phone notification.
 *
 *   {tripId, kind: "update"}               the agency's newest update
 *   {tripId, kind: "shift"}                someone moved the rest of a day (Running late)
 *   {tripId, kind: "expense", id}          a new expense
 *   {tripId, kind: "doc", id, count?}      a new shared file or ticket (count: how many were added together)
 *   {tripId, kind: "payment", id}          a settle-up marked as paid: told to the two people it is between
 *   {tripId, kind: "photos", id, count?}   photos added together (id: the last of them)
 *   {tripId, kind: "plan"}                 what the caller just changed in the plan (Trip.planLog)
 *   waited: true                           done with no signal, and told now that there is one
 *
 * The caller must be on the trip, and the words come from what is stored (lib/notify.ts),
 * never from the request. Phones register their address in users/{uid}.pushTokens.
 */

const sends = makeLimiter(40, 10 * 60_000);
const COLLECTION: Partial<Record<NotifyKind, string>> = { expense: "expenses", doc: "docs", payment: "payments", photos: "photos" };

export const notify = onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 30, maxInstances: 5 }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first");
  const data = (req.data ?? {}) as Record<string, unknown>;
  const kind = data.kind as NotifyKind;
  const tripId = typeof data.tripId === "string" ? data.tripId : "";
  if (!NOTIFY_KINDS.includes(kind) || !/^[a-z0-9]{6,40}$/i.test(tripId)) throw new HttpsError("invalid-argument", "Unknown notification");
  if (sends.hit(uid)) throw new HttpsError("resource-exhausted", "Too many notifications: wait a few minutes");

  const store = db();
  const snap = await store.collection("trips").doc(tripId).get();
  const trip = snap.data() as Trip | undefined;
  if (!trip || !trip.memberUserIds?.includes(uid)) throw new HttpsError("permission-denied", "You're not on this trip");

  let item: Record<string, unknown> | null = null;
  const sub = COLLECTION[kind];
  if (sub) {
    const id = typeof data.id === "string" ? data.id : "";
    if (!/^[A-Za-z0-9_-]{4,60}$/.test(id)) throw new HttpsError("invalid-argument", "Unknown item");
    const inTrip = store.collection("trips").doc(tripId);
    // The record may still be on its way from the phone that asked: look again for a few seconds (waitFor.ts)
    item = await readWhenThere<Record<string, unknown>>(async () => {
      const shared = (await inTrip.collection(sub).doc(id).get()).data();
      // A ticket for one traveller is kept apart from the shared files
      return shared ?? (kind === "doc" ? (await inTrip.collection("tickets").doc(id).get()).data() : undefined);
    });
    if (!item) console.warn(`notify: nothing sent, ${kind} ${id} of trip ${tripId} never arrived`);
  }
  const count = Math.min(kind === "photos" ? 500 : 10, Math.max(1, Math.floor(Number(data.count) || 1)));
  const msg = buildPush(kind, trip, uid, Date.now(), item, count, data.waited === true);
  if (!msg) {
    // Said in the log, so "notifications don't come" can be told apart from "there was nobody to tell"
    console.log(`notify: no message for ${kind} on trip ${tripId} (nobody else to tell, or nothing to say)`);
    return { sent: 0 };
  }

  try {
    const sent = await pushTo(msg.to, { title: msg.title, body: msg.body, data: { tripId, tab: msg.tab, open: msg.open ?? "" }, tag: `${tripId}-${kind}` });
    if (sent === 0) console.warn(`notify: ${kind} on trip ${tripId} reached no phone: none of ${msg.to.length} people has notifications turned on`);
    return { sent, people: msg.to.length };
  } catch (e) {
    console.error(`notify: sending ${kind} on trip ${tripId} failed`, e);
    throw new HttpsError("internal", "Couldn't send the notification");
  }
});
