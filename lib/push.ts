/**
 * Phone notifications, app side (Android): asks for permission when there is a reason to, registers this
 * phone's address on the person's own account document, opens the right trip when a
 * notification is tapped, and tells the server when something worth announcing happens.
 * In a browser, or without cloud sync, every function here does nothing.
 */
import { reportError } from "./analytics";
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

let foreground: (title: string, body: string) => void = () => undefined;

/** Whether this phone gets notifications: "ask" means the system question hasn't been answered yet. */
export async function pushState(): Promise<"on" | "ask" | "off"> {
  if (!isNative() || repo().kind !== "firebase") return "off";
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const { receive } = await PushNotifications.checkPermissions();
    return receive === "granted" ? "on" : receive === "denied" ? "off" : "ask";
  } catch {
    return "off";
  }
}

/** The person tapped "Turn on": only now does the system ask. True when they allowed it. */
export async function askPush(uid: UserId): Promise<boolean> {
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    if ((await PushNotifications.requestPermissions()).receive !== "granted") return false;
    startedFor = null;
    await startPush(uid, foreground);
    return true;
  } catch {
    return false;
  }
}

/**
 * Call once the person is signed in. Registers this phone when notifications are already allowed; it never
 * asks by itself (askPush does, from a card that says what they are for).
 * onForeground: a notification that arrives while the app is open (Android shows nothing itself).
 */
export async function startPush(uid: UserId, onForeground: (title: string, body: string) => void): Promise<void> {
  foreground = onForeground;
  if (!isNative() || repo().kind !== "firebase" || startedFor === uid) return;
  startedFor = uid;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    if ((await PushNotifications.checkPermissions()).receive !== "granted") {
      startedFor = null;
      return;
    }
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

/** How long signing out waits for the server to forget this phone. With no signal it never answers. */
const FORGET_MS = 2500;

/** Signing out: this phone stops getting that person's notifications. Never holds the sign-out up for longer than FORGET_MS. */
export async function stopPush(uid: UserId): Promise<void> {
  startedFor = null;
  const had = token;
  token = null;
  if (!had) return;
  // The phone gives its address up too, where Google can be reached
  void import("@capacitor/push-notifications").then(({ PushNotifications }) => PushNotifications.unregister()).catch(() => undefined);
  await Promise.race([saveToken(uid, had, false), new Promise((r) => setTimeout(r, FORGET_MS))]);
}

/** Tell the others on the trip. Never holds up or fails the action it follows. */
export function notifyTrip(tripId: string, kind: NotifyKind, extra: { id?: string; count?: number } = {}): void {
  if (repo().kind !== "firebase") return;
  // It still never holds up the action, but a failure is no longer silent: it goes to the error reports
  void callFunction("notify", { tripId, kind, ...extra }, 20_000).catch((e) => reportError(e, `notify:${kind}`));
}
