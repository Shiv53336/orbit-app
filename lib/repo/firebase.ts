import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  arrayRemove,
  arrayUnion,
  increment,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
  type DocumentReference,
  type Firestore,
  type Query,
} from "firebase/firestore";
import { canManage } from "../agency";
import { moveOut, payChange, peopleChange, withPrivate, type AgencyPrivate, type OwnCopy } from "../agencyPrivate";
import { callFunction } from "../cloud";
import { firebaseAuth, firebaseDb } from "../firebase";
import { makeInviteCode, newId } from "../ids";
import { tripIdOfKey, type BlobScope } from "../blobPaths";
import { tripFromRequest, type InviteOp, type JoinRequestRecord } from "../invites";
import { nextColor, withoutMemberAccess } from "../members";
import { same } from "../merge";
import { copiesToSend } from "../pay/copies";
import { DB_VERSION, defaultBadge, migrateDB } from "../migrate";
import { planChanged, planLogAfter } from "../planLog";
import { FREE_TRIP_RETURN_MS } from "../plans";
import { readJSON, writeJSON } from "../storage";
import { forgetSafety } from "../safetyFile/phone";
import { filesOf, forgetTripWaiting, waitingPhotos } from "../waitingPhotos";
import {
  type AppUser,
  type ChecklistItem,
  type CollectionMap,
  type CollectionName,
  type Day,
  type Member,
  type Photo,
  type Trip,
  type TripDoc,
  type TripFeedback,
  type TripPay,
  type UserId,
} from "../types";

const TRIP_COLLECTIONS: readonly CollectionName[] = ["photos", "expenses", "payments", "docs", "bookings", "checklist"];
/** Collections from features that were removed (Polls, Ideas). Only cleaned up when a trip is deleted. */
const LEGACY_COLLECTIONS = ["polls", "pollNotes", "ideas"] as const;
import { CloudBlobs } from "./cloudBlobs";
import { saved, saveFailed } from "./saved";
import { lineHome, mergeLines, staffLineId, type LineHome } from "./staffLines";
import { TripWrites, forServer } from "./tripWrites";
import { autoTitle } from "../planText";
import type { NewTripInput, PendingFiles, Repository, ShareAnswer, TripPatch, Unsubscribe } from "./types";

const LOCAL_DB_KEY = "orbit.v1.db";
const MIGRATED_KEY = "orbit.v1.cloudMigrated";
const WRITES_KEY = "orbit.v1.tripWrites";
const SESSION_KEY = "orbit.v1.session";


interface LocalDBShape {
  version: number;
  trips: Record<string, Trip>;
  items: Record<string, { [K in CollectionName]?: Record<string, CollectionMap[K]> }>;
}

function defaultDays(count: number): Day[] {
  return Array.from({ length: count }, (_, i) => ({
    title: autoTitle(i + 1),
    stops: [],
  }));
}

/** Strips undefined keys recursively so Firestore never rejects optional properties. */
function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => clean(v)) as unknown as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = clean(v);
    }
    return out as T;
  }
  return value;
}

function currentUid(): string | null {
  return firebaseAuth().currentUser?.uid ?? null;
}

/** The person using the app: known from the last session before Firebase has finished signing in. */
function personUid(): string | null {
  return currentUid() ?? readJSON<{ id?: string } | null>(SESSION_KEY, null)?.id ?? null;
}

const codeOf = (e: unknown) => String((e as { code?: string })?.code ?? "").replace(/^firestore\//, "");

/** For the few actions that must reach the server before they mean anything (leaving, removing, deleting). */
function needsSignal(what: string) {
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new Error(`Connect to the internet to ${what}`);
}

/** Where a Vault document is kept: with the trip, in one person's own account, or as a ticket for one traveller. */
type DocHome = "shared" | "private" | "ticket";
const SCOPE: Record<DocHome, BlobScope> = { shared: "trip", private: "private", ticket: "ticket" };

/** The invite Cloud Function (functions/src/invites.ts). */
function invite<Res>(op: InviteOp, data: Record<string, unknown>): Promise<Res> {
  return callFunction<Res>("invite", { op, ...data });
}

/** Registers the trip's invite code on the server; returns the code to show (a new one if it clashed). */
export async function registerInviteCode(tripId: string): Promise<string | null> {
  try {
    return (await invite<{ code: string }>("register", { tripId })).code;
  } catch {
    return null;
  }
}

let current: FirebaseRepository | null = null;

export class FirebaseRepository implements Repository {
  readonly kind = "firebase" as const;
  private blobs = new CloudBlobs();
  /** Trips as the server last sent them */
  private raw = new Map<string, Trip>();
  /** Screens showing trips: told when a waiting change was added, sent or refused */
  private refresh = new Set<(tripId: string) => void>();
  private writes = new TripWrites({
    uid: personUid,
    ready: (uid) => currentUid() === uid && (typeof navigator === "undefined" || navigator.onLine),
    commit: (tripId, merge) => this.commitTrip(tripId, merge),
    load: () => readJSON(WRITES_KEY, []),
    save: (list) => void writeJSON(WRITES_KEY, list),
    changed: (tripId) => this.refresh.forEach((r) => r(tripId)),
    lost: (error, tripId, name) => saveFailed({ error, tripId, name }),
    newId,
  });

  constructor() {
    current = this;
    if (typeof window === "undefined") return;
    // Photos and files saved here before cloud sync: send them up once, a little after start.
    const start = (uid: string) => setTimeout(() => void this.uploadLocalBlobs(uid).catch(() => undefined), 4000);
    const send = () => void this.writes.flushAll();
    firebaseAuth().onAuthStateChanged((u) => {
      if (!u) return;
      start(u.uid);
      send();
    });
    // Changes made with no signal go out as soon as there is some
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && send());
    setInterval(() => this.writes.waiting() && send(), 30_000);
  }

  async allSaved(timeoutMs = 3000): Promise<boolean> {
    if (this.writes.waiting() || this.blobs.waitingAll() > 0) return false;
    // Edits Firestore still holds for the server: given a moment to go, then counted as not saved
    return Promise.race([waitForPendingWrites(this.db()).then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), timeoutMs))]);
  }

  /** Merges one change into the trip as it is on the server now. Needs a connection: TripWrites keeps it until there is one. */
  private async commitTrip(tripId: string, merge: (server: Trip) => Partial<Trip>): Promise<void> {
    const db = this.db();
    // A trip made with no signal has to get there before a change to it can
    await Promise.race([
      waitForPendingWrites(db),
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("Still saving"), { code: "unavailable" })), 15_000)),
    ]);
    const ref = doc(db, "trips", tripId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw Object.assign(new Error("This trip no longer exists"), { code: "not-found" });
      tx.update(ref, forServer(merge(snap.data() as Trip), clean, deleteField()));
    });
  }

  /** An agency trip's private records, followed while a screen shows the trip (lib/agencyPrivate.ts) */
  private apart = new Map<string, { data: AgencyPrivate; users: Set<() => void>; stop: Unsubscribe; copies?: () => void }>();
  private moving = new Set<string>();

  /** The trip with this person's unsent changes, and the private parts they may see. */
  private present(trip: Trip): Trip {
    const uid = personUid();
    const t = this.writes.overlay(trip);
    return uid ? withPrivate(t, this.apart.get(this.apartKey(trip, uid))?.data ?? null, uid) : t;
  }

  private apartKey(trip: Trip, uid: string): string {
    return `${trip.id}|${uid}|${canManage(trip, uid) || trip.ownerId === uid ? "runs" : "travels"}`;
  }

  /** Follows an agency trip's private records until the returned function is called. */
  private followApart(trip: Trip, changed: () => void): Unsubscribe {
    const uid = currentUid();
    if (!uid || !trip.agency) return () => {};
    const key = this.apartKey(trip, uid);
    let entry = this.apart.get(key);
    if (!entry) {
      const db = this.db();
      const made = { data: { pay: null, feedback: {} } as AgencyPrivate, users: new Set<() => void>(), stop: (() => {}) as Unsubscribe, copies: undefined as (() => void) | undefined };
      const fresh = { pay: false, feedback: false, people: false };
      const got = (part: "pay" | "feedback", fromCache: boolean) => {
        if (!fromCache) fresh[part] = true;
        made.users.forEach((u) => u());
        if (fresh.pay && fresh.feedback) void this.moveApart(trip.id, uid, made.data);
      };
      if (key.endsWith("runs")) {
        // Each traveller's own copy of their payments (lib/pay/copies.ts): kept in step from this phone,
        // once the record and the copies have both come from the server
        let copies: Record<string, OwnCopy> | null = null;
        const sent = new Map<string, string>();
        let sending = false;
        made.copies = () => {
          const now = this.raw.get(trip.id);
          if (!fresh.pay || !fresh.people || !copies || sending || !now?.agency) return;
          const { set, drop } = copiesToSend({ ...now, pay: made.data.pay, people: made.data.people ?? now.people }, copies);
          // Sent once already and still not there: refused, so it is left for the next time the trip opens
          const todo = [...Object.entries(set).filter(([id, c]) => sent.get(id) !== JSON.stringify(c)), ...drop.filter((id) => sent.get(id) !== "").map((id) => [id, null] as const)].slice(0, 400);
          if (!todo.length) return;
          sending = true;
          const batch = writeBatch(db);
          for (const [id, c] of todo) {
            sent.set(id, c ? JSON.stringify(c) : "");
            if (c) batch.set(doc(db, "trips", trip.id, "statements", id), clean(c));
            else batch.delete(doc(db, "trips", trip.id, "statements", id));
          }
          void batch
            .commit()
            .catch(() => undefined)
            .then(() => {
              sending = false;
              made.copies?.();
            });
        };
        const stops = [
          this.watch(
            (onError) =>
              onSnapshot(
                collection(db, "trips", trip.id, "statements"),
                { includeMetadataChanges: true },
                (s) => {
                  if (s.metadata.fromCache && !copies) return;
                  copies = Object.fromEntries(s.docs.map((d) => [d.id, d.data() as OwnCopy]));
                  made.copies?.();
                },
                onError,
              ),
            () => {},
          ),
          this.watch(
            (onError) =>
              onSnapshot(
                doc(db, "trips", trip.id, "private", "pay"),
                { includeMetadataChanges: true },
                (s) => {
                  made.data = { ...made.data, pay: (s.data() as TripPay | undefined) ?? null };
                  got("pay", s.metadata.fromCache);
                  made.copies?.();
                },
                onError,
              ),
            () => {},
          ),
          this.watch(
            (onError) =>
              onSnapshot(
                doc(db, "trips", trip.id, "private", "people"),
                { includeMetadataChanges: true },
                (s) => {
                  made.data = { ...made.data, people: (s.data() as Pick<AgencyPrivate, "people"> | undefined)?.people ?? {} };
                  if (!s.metadata.fromCache) fresh.people = true;
                  made.users.forEach((u) => u());
                  made.copies?.();
                },
                onError,
              ),
            () => {},
          ),
          this.watch(
            (onError) =>
              onSnapshot(
                collection(db, "trips", trip.id, "feedback"),
                { includeMetadataChanges: true },
                (s) => {
                  made.data = { ...made.data, feedback: Object.fromEntries(s.docs.map((d) => [d.id, d.data() as TripFeedback])) };
                  got("feedback", s.metadata.fromCache);
                },
                onError,
              ),
            () => {},
          ),
        ];
        made.stop = () => stops.forEach((s) => s());
      } else {
        const stops = [
          this.watch(
            (onError) =>
              onSnapshot(
                doc(db, "trips", trip.id, "feedback", uid),
                (s) => {
                  made.data = { ...made.data, pay: null, feedback: s.exists() ? { [uid]: s.data() as TripFeedback } : {} };
                  made.users.forEach((u) => u());
                },
                onError,
              ),
            () => {},
          ),
          // Their own part of the payments, as the people who run the trip keep it for them
          this.watch(
            (onError) =>
              onSnapshot(
                doc(db, "trips", trip.id, "statements", uid),
                (s) => {
                  made.data = { ...made.data, mine: (s.data() as OwnCopy | undefined) ?? null };
                  made.users.forEach((u) => u());
                },
                onError,
              ),
            () => {},
          ),
        ];
        made.stop = () => stops.forEach((s) => s());
      }
      this.apart.set(key, made);
      entry = made;
    }
    const held = entry;
    held.users.add(changed);
    return () => {
      held.users.delete(changed);
      if (held.users.size) return;
      held.stop();
      if (this.apart.get(key) === held) this.apart.delete(key);
    };
  }

  /** Payments and answers that an older app left on the trip record: into the private place, then off the trip. */
  private async moveApart(tripId: string, uid: string, priv: AgencyPrivate): Promise<void> {
    const trip = this.raw.get(tripId);
    const out = trip && (canManage(trip, uid) || trip.ownerId === uid) ? moveOut(trip, priv) : null;
    if (!out || this.moving.has(tripId)) return;
    this.moving.add(tripId);
    const at = doc(this.db(), "trips", tripId);
    const batch = writeBatch(this.db());
    if (out.pay) batch.set(doc(at, "private", "pay"), clean(out.pay), { merge: true });
    for (const [id, f] of Object.entries(out.feedback)) batch.set(doc(at, "feedback", id), clean(f));
    batch.update(at, { pay: deleteField(), feedback: deleteField() });
    // Refused or offline: it is tried again the next time the trip opens
    await batch.commit().then(
      () => this.moving.delete(tripId),
      () => undefined,
    );
  }

  /** The server sent a trip: remember it, and return it as this person should see it. */
  private receive(trip: Trip, fromServer: boolean): Trip {
    this.raw.set(trip.id, trip);
    if (fromServer) this.writes.seen(trip);
    // Someone joined or left: who has a copy of their own payments changes with it
    const uid = personUid();
    if (fromServer && uid && trip.agency) this.apart.get(this.apartKey(trip, uid))?.copies?.();
    return this.present(trip);
  }

  private db(): Firestore {
    return firebaseDb();
  }

  listenMyTrips(userId: UserId, cb: (trips: Trip[]) => void): Unsubscribe {
    const q = query(collection(this.db(), "trips"), where("memberUserIds", "array-contains", userId));
    let list: Trip[] | null = null;
    const show = () => list && cb(list.map((t) => this.present(this.raw.get(t.id) ?? t)).sort((x, y) => x.startDate.localeCompare(y.startDate)));
    const onWrite = (tripId: string) => list?.some((t) => t.id === tripId) && show();
    this.refresh.add(onWrite);
    let known = false;
    // Agency home shows what has been paid: follow the private records of the trips this person runs
    const apart = new Map<string, Unsubscribe>();
    const followRun = (trips: Trip[]) => {
      const want = new Map(trips.filter((t) => canManage(t, userId)).map((t) => [t.id, t]));
      for (const [id, off] of apart) if (!want.has(id)) (off(), apart.delete(id));
      for (const [id, t] of want) if (!apart.has(id)) apart.set(id, this.followApart(t, () => void show()));
    };
    const stop = this.watch((onError) =>
      onSnapshot(
        q,
        // Metadata too: an empty answer from this phone's own cache only means "not known yet"
        { includeMetadataChanges: true },
        (snap) => {
          if (snap.empty && snap.metadata.fromCache) return;
          if (known && !snap.docChanges().length) return;
          known = true;
          list = snap.docs.map((d) => d.data() as Trip);
          for (const t of list) this.receive(t, !snap.metadata.fromCache);
          followRun(list);
          show();
        },
        onError,
      ),
    );
    return () => {
      stop();
      apart.forEach((off) => off());
      this.refresh.delete(onWrite);
    };
  }

  /**
   * A listener that comes back: Firestore ends one for good after an error, so a passing problem
   * would freeze the screen. Being refused is final (`denied`).
   */
  private watch(open: (onError: (e: unknown) => void) => Unsubscribe, denied?: () => void): Unsubscribe {
    let stop: Unsubscribe = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ended = false;
    let wait = 2000;
    const start = () => {
      stop = open((e) => {
        if (ended) return;
        if (denied && codeOf(e) === "permission-denied") return denied();
        timer = setTimeout(start, wait);
        wait = Math.min(60_000, wait * 2);
      });
    };
    start();
    return () => {
      ended = true;
      clearTimeout(timer);
      stop();
    };
  }

  /**
   * Members read the trip itself. Someone who asked to join can't (security rules),
   * so they follow their own request record instead, and switch to the trip once approved.
   */
  listenTrip(tripId: string, cb: (trip: Trip | null) => void): Unsubscribe {
    let stopTrip: Unsubscribe = () => {};
    let stopRequest: Unsubscribe = () => {};
    let retries = 0;
    let stopped = false;
    let shown: Trip | null = null;

    const onWrite = (id: string) => {
      const raw = this.raw.get(tripId);
      if (id === tripId && shown && raw) cb((shown = this.present(raw)));
    };
    this.refresh.add(onWrite);
    // Made a tour leader while the trip is open: what they may see changes with it
    let apart: { key: string; stop: Unsubscribe } | null = null;
    const followApart = (t: Trip) => {
      const key = t.agency ? this.apartKey(t, currentUid() ?? "") : "";
      if (key === (apart?.key ?? "")) return;
      const old = apart;
      apart = key ? { key, stop: this.followApart(t, () => onWrite(tripId)) } : null;
      old?.stop();
    };

    const watchTrip = () => {
      stopTrip = this.watch(
        (onError) =>
          onSnapshot(
            doc(this.db(), "trips", tripId),
            { includeMetadataChanges: true },
            (snap) => {
              // Not on this phone and no answer from the server yet: keep loading instead of "it was deleted"
              if (!snap.exists() && snap.metadata.fromCache) return;
              const data = snap.exists() ? (snap.data() as Trip) : null;
              // Only "saved" or "from the server" changed, not the trip
              if (data && shown && same(data, this.raw.get(tripId))) {
                if (!snap.metadata.fromCache) this.writes.seen(data);
                return;
              }
              if (data) {
                this.raw.set(tripId, data);
                followApart(data);
              }
              cb((shown = data ? this.receive(data, !snap.metadata.fromCache) : null));
            },
            onError,
          ),
        () => !stopped && watchRequest(),
      );
    };

    const watchRequest = () => {
      const uid = currentUid();
      if (!uid) return cb(null);
      stopRequest();
      stopRequest = onSnapshot(
        doc(this.db(), "users", uid, "joinRequests", tripId),
        (snap) => {
          if (!snap.exists()) return cb(null);
          const record = snap.data() as JoinRequestRecord;
          if (record.status === "approved" && retries < 3) {
            retries++;
            stopRequest();
            watchTrip();
            return;
          }
          cb(tripFromRequest(record, uid));
        },
        () => cb(null),
      );
    };

    watchTrip();
    return () => {
      stopped = true;
      this.refresh.delete(onWrite);
      apart?.stop();
      stopTrip();
      stopRequest();
    };
  }

  async createTrip(input: NewTripInput, owner: AppUser): Promise<Trip> {
    const members: Member[] = [
      { id: newId(), name: owner.name, color: "indigo", userId: owner.id, role: "owner", upiId: owner.upiId ?? null },
    ];
    for (const name of input.travelerNames) {
      if (members.some((m) => m.name.toLowerCase() === name.toLowerCase())) continue;
      members.push({ id: newId(), name, color: nextColor(members), userId: null, role: "member" });
    }
    const now = Date.now();
    const trip: Trip = {
      id: input.id ?? newId(),
      name: input.name,
      code: makeInviteCode(input.name),
      startDate: input.startDate,
      days: input.days ?? defaultDays(input.dayCount),
      theme: input.theme,
      badge: input.badge ?? defaultBadge(input.theme),
      ownerId: owner.id,
      memberUserIds: [owner.id],
      members,
      // A client trip holds tickets, payments and health answers: the agency approves who comes in, unless it turns that off
      joinPolicy: input.agency ? "approval" : "open",
      joinRequests: [],
      ...(input.destinations?.length ? { destinations: input.destinations } : {}),
      ...(input.agency ? { agency: input.agency } : {}),
      ...(input.plan ? { plan: input.plan } : {}),
      ...(input.proUntil ? { proUntil: input.proUntil } : {}),
      ...(input.terms ? { terms: input.terms } : {}),
      ...(input.big ? { big: true } : {}),
      createdAt: now,
      updatedAt: now,
    };
    await saved(setDoc(doc(this.db(), "trips", trip.id), clean(trip)), trip.id);
    // In the background: the server only changes the code if another trip already has it.
    void registerInviteCode(trip.id);
    return trip;
  }

  /**
   * Saves what changed between `base` (the trip the person was looking at) and `patch`, merged into
   * whatever the trip has become on the server (lib/merge.ts). Never overwrites other people's edits.
   */
  unsent(tripId: string): boolean {
    return this.writes.waiting(tripId) > 0;
  }

  async lookUp(tripId: string): Promise<{ name?: string; gone: boolean | null }> {
    const name = (await this.latest(tripId))?.name;
    const uid = currentUid();
    try {
      const now = (await getDocFromServer(doc(this.db(), "trips", tripId))).data() as Trip | undefined;
      return { name: now?.name ?? name, gone: !now || !uid || !now.memberUserIds.includes(uid) };
    } catch (e) {
      // Only someone on a trip may read it: a refusal is the answer. No answer isn't one.
      return { name, gone: codeOf(e) === "permission-denied" ? true : null };
    }
  }

  async updateTrip(tripId: string, patch: TripPatch, base?: Trip): Promise<void> {
    const from = base ?? (await this.latest(tripId));
    if (!from) throw new Error("This trip isn't on this phone yet. Connect to the internet and try again.");
    const { pay, people, ...rest } = patch;
    // Never on the trip itself, which every traveller's phone downloads
    if (people && from.agency) await saved(setDoc(doc(this.db(), "trips", tripId, "private", "people"), { people: clean(peopleChange(from.people, people)) }, { merge: true }), tripId);
    if (pay && from.agency) await saved(setDoc(doc(this.db(), "trips", tripId, "private", "pay"), clean(payChange(from.pay, pay)), { merge: true }), tripId);
    else if (pay !== undefined) (rest as TripPatch).pay = pay;
    // What changed in the plan goes along with it, for the others' Notifications
    const planLog = planLogAfter(from, rest, currentUid());
    if (Object.keys(rest).length) await saved(this.writes.write(tripId, from, planLog ? { ...rest, planLog } : rest), tripId);
    if (planLog) planChanged(tripId);
  }

  /** The trip as it was last shown. */
  private async latest(tripId: string): Promise<Trip | null> {
    let raw = this.raw.get(tripId);
    if (!raw) {
      raw = await getDocFromCache(doc(this.db(), "trips", tripId))
        .then((d) => d.data() as Trip | undefined)
        .catch(() => undefined);
      if (raw) this.raw.set(tripId, raw);
    }
    return raw ? this.present(raw) : null;
  }

  async saveFeedback(tripId: string, userId: UserId, _memberId: string, value: TripFeedback): Promise<void> {
    await saved(setDoc(doc(this.db(), "trips", tripId, "feedback", userId), clean(value)), tripId);
  }

  async tripIfBare(tripId: string): Promise<Trip | null> {
    const db = this.db();
    const uid = currentUid();
    if (!uid || waitingPhotos().some((p) => p.tripId === tripId)) return null;
    // A read that fails throws: "can't tell" must never look like "nothing in it"
    const [saved, ...parts] = await Promise.all([
      getDocFromServer(doc(db, "trips", tripId)),
      getDocsFromServer(query(collection(db, "users", uid, "tripDocs"), where("tripId", "==", tripId))),
      ...[...TRIP_COLLECTIONS, ...LEGACY_COLLECTIONS].map((name) => getDocsFromServer(collection(db, "trips", tripId, name))),
    ]);
    if (!saved.exists() || parts.some((s) => !s.empty)) return null;
    const trip = saved.data() as Trip;
    // The agency's own list lines are kept apart (staffLines.ts)
    const own = trip.agency && canManage(trip, uid) ? await getDocsFromServer(query(collection(db, "trips", tripId, "private"), where("staff", "==", true))) : null;
    return !own || own.empty ? trip : null;
  }

  async deleteTrip(tripId: string): Promise<void> {
    needsSignal("delete a trip");
    const db = this.db();
    const blobKeys: string[] = forgetTripWaiting(tripId);
    const trip = await this.latest(tripId);
    this.writes.drop(tripId);
    for (const p of trip?.meetingPoints ?? []) if (p.photo) blobKeys.push(p.photo.blobKey);
    // The safety file's records go with the trip on the server (functions: tripDeleted); this clears what the phone kept
    forgetSafety(tripId);

    // Delete subcollections BEFORE removing the parent trip doc so isMember(tripId) passes in security rules.
    for (const colName of [...TRIP_COLLECTIONS, "tickets", "private", "feedback", "statements", ...LEGACY_COLLECTIONS]) {
      // Tickets for one traveller are readable only by whoever runs the trip; none exist on an ordinary trip
      if (["tickets", "private", "feedback", "statements"].includes(colName) && !trip?.agency) continue;
      const snap = await getDocs(collection(db, "trips", tripId, colName));
      if (!snap.empty) {
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          const item = d.data() as Record<string, unknown>;
          if (colName === "photos") {
            if (typeof item.blobKey === "string") blobKeys.push(item.blobKey);
            if (typeof item.thumbKey === "string") blobKeys.push(item.thumbKey);
            if (typeof item.originalKey === "string") blobKeys.push(item.originalKey);
          } else if ((colName === "docs" || colName === "tickets") && item.file && typeof (item.file as { blobKey?: string }).blobKey === "string") {
            blobKeys.push((item.file as { blobKey: string }).blobKey);
          } else if (colName === "expenses" && item.receipt && typeof (item.receipt as { blobKey?: string }).blobKey === "string") {
            blobKeys.push((item.receipt as { blobKey: string }).blobKey);
          }
          batch.delete(d.ref);
        }
        await batch.commit();
      }
    }

    const uid = currentUid();
    if (uid) {
      const privSnap = await getDocs(query(collection(db, "users", uid, "tripDocs"), where("tripId", "==", tripId)));
      if (!privSnap.empty) {
        const batch = writeBatch(db);
        for (const d of privSnap.docs) {
          const docData = d.data() as TripDoc;
          if (docData.file?.blobKey) blobKeys.push(docData.file.blobKey);
          batch.delete(d.ref);
        }
        await batch.commit();
      }
    }

    // A free trip made today and never shared was a try-out: the server deletes it and gives the free trip back
    // (an agency's free client trip counts as one too: the server knows whether this trip was that)
    const tryOut = !!trip && (trip.plan === "free" || !!trip.agency) && trip.memberUserIds.length === 1 && Date.now() - trip.createdAt < FREE_TRIP_RETURN_MS;
    const returned = tryOut ? await callFunction("billing", { op: "returnFreeTrip", tripId }).then(() => true, () => false) : false;
    if (!returned) await deleteDoc(doc(db, "trips", tripId));
    this.raw.delete(tripId);
    await Promise.all(blobKeys.map((k) => this.blobs.delete(k).catch(() => undefined)));
  }

  /** Invite codes this phone looked up, so join/request can prove the user holds one. */
  private codes = new Map<string, string>();

  async findTripByCode(code: string): Promise<Trip | null> {
    const { trip } = await invite<{ trip: Trip | null }>("lookup", { code });
    if (trip) this.codes.set(trip.id, code);
    return trip;
  }

  private codeFor(tripId: string): string {
    const code = this.codes.get(tripId);
    if (!code) throw new Error("Open the invite again to join");
    return code;
  }

  async joinTrip(tripId: string, _user: AppUser, claimMemberId: string | null): Promise<void> {
    await invite("join", { tripId, code: this.codeFor(tripId), claimMemberId });
  }

  async leaveTrip(tripId: string, user: AppUser): Promise<void> {
    needsSignal("leave a trip");
    const ref = doc(this.db(), "trips", tripId);
    await runTransaction(this.db(), async (tx) => {
      const found = (await tx.get(ref)).data() as Trip | undefined;
      if (!found || !found.memberUserIds.includes(user.id)) return;
      if (found.ownerId === user.id) throw new Error("The owner can't leave — delete the trip instead.");
      tx.update(ref, { ...withoutMemberAccess(found, user.id), updatedAt: Date.now() });
    });
    this.writes.drop(tripId);
    await Promise.all(forgetTripWaiting(tripId).map((k) => this.blobs.delete(k).catch(() => undefined)));
  }

  async handOverTrip(tripId: string, userId: UserId): Promise<void> {
    needsSignal("hand the trip over");
    try {
      await invite("handover", { tripId, userId });
    } catch (e) {
      // A server from before this could be done answers that it doesn't know what is asked
      if (/unknown invite action/i.test((e as Error).message)) throw new Error("Orbit's server has to be updated first. Try again in a few days");
      throw e;
    }
  }

  async removeMember(tripId: string, userId: UserId): Promise<void> {
    needsSignal("remove someone");
    const ref = doc(this.db(), "trips", tripId);
    await runTransaction(this.db(), async (tx) => {
      const found = (await tx.get(ref)).data() as Trip | undefined;
      if (!found) return;
      if (found.ownerId !== currentUid()) throw new Error("Only the organiser can remove people");
      // Remembered on the trip, so the old invite link doesn't let them straight back in (the server checks it)
      tx.update(ref, { ...withoutMemberAccess(found, userId), removed: [...new Set([...(found.removed ?? []), userId])], updatedAt: Date.now() });
    });
  }

  async resetInviteCode(tripId: string): Promise<string> {
    return (await invite<{ code: string }>("rotate", { tripId })).code;
  }

  async requestToJoin(tripId: string): Promise<void> {
    await invite("request", { tripId, code: this.codeFor(tripId) });
  }

  async approveJoinRequest(tripId: string, userId: UserId): Promise<void> {
    await invite("approve", { tripId, userId });
  }

  /** The owner declines, or the requester withdraws their own request. */
  async removeJoinRequest(tripId: string, userId: UserId): Promise<void> {
    if (userId === currentUid()) await invite("withdraw", { tripId });
    else await invite("decline", { tripId, userId });
  }

  listenMyJoinRequests(userId: UserId, cb: (trips: Trip[]) => void): Unsubscribe {
    const q = query(collection(this.db(), "users", userId, "joinRequests"), where("status", "==", "pending"));
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map((d) => tripFromRequest(d.data() as JoinRequestRecord, userId)).sort((a, b) => a.startDate.localeCompare(b.startDate))),
      () => cb([]),
    );
  }

  async syncMemberProfile(user: AppUser): Promise<void> {
    const snap = await getDocs(query(collection(this.db(), "trips"), where("memberUserIds", "array-contains", user.id)));
    await Promise.all(
      snap.docs.map((d) => {
        const raw = d.data() as Trip;
        if (!this.raw.has(raw.id)) this.raw.set(raw.id, raw);
        const t = this.writes.overlay(raw);
        const members = t.members.map((m) => (m.userId === user.id ? { ...m, name: user.name, upiId: user.upiId ?? null } : m));
        return saved(this.writes.write(t.id, t, { members }), t.id);
      }),
    );
  }

  /** Where each Vault document on screen is kept, and what it holds: a change goes straight to the right place, with or without signal. */
  private docHomes = new Map<string, { home: DocHome; doc: TripDoc }>();
  /** Where each checklist line was last seen (staffLines.ts) */
  private lineHomes = new Map<string, { home: LineHome; item: ChecklistItem }>();

  private docRef(tripId: string, id: string, home: DocHome): DocumentReference {
    const db = this.db();
    if (home === "private") {
      const uid = personUid();
      if (!uid) throw new Error("Sign in first");
      return doc(db, "users", uid, "tripDocs", id);
    }
    return doc(db, "trips", tripId, home === "ticket" ? "tickets" : "docs", id);
  }

  private async findDoc(tripId: string, id: string): Promise<{ home: DocHome; doc: TripDoc } | null> {
    const known = this.docHomes.get(id);
    if (known) return known;
    for (const home of ["private", "shared", "ticket"] as const) {
      const d = await getDocFromCache(this.docRef(tripId, id, home)).catch(() => null);
      if (d?.exists()) return { home, doc: d.data() as TripDoc };
    }
    return null;
  }

  /** What a trip looks like to someone who only needs to know who runs it. */
  private onTrip(tripId: string, cb: (trip: Trip) => void): Unsubscribe {
    const now = this.raw.get(tripId);
    if (now) {
      cb(now);
      return () => {};
    }
    let off: Unsubscribe | null = null;
    let done = false;
    off = this.listenTrip(tripId, (t) => {
      if (!t || done) return;
      done = true;
      cb(t);
      queueMicrotask(() => off?.());
    });
    return () => {
      done = true;
      off?.();
    };
  }

  private lineRef(tripId: string, id: string, home: LineHome): DocumentReference {
    return home === "staff" ? doc(this.db(), "trips", tripId, "private", staffLineId(id)) : doc(this.db(), "trips", tripId, "checklist", id);
  }

  private async findLine(tripId: string, id: string): Promise<{ home: LineHome; item: ChecklistItem } | null> {
    const known = this.lineHomes.get(id);
    if (known) return known;
    for (const home of ["staff", "shared"] as const) {
      const d = await getDocFromCache(this.lineRef(tripId, id, home)).catch(() => null);
      if (d?.exists()) return { home, item: d.data() as ChecklistItem };
    }
    return null;
  }

  /** The checklist, and for whoever runs an agency trip also the lines for its own people (staffLines.ts). */
  private listenLines(tripId: string, cb: (items: ChecklistItem[]) => void): Unsubscribe {
    const db = this.db();
    const parts: Record<LineHome, ChecklistItem[]> = { shared: [], staff: [] };
    /** The list is shown once both places have answered, so no line comes in after the others */
    const waiting = new Set<LineHome>(["shared"]);
    const emit = () => {
      for (const home of ["shared", "staff"] as const) for (const item of parts[home]) this.lineHomes.set(item.id, { home, item });
      if (!waiting.size) cb(mergeLines(parts.shared, parts.staff));
    };
    const follow = (home: LineHome, q: Query) =>
      this.watch(
        (onError) =>
          onSnapshot(
            q,
            (snap) => {
              parts[home] = snap.docs.map((d) => d.data() as ChecklistItem);
              waiting.delete(home);
              emit();
            },
            onError,
          ),
        () => {
          parts[home] = [];
          waiting.delete(home);
          emit();
        },
      );
    const stopShared = follow("shared", collection(db, "trips", tripId, "checklist"));
    let stopStaff: Unsubscribe = () => {};
    let stopWho: Unsubscribe = () => {};
    let listeningFor: string | null = null;
    const forPerson = (uid: string | null) => {
      if (uid === listeningFor) return;
      listeningFor = uid;
      stopStaff();
      stopWho();
      parts.staff = [];
      waiting.delete("staff");
      stopStaff = () => {};
      if (!uid) return emit();
      stopWho = this.onTrip(tripId, (t) => {
        if (!t.agency || !canManage(t, uid)) return;
        waiting.add("staff");
        stopStaff = follow("staff", query(collection(db, "trips", tripId, "private"), where("staff", "==", true)));
      });
    };
    forPerson(currentUid());
    const stopAuth = firebaseAuth().onAuthStateChanged((u) => forPerson(u?.uid ?? null));
    return () => {
      stopShared();
      stopStaff();
      stopWho();
      stopAuth();
    };
  }

  listen<K extends CollectionName>(tripId: string, name: K, cb: (items: CollectionMap[K][]) => void): Unsubscribe {
    const db = this.db();
    if (name === "checklist") return this.listenLines(tripId, cb as (items: ChecklistItem[]) => void);
    if (name !== "docs") {
      return this.watch(
        (onError) =>
          onSnapshot(
            collection(db, "trips", tripId, name),
            (snap) => cb(snap.docs.map((d) => d.data() as CollectionMap[K])),
            onError,
          ),
        () => cb([]),
      );
    }

    // The Vault puts three places together: the trip's shared documents, this person's private ones,
    // and tickets meant for one traveller (whoever runs the trip sees all of those).
    const parts: Record<DocHome, TripDoc[]> = { shared: [], private: [], ticket: [] };
    const emit = () => {
      const merged = new Map<string, TripDoc>();
      for (const home of ["shared", "ticket", "private"] as const)
        for (const d of parts[home]) {
          merged.set(d.id, d);
          this.docHomes.set(d.id, { home, doc: d });
        }
      cb([...merged.values()] as CollectionMap[K][]);
    };
    const follow = (home: DocHome, q: Query) =>
      this.watch(
        (onError) =>
          onSnapshot(
            q,
            (snap) => {
              parts[home] = snap.docs.map((d) => d.data() as TripDoc);
              emit();
            },
            onError,
          ),
        () => {
          parts[home] = [];
          emit();
        },
      );

    const stopShared = follow("shared", collection(db, "trips", tripId, "docs"));
    let stopPrivate: Unsubscribe = () => {};
    let stopTickets: Unsubscribe = () => {};
    let stopWho: Unsubscribe = () => {};
    let listeningFor: string | null = null;
    const forPerson = (uid: string | null) => {
      if (uid === listeningFor) return;
      listeningFor = uid;
      stopPrivate();
      stopTickets();
      stopWho();
      parts.private = [];
      parts.ticket = [];
      if (!uid) return emit();
      stopPrivate = follow("private", query(collection(db, "users", uid, "tripDocs"), where("tripId", "==", tripId)));
      stopWho = this.onTrip(tripId, (t) => {
        if (!t.agency) return;
        const all = collection(db, "trips", tripId, "tickets");
        stopTickets = follow("ticket", canManage(t, uid) ? all : query(all, where("forUid", "==", uid)));
      });
    };
    forPerson(currentUid());
    const stopAuth = firebaseAuth().onAuthStateChanged((u) => forPerson(u?.uid ?? null));

    return () => {
      stopShared();
      stopPrivate();
      stopTickets();
      stopWho();
      stopAuth();
    };
  }

  async add<K extends CollectionName>(tripId: string, name: K, item: CollectionMap[K]): Promise<void> {
    if (name === "docs") {
      let d = item as TripDoc;
      const home: DocHome = d.visibility === "private" ? "private" : d.forMemberId ? "ticket" : "shared";
      if (home === "ticket") {
        const trip = await this.latest(tripId);
        d = { ...d, forUid: trip?.members.find((m) => m.id === d.forMemberId)?.userId ?? null };
      }
      this.docHomes.set(d.id, { home, doc: d });
      try {
        await saved(setDoc(this.docRef(tripId, d.id, home), clean(d)), tripId);
      } catch (e) {
        this.docHomes.delete(d.id);
        if (home === "ticket" && codeOf(e) === "permission-denied") throw new Error("Private tickets need Orbit's server update. Until then, share the ticket with everyone or send it another way.");
        throw e;
      }
      return;
    }
    if (name === "checklist") {
      const line = item as ChecklistItem;
      const home = lineHome(line, await this.latest(tripId));
      this.lineHomes.set(line.id, { home, item: line });
      await saved(setDoc(this.lineRef(tripId, line.id, home), clean(line)), tripId);
      return;
    }
    await saved(setDoc(doc(this.db(), "trips", tripId, name, item.id), clean(item)), tripId);
  }

  async update<K extends CollectionName>(tripId: string, name: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void> {
    if (name === "docs") {
      const p = patch as Partial<TripDoc>;
      const found = await this.findDoc(tripId, id);
      if (!found) throw new Error("That document isn't here anymore");
      const next: TripDoc = { ...found.doc, ...p };
      const home: DocHome = next.visibility === "private" ? "private" : next.forMemberId ? "ticket" : "shared";
      this.docHomes.set(id, { home, doc: next });
      if (home === found.home) {
        await saved(updateDoc(this.docRef(tripId, id, home), clean(patch) as Record<string, unknown>), tripId);
        return;
      }
      // Switched between shared and private: into the new place first, then out of the old one
      await saved(setDoc(this.docRef(tripId, id, home), clean(next)), tripId);
      await saved(deleteDoc(this.docRef(tripId, id, found.home)), tripId);
      if (next.file?.blobKey) void this.blobs.move(next.file.blobKey, SCOPE[found.home], SCOPE[home]);
      return;
    }
    if (name === "checklist") {
      const found = await this.findLine(tripId, id);
      if (found) {
        const next: ChecklistItem = { ...found.item, ...(patch as Partial<ChecklistItem>) };
        const home = lineHome(next, await this.latest(tripId));
        this.lineHomes.set(id, { home, item: next });
        if (home !== found.home) {
          // "Only for us" switched on or off: out of one place and into the other in one step
          const batch = writeBatch(this.db());
          batch.set(this.lineRef(tripId, id, home), clean(next));
          batch.delete(this.lineRef(tripId, id, found.home));
          await saved(batch.commit(), tripId);
          return;
        }
        await saved(updateDoc(this.lineRef(tripId, id, home), clean(patch) as Record<string, unknown>), tripId);
        return;
      }
    }
    await saved(updateDoc(doc(this.db(), "trips", tripId, name, id), clean(patch) as Record<string, unknown>), tripId);
  }

  async setLike(tripId: string, photoId: string, userId: string, on: boolean): Promise<void> {
    // The server adds or removes this one id, whatever the list is by then
    await saved(updateDoc(doc(this.db(), "trips", tripId, "photos", photoId), { favBy: on ? arrayUnion(userId) : arrayRemove(userId) }), tripId);
  }

  async setTick(tripId: string, itemId: string, userId: string, on: boolean): Promise<void> {
    await saved(updateDoc(doc(this.db(), "trips", tripId, "checklist", itemId), { doneBy: on ? arrayUnion(userId) : arrayRemove(userId) }), tripId);
  }

  async remove<K extends CollectionName>(tripId: string, name: K, id: string): Promise<void> {
    if (name === "docs") {
      const found = await this.findDoc(tripId, id);
      this.docHomes.delete(id);
      await saved(deleteDoc(this.docRef(tripId, id, found?.home ?? "shared")), tripId).catch(() => undefined);
      return;
    }
    if (name === "checklist") {
      const found = await this.findLine(tripId, id);
      this.lineHomes.delete(id);
      await saved(deleteDoc(this.lineRef(tripId, id, found?.home ?? "shared")), tripId).catch(() => undefined);
      return;
    }
    await saved(deleteDoc(doc(this.db(), "trips", tripId, name, id)), tripId).catch(() => undefined);
  }

  /** Straight to the server, with nothing kept or shown here until it answers: a refusal must not look like a photo that vanished. */
  async sharePhoto(photo: Photo): Promise<ShareAnswer> {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "later";
    try {
      await runTransaction(this.db(), async (tx) => {
        tx.set(doc(this.db(), "trips", photo.tripId, "photos", photo.id), clean(photo));
      });
      return "ok";
    } catch (e) {
      return codeOf(e) === "permission-denied" ? "full" : "later";
    }
  }

  async countDownload(tripId: string, photos: number, bytes: number): Promise<void> {
    await setDoc(doc(this.db(), "trips", tripId, "meta", "downloads"), { count: increment(photos), bytes: increment(bytes) }, { merge: true }).catch(() => undefined);
  }

  putBlob(key: string, blob: Blob, opts?: { private?: boolean; ticket?: boolean; phoneOnly?: boolean }) {
    if (opts?.phoneOnly) return this.blobs.local.put(key, blob);
    return this.blobs.put(key, blob, opts?.private ? "private" : opts?.ticket ? "ticket" : "trip");
  }
  getBlob(key: string, opts?: { once?: boolean; here?: boolean }) {
    return this.blobs.get(key, opts?.once, opts?.here);
  }
  sendBlob(key: string, opts?: { big?: boolean }) {
    this.blobs.enqueue(key, "trip", opts?.big);
    void this.blobs.flush();
  }
  sendHeld() {
    this.blobs.sendHeld();
  }
  deleteBlob(key: string) {
    return this.blobs.delete(key);
  }
  onPendingUploads(cb: (pending: PendingFiles) => void, photosOf?: string): Unsubscribe {
    return this.blobs.onPending(cb, photosOf);
  }

  /**
   * One-time per user on this phone: queue the photos and files saved here before
   * cloud sync stored them (and after moving local trips to the cloud). Only keys
   * that belong to the user's trips or private vault are sent.
   */
  async uploadLocalBlobs(uid: string, force = false): Promise<number> {
    const flag = `orbit.v1.blobsUploaded.${uid}`;
    if (!force && readJSON<boolean>(flag, false)) return 0;
    const keys = await this.blobs.local.keys();
    if (!keys.length) {
      writeJSON(flag, true);
      return 0;
    }
    const db = this.db();
    const myTrips = new Set((await getDocs(query(collection(db, "trips"), where("memberUserIds", "array-contains", uid)))).docs.map((d) => d.id));
    const privateKeys = new Set(
      (await getDocs(collection(db, "users", uid, "tripDocs"))).docs.map((d) => (d.data() as TripDoc).file?.blobKey).filter((k): k is string => !!k),
    );
    const sharedDocKeys = new Set<string>();
    const docTrips = new Set(keys.filter((k) => k.startsWith("doc-")).map(tripIdOfKey).filter((t): t is string => !!t && myTrips.has(t)));
    for (const tripId of docTrips) {
      for (const d of (await getDocs(collection(db, "trips", tripId, "docs"))).docs) {
        const k = (d.data() as TripDoc).file?.blobKey;
        if (k) sharedDocKeys.add(k);
      }
    }
    let queued = 0;
    const notYet = new Set(waitingPhotos().flatMap(filesOf));
    for (const key of keys) {
      if (notYet.has(key)) continue;
      const tripId = tripIdOfKey(key);
      if (privateKeys.has(key)) this.blobs.enqueue(key, "private");
      else if (key.startsWith("badge-")) this.blobs.enqueue(key);
      else if (!tripId || !myTrips.has(tripId)) continue;
      else if (key.startsWith("doc-") && !sharedDocKeys.has(key)) continue;
      else this.blobs.enqueue(key);
      queued++;
    }
    writeJSON(flag, true);
    void this.blobs.flush();
    return queued;
  }
}

/** Local v0 trips created on this device that haven't been pushed to Firestore yet. */
export function localTripsForMigration(userId: string): Trip[] {
  if (typeof window === "undefined") return [];
  const raw = readJSON<LocalDBShape>(LOCAL_DB_KEY, { version: DB_VERSION, trips: {}, items: {} });
  const db = migrateDB(raw) as LocalDBShape;
  const done = new Set(readJSON<string[]>(MIGRATED_KEY, []));
  return Object.values(db.trips).filter((t) => t.memberUserIds.includes(userId) && !done.has(t.id));
}

/** One-time copy of local trips + items to Firestore (Part 5 migration). */
export async function migrateLocalTripsToCloud(user: AppUser, onProgress?: (msg: string) => void): Promise<number> {
  const raw = readJSON<LocalDBShape>(LOCAL_DB_KEY, { version: DB_VERSION, trips: {}, items: {} });
  const db = migrateDB(raw) as LocalDBShape;
  const pending = localTripsForMigration(user.id);
  if (!pending.length) return 0;

  const fs = firebaseDb();
  const done = new Set(readJSON<string[]>(MIGRATED_KEY, []));

  for (let i = 0; i < pending.length; i++) {
    const t = pending[i];
    onProgress?.(`Moving "${t.name}" (${i + 1}/${pending.length})…`);
    const cloudTrip: Trip = {
      ...t,
      ownerId: user.id,
      memberUserIds: [user.id],
      members: t.members.map((m) => (m.userId === user.id ? { ...m, role: "owner", name: user.name, upiId: user.upiId ?? null } : { ...m, userId: null })),
      updatedAt: Date.now(),
    };
    await setDoc(doc(fs, "trips", t.id), clean(cloudTrip));
    await registerInviteCode(t.id);

    const tripItems = db.items[t.id] ?? {};
    for (const colName of TRIP_COLLECTIONS) {
      const col = tripItems[colName] as Record<string, CollectionMap[typeof colName]> | undefined;
      if (!col) continue;
      for (const item of Object.values(col)) {
        if (colName === "docs" && (item as TripDoc).visibility === "private") {
          await setDoc(doc(fs, "users", user.id, "tripDocs", item.id), clean(item));
        } else if (colName === "checklist" && lineHome(item as ChecklistItem, t) === "staff") {
          await setDoc(doc(fs, "trips", t.id, "private", staffLineId(item.id)), clean(item));
        } else {
          await setDoc(doc(fs, "trips", t.id, colName, item.id), clean(item));
        }
      }
    }
    done.add(t.id);
    writeJSON(MIGRATED_KEY, [...done]);
  }
  // The moved trips' photos and files are still only on this phone: queue them.
  await current?.uploadLocalBlobs(user.id, true).catch(() => 0);
  return pending.length;
}
