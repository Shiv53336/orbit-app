/**
 * Phone notifications, app side (Android): asks for permission when Orbit opens, registers this
 * phone's address on the person's own account document, opens the right trip when a
 * notification is tapped, and tells the server when something worth announcing happens.
 * In a browser, or without cloud sync, every function here does nothing.
 */
import { reportError } from "./analytics";
import { addAlert, sendAlerts, type Alert } from "./alertQueue";
import { callFunction } from "./cloud";
import { isNative } from "./native";
import type { NotifyKind } from "./notify";
import { onPlanChanged } from "./planLog";
import { repo } from "./repo";
import { navigate } from "./router";
import { getPrefs, readJSON, setPrefs, writeJSON } from "./storage";
import type { TabKey, UserId } from "./types";
import { patchTripUI } from "./ui-state";

const TABS: TabKey[] = ["manage", "itinerary", "todo", "photos", "expenses", "vault"];
let startedFor: UserId | null = null;
let token: string | null = null;
/** Who is signed in on this phone: whoever allows alerts before signing in gets them once they have */
let person: UserId | null = null;

/** Sent when the answer to Android's question may have changed what alertState says */
export const ALERTS_CHANGED = "orbit:alerts";
const changed = () => window.dispatchEvent(new Event(ALERTS_CHANGED));

/**
 * Orbit's own kind of notification in the phone's settings, one that shows at the top of the screen. Without it
 * Android files them under "Miscellaneous", which only adds a line to the list. The id is also in
 * AndroidManifest.xml (default_notification_channel_id).
 */
export const CHANNEL = { id: "trip", name: "Trip alerts", description: "Changes to the plan, expenses, files, photos and who joins", importance: 4, visibility: 0, vibration: true } as const;

async function saveToken(uid: UserId, value: string, add: boolean) {
  try {
    const [{ arrayRemove, arrayUnion, doc, setDoc }, { firebaseDb }] = await Promise.all([import("firebase/firestore"), import("./firebase")]);
    await setDoc(doc(firebaseDb(), "users", uid), { pushTokens: add ? arrayUnion(value) : arrayRemove(value), pushUpdatedAt: Date.now() }, { merge: true });
  } catch (e) {
    // Not for want of a signal (then Firestore keeps it and sends it later): the server refused it, so nothing can arrive
    if (add) {
      startedFor = null;
      reportError(e, "push:token");
    }
  }
}

let foreground: (title: string, body: string) => void = () => undefined;
/** Allowed, but this phone could not be registered: no Google services on it, or no connection */
let failed = false;
/** How long Google may take to give this phone its address */
const REGISTER_MS = 12_000;

/** Only the Android app with an account in the cloud gets alerts. */
const canAlert = () => isNative() && repo().kind === "firebase";

/**
 * Whether this phone gets alerts. "ask": the system question hasn't been answered yet. "off": refused, so only the
 * phone's own settings can change it. "paused": turned off in Orbit. "failed": allowed, but none can arrive.
 */
export type AlertState = "on" | "ask" | "off" | "paused" | "failed";

/** null where there are no alerts at all (a browser). */
export async function alertState(): Promise<AlertState | null> {
  if (!canAlert()) return null;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === "denied") return "off";
    if (receive !== "granted") return "ask";
    return getPrefs().alertsOff ? "paused" : failed ? "failed" : "on";
  } catch {
    return "off";
  }
}

/**
 * Orbit opens: Android's own question whether it may send notifications, until it has been answered once. From
 * Android 13 on an app is silent before that, and the question used to wait for a tap on a card that many people
 * never saw. Signed in or not: the phone's address is saved with the account as soon as there is one (startPush).
 * After a "Don't allow" it doesn't ask here again: the card on the Plan, Notifications and Profile do, on a tap.
 */
export async function askAtLaunch(): Promise<void> {
  if (!canAlert() || getPrefs().alertsOff) return;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    if ((await PushNotifications.checkPermissions()).receive !== "prompt") return;
    const { receive } = await PushNotifications.requestPermissions();
    if (receive === "granted" && person && startedFor !== person) await register(person);
    changed();
  } catch (e) {
    reportError(e, "push:ask");
  }
}

/** The person tapped "Turn on": the system asks, if it still may. */
export async function askPush(uid: UserId): Promise<"on" | "off" | "failed"> {
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    if ((await PushNotifications.requestPermissions()).receive !== "granted") return "off";
    setPrefs({ alertsOff: false });
    startedFor = null;
    return (await register(uid)) ? "on" : "failed";
  } catch {
    return "off";
  }
}

/** Off for this phone alone: its address leaves the account, and it isn't registered again until they are turned on. */
export async function alertsOffHere(uid: UserId): Promise<void> {
  setPrefs({ alertsOff: true });
  startedFor = null;
  // Not waited for: with no signal the change goes out later by itself, and until then the phone's own address is gone
  if (token) void saveToken(uid, token, false);
  token = null;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    await PushNotifications.unregister();
  } catch {
    /* no Google services on this phone: there was nothing to take back */
  }
}

/**
 * Call once the person is signed in. Registers this phone when notifications are already allowed; it never
 * asks by itself (askAtLaunch and askPush do).
 * onForeground: a notification that arrives while the app is open (Android shows nothing itself).
 */
export async function startPush(uid: UserId, onForeground: (title: string, body: string) => void): Promise<void> {
  foreground = onForeground;
  person = uid;
  watchAlerts();
  if (!canAlert() || getPrefs().alertsOff || startedFor === uid) return;
  await register(uid);
}

/** Asks Google for this phone's address. False when none came: then nothing can arrive, and it is tried again on the next start. */
async function register(uid: UserId): Promise<boolean> {
  startedFor = uid;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    if ((await PushNotifications.checkPermissions()).receive !== "granted") {
      startedFor = null;
      return false;
    }
    await PushNotifications.removeAllListeners();
    let answer: (ok: boolean) => void = () => undefined;
    const answered = new Promise<boolean>((r) => (answer = r));
    const late = setTimeout(() => answer(false), REGISTER_MS);
    await PushNotifications.addListener("registration", (t) => {
      token = t.value;
      failed = false;
      void saveToken(uid, t.value, true);
      answer(true);
    });
    await PushNotifications.addListener("registrationError", (e) => {
      reportError(new Error(e.error), "push:register");
      answer(false);
    });
    await PushNotifications.addListener("pushNotificationReceived", (n) => foreground(n.title ?? "Orbit", n.body ?? ""));
    await PushNotifications.addListener("pushNotificationActionPerformed", (a) => openAlert((a.notification.data ?? {}) as AlertData));
    // Refused before Android 8, which has no such kinds
    await PushNotifications.createChannel(CHANNEL).catch(() => undefined);
    await PushNotifications.register();
    const ok = await answered;
    clearTimeout(late);
    // It may still come after a slow start: the listener stays
    failed = !ok && !token;
  } catch {
    // No Google services on this phone, or the plugin is missing from an old build: the app works without notifications
    failed = true;
  }
  if (failed) startedFor = null;
  return !failed;
}

interface AlertData {
  tripId?: string;
  tab?: string;
  open?: string;
}

/** A tapped alert opens what it is about. */
export function openAlert(d: AlertData): void {
  if (!d.tripId) return;
  // Someone asked to join: they are let in on Trip info. A server from before `open` doesn't say which alert this
  // was, so there Trip info opens when somebody is waiting (components/trip/parts.tsx looks once the trip is here).
  if (d.open === "requests" || (d.open === undefined && (!d.tab || d.tab === "itinerary"))) patchTripUI(d.tripId, { askOpen: true });
  navigate({ name: "trip", tripId: d.tripId, tab: TABS.includes(d.tab as TabKey) ? (d.tab as TabKey) : "itinerary" });
}

/** How long signing out waits for the server to forget this phone. With no signal it never answers. */
const FORGET_MS = 2500;

/** Signing out: this phone stops getting that person's notifications. Never holds the sign-out up for longer than FORGET_MS. */
export async function stopPush(uid: UserId): Promise<void> {
  startedFor = null;
  person = null;
  const had = token;
  token = null;
  if (!had) return;
  // The phone gives its address up too, where Google can be reached
  void import("@capacitor/push-notifications").then(({ PushNotifications }) => PushNotifications.unregister()).catch(() => undefined);
  await Promise.race([saveToken(uid, had, false), new Promise((r) => setTimeout(r, FORGET_MS))]);
}

/* ---------- Telling the others ---------- */

const QUEUE = "orbit.v1.alerts";
let again: ReturnType<typeof setTimeout> | undefined;
let sending: Promise<void> | null = null;
let watching = false;

/** Tell the others on the trip. Never holds up or fails the action it follows; with no signal it waits for one. */
export function notifyTrip(tripId: string, kind: NotifyKind, extra: { id?: string; count?: number } = {}): void {
  if (repo().kind !== "firebase") return;
  watchAlerts();
  writeJSON(QUEUE, addAlert(readJSON<Alert[]>(QUEUE, []), { tripId, kind, ...extra }, Date.now()));
  void flushAlerts();
}

/** Alerts that waited go out when the signal is back, when Orbit opens, and when it comes to the front. */
function watchAlerts() {
  if (watching || typeof window === "undefined" || repo().kind !== "firebase") return;
  watching = true;
  onPlanChanged((tripId) => notifyTrip(tripId, "plan"));
  window.addEventListener("online", () => void flushAlerts());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void flushAlerts();
    // Allowed meanwhile in the phone's settings, or it failed before: registered now, not only when Orbit is started again
    if (person) void startPush(person, foreground).then(changed);
  });
  void flushAlerts();
}

async function ask(a: Alert, waited: boolean): Promise<"done" | "later"> {
  if (!navigator.onLine) return "later";
  // What it is about has to be on the server first: after a while with no signal it is still on its way
  if (waited && !(await repo().allSaved(8000))) return "later";
  try {
    await callFunction("notify", { tripId: a.tripId, kind: a.kind, ...(a.id ? { id: a.id } : {}), ...(a.count ? { count: a.count } : {}), ...(waited ? { waited: true } : {}) }, 20_000);
    return "done";
  } catch (e) {
    const code = String((e as { code?: string }).code ?? "").replace(/^functions\//, "");
    if (!["invalid-argument", "permission-denied", "not-found", "failed-precondition"].includes(code)) return "later";
    // Never going to work, so it isn't tried again. A server from before plan alerts doesn't know that kind: no fault
    if (a.kind !== "plan") reportError(e, `notify:${a.kind}`);
    return "done";
  }
}

function flushAlerts(): Promise<void> {
  if (sending) return sending.then(() => undefined);
  const run = async () => {
    clearTimeout(again);
    const list = readJSON<Alert[]>(QUEUE, []);
    if (!list.length) return;
    const { left, next } = await sendAlerts(list, Date.now(), ask);
    // Some may have been added meanwhile
    const now = readJSON<Alert[]>(QUEUE, []);
    const added = now.filter((x) => !list.some((y) => y.tripId === x.tripId && y.kind === x.kind && y.id === x.id && y.at === x.at && y.due === x.due));
    const kept = left.filter((x) => !added.some((y) => y.tripId === x.tripId && y.kind === x.kind && y.id === x.id));
    writeJSON(QUEUE, [...kept, ...added]);
    if (added.length || next !== null) again = setTimeout(() => void flushAlerts(), added.length ? 50 : Math.max(1000, (next ?? 0) - Date.now()));
  };
  sending = run().finally(() => (sending = null));
  return sending;
}
