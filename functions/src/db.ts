import { initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

initializeApp();

let firestore: Firestore | null = null;

/** Admin Firestore (bypasses security rules), with undefined fields skipped like the app does. */
export function db(): Firestore {
  if (!firestore) {
    firestore = getFirestore();
    firestore.settings({ ignoreUndefinedProperties: true });
  }
  return firestore;
}
