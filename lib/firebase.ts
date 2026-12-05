import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

/**
 * Public Firebase web configuration for the Orbit project (orbit-7ae96).
 * Optional NEXT_PUBLIC_FIREBASE_* env vars override these defaults.
 */
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyALadzC1K-RTJ6y-i1Dtpzx-ZLxWSsxbOA",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "orbit-7ae96.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "orbit-7ae96",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "orbit-7ae96.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "959854398323",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:959854398323:web:48545bb0b1d9dcbc41d306",
};

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedStorage: FirebaseStorage | null = null;

export function firebaseApp(): FirebaseApp {
  if (!cachedApp) {
    cachedApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
  }
  return cachedApp;
}

export function firebaseAuth(): Auth {
  if (!cachedAuth) {
    cachedAuth = getAuth(firebaseApp());
  }
  return cachedAuth;
}

export function firebaseDb(): Firestore {
  if (!cachedDb) {
    const app = firebaseApp();
    try {
      cachedDb = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        ignoreUndefinedProperties: true,
      });
    } catch {
      cachedDb = getFirestore(app);
    }
  }
  return cachedDb;
}

/** Cloud Storage (default bucket) for photos and vault files. */
export function firebaseStorage(): FirebaseStorage {
  if (!cachedStorage) cachedStorage = getStorage(firebaseApp());
  return cachedStorage;
}
