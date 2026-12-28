import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { planDeparture } from "../../lib/account";
import type { Trip } from "../../lib/types";

/**
 * Everything deleteAccount (account.ts) removes, on injected services so tests
 * can run it against fakes. Safe to run again after a partial failure: the
 * Auth user goes last, so the person can sign in and retry.
 */
export interface AccountDeps {
  db: Firestore;
  /** Deletes every Cloud Storage object under a prefix. */
  deleteFiles(prefix: string): Promise<void>;
  /** Deletes one Cloud Storage object; a missing one is fine. */
  deleteFile(path: string): Promise<void>;
  /** Deletes the Firebase Auth user; a missing one is fine. */
  deleteUser(uid: string): Promise<void>;
}

export interface DeletionSummary {
  tripsDeleted: number;
  tripsLeft: number;
}

export async function deleteAccountData(uid: string, deps: AccountDeps): Promise<DeletionSummary> {
  const { db } = deps;
  const summary: DeletionSummary = { tripsDeleted: 0, tripsLeft: 0 };

  /** Applies the plan inside a transaction; returns the trip if it should be deleted. */
  async function depart(ref: DocumentReference): Promise<Trip | null> {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const t = snap.data() as Trip;
      const plan = planDeparture(t, uid);
      if (plan.kind === "delete") return t;
      if (plan.kind === "update") {
        tx.update(ref, { ...plan.patch, updatedAt: Date.now() });
        if (t.memberUserIds.includes(uid)) summary.tripsLeft++;
      }
      return null;
    });
  }

  async function deleteTrip(ref: DocumentReference, t: Trip) {
    await db.recursiveDelete(ref);
    const code = db.collection("inviteCodes").doc(t.code);
    const reg = await code.get();
    if (reg.exists && (reg.data() as { tripId?: string }).tripId === ref.id) await code.delete();
    await deps.deleteFiles(`trips/${ref.id}/`);
    if (t.badge?.kind === "photo") await deps.deleteFile(`badges/${t.badge.blobKey}`);
    summary.tripsDeleted++;
  }

  // Trips they're in: delete the solo ones, leave the shared ones.
  const mine = await db.collection("trips").where("memberUserIds", "array-contains", uid).get();
  for (const d of mine.docs) {
    const solo = await depart(d.ref);
    if (solo) await deleteTrip(d.ref, solo);
    // Their rating of an agency trip is theirs, so it goes too
    else {
      await d.ref.collection("feedback").doc(uid).delete();
      // And so do the forms they signed, every version: health answers, emergency contact and signature (lib/safetyFile).
      // A form they filled in for someone with no phone is that person's, and stays with the trip.
      const signed = await d.ref.collection("signed").where("forUid", "==", uid).get();
      for (const s of signed.docs) await s.ref.delete();
      // And a position they were sharing on it, if one is still stored (lib/location)
      await d.ref.collection("positions").doc(uid).delete();
      await d.ref.collection("beacons").doc(uid).delete();
      // and so is the agency's copy of their own payments, made for them to read
      await d.ref.collection("statements").doc(uid).delete();
    }
  }

  // Trips they asked to join: withdraw the request.
  const userRef = db.collection("users").doc(uid);
  const requests = await userRef.collection("joinRequests").get();
  for (const r of requests.docs) await depart(db.collection("trips").doc(r.id));

  // Their own data: profile, private vault entries, join-request records, AI import counter, private files.
  await db.recursiveDelete(userRef);
  await db.collection("importUsage").doc(uid).delete();
  await deps.deleteFiles(`users/${uid}/`);

  // What they bought (billingOps.ts). Their passes, Pro and counters go with the account; a trip id they had
  // reserved and never made goes too. The purchase and subscription records stay, without their id: the
  // records are what stop a used Google Play token from being redeemed again, and with no id on them a later
  // renewal or refund notice from Play finds no one and writes nothing back.
  await db.collection("entitlements").doc(uid).delete();
  const slots = await db.collection("tripSlots").where("uid", "==", uid).get();
  for (const s of slots.docs) await s.ref.delete();
  for (const name of ["purchases", "subscriptions"]) {
    const mine = await db.collection(name).where("uid", "==", uid).get();
    for (const r of mine.docs) await r.ref.update({ uid: null, accountDeleted: true });
  }

  await deps.deleteUser(uid);
  return summary;
}
