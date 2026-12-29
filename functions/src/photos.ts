import { getStorage } from "firebase-admin/storage";
import { onDocumentDeleted, onDocumentWritten } from "firebase-functions/firestore";
import { db } from "./db";
import { payerOf, photoOps } from "./photoOps";
import { clearTrip } from "./tripGone";

const at = { region: "asia-south1", memory: "256MiB", maxInstances: 5 } as const;

/** Keeps each trip's photo count for the limits in the security rules. Likes and captions change no count. */
export const countPhotos = onDocumentWritten({ ...at, document: "trips/{tripId}/photos/{photoId}" }, async (event) => {
  if (event.data?.before.exists === event.data?.after.exists) return;
  await photoOps(db()).recount(event.params.tripId);
});

/**
 * A trip is gone: clear what its phone couldn't (its records, and its photos, tickets and receipts in
 * Cloud Storage: tripGone.ts), and give the photos back to its owner's Pro total. Up to 9 minutes, for a
 * trip with a full album.
 */
export const tripDeleted = onDocumentDeleted({ ...at, timeoutSeconds: 540, document: "trips/{tripId}" }, async (event) => {
  const trip = event.data?.data() as { ownerId: string; proBy?: string | null; plan?: string } | undefined;
  try {
    await clearTrip(event.params.tripId, {
      deleteRecords: (tripId) => db().recursiveDelete(db().collection("trips").doc(tripId)),
      deleteFiles: (prefix) => getStorage().bucket().deleteFiles({ prefix, force: true }),
    });
  } finally {
    if (trip?.plan === "pro") await photoOps(db()).countPro(payerOf(trip));
  }
});
