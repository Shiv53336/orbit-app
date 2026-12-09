/**
 * Phone notifications, app side (Android): asks once for permission, registers this
 * phone's address on the person's own account document, opens the right trip when a
 * notification is tapped, and tells the server when something worth announcing happens.
 * In a browser, or without cloud sync, every function here does nothing.
 */
import { callFunction } from "./cloud";
import { isNative } from "./native";
import type { NotifyKind } from "./notify";
import { repo } from "./repo";
import { navigate } from "./router";
import type { TabKey, UserId } from "./types";

const TABS: TabKey[] = ["manage", "itinerary", "todo", "photos", "expenses", "vault"];
let startedFor: UserId | null = null;
let token: string | null = null;

async function saveToken(uid: UserId, value: string, add: boolean) {
  try {
    const [{ arrayRemove, arrayUnion, doc, setDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    await setDoc(doc(firebaseDb(), "users", uid), { pushTokens: add ? arrayUnion(value) : arrayRemove(value), pushUpdatedAt: Date.now() }, { merge: true });
  } catch {
    /* offline: it registers again on the next launch */
  }
}

/**
 * Call once the person is signed in. The system's permission question shows the
 * first time (Android 13 and later); saying no simply means no notifications.
 * onForeground: a notification that arrives while the app is open (Android shows nothing itself).
 */
export async function startPush(uid: UserId, onForeground: (title: string, body: string) => void): Promise<void> {
  if (!isNative() || repo().kind !== "firebase" || startedFor === uid) return;
  startedFor = uid;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await PushNotifications.requestPermissions();
    if (perm.receive !== "granted") return;
    await PushNotifications.removeAllListeners();
    await PushNotifications.addListener("registration", (t) => {
      token = t.value;
      void saveToken(uid, t.value, true);
    });
    await PushNotifications.addListener("pushNotificationReceived", (n) => onForeground(n.title ?? "Orbit", n.body ?? ""));
    await PushNotifications.addListener("pushNotificationActionPerformed", (a) => {
      const d = (a.notification.data ?? {}) as { tripId?: string; tab?: string };
      if (!d.tripId) return;
      navigate({ name: "trip", tripId: d.tripId, tab: TABS.includes(d.tab as TabKey) ? (d.tab as TabKey) : "itinerary" });
    });
    await PushNotifications.register();
  } catch {
    // No Google services on this phone, or the plugin is missing from an old build: the app works without notifications
    startedFor = null;
  }
}

/** Signing out: this phone stops getting that person's notifications. */
export async function stopPush(uid: UserId): Promise<void> {
  startedFor = null;
  if (token) await saveToken(uid, token, false);
  token = null;
}

/** Tell the others on the trip. Never holds up or fails the action it follows. */
export function notifyTrip(tripId: string, kind: NotifyKind, extra: { id?: string; count?: number } = {}): void {
  if (repo().kind !== "firebase") return;
  void callFunction("notify", { tripId, kind, ...extra }, 15_000).catch(() => undefined);
}
