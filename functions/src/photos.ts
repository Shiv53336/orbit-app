import { onDocumentDeleted, onDocumentWritten } from "firebase-functions/firestore";
import { db } from "./db";
import { payerOf, photoOps } from "./photoOps";

const at = { region: "asia-south1", memory: "256MiB", maxInstances: 5 } as const;

/** Keeps each trip's photo count for the limits in the security rules. Likes and captions change no count. */
export const countPhotos = onDocumentWritten({ ...at, document: "trips/{tripId}/photos/{photoId}" }, async (event) => {
  if (event.data?.before.exists === event.data?.after.exists) return;
  await photoOps(db()).recount(event.params.tripId);
});

/** A trip is gone: clear what its phone couldn't, and give the photos back to its owner's Pro total. */
export const tripDeleted = onDocumentDeleted({ ...at, document: "trips/{tripId}" }, async (event) => {
  const trip = event.data?.data() as { ownerId: string; proBy?: string | null; plan?: string } | undefined;
  await db().recursiveDelete(db().collection("trips").doc(event.params.tripId));
  if (trip?.plan === "pro") await photoOps(db()).countPro(payerOf(trip));
});
