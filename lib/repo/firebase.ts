import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { callFunction } from "../cloud";
import { firebaseAuth, firebaseDb } from "../firebase";
import { makeInviteCode, newId } from "../ids";
import { tripIdOfKey } from "../blobPaths";
import { tripFromRequest, type InviteOp, type JoinRequestRecord } from "../invites";
import { nextColor, withoutMemberAccess } from "../members";
import { DB_VERSION, defaultBadge, migrateDB } from "../migrate";
import { readJSON, writeJSON } from "../storage";
import {
  type AppUser,
  type CollectionMap,
  type CollectionName,
  type Day,
  type Member,
  type Trip,
  type TripDoc,
  type UserId,
} from "../types";

const TRIP_COLLECTIONS: readonly CollectionName[] = ["photos", "expenses", "payments", "docs", "bookings", "checklist"];
/** Collections from features that were removed (Polls, Ideas). Only cleaned up when a trip is deleted. */
const LEGACY_COLLECTIONS = ["polls", "pollNotes", "ideas"] as const;
import { CloudBlobs } from "./cloudBlobs";
import type { NewTripInput, Repository, TripPatch, Unsubscribe } from "./types";

const LOCAL_DB_KEY = "orbit.v1.db";
const MIGRATED_KEY = "orbit.v1.cloudMigrated";

interface LocalDBShape {
  version: number;
  trips: Record<string, Trip>;
  items: Record<string, { [K in CollectionName]?: Record<string, CollectionMap[K]> }>;
}

function defaultDays(count: number): Day[] {
  return Array.from({ length: count }, (_, i) => ({
    title: i === 0 ? "Arrival & Kickoff" : count > 1 && i === count - 1 ? "Wrap-up & Departure" : `Day ${i + 1} Highlights`,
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

  constructor() {
    current = this;
    if (typeof window === "undefined") return;
    // Photos and files saved here before cloud sync: send them up once, a little after start.
    const start = (uid: string) => setTimeout(() => void this.uploadLocalBlobs(uid).catch(() => undefined), 4000);
    firebaseAuth().onAuthStateChanged((u) => u && start(u.uid));
  }

  private db(): Firestore {
    return firebaseDb();
  }

  listenMyTrips(userId: UserId, cb: (trips: Trip[]) => void): Unsubscribe {
    const q = query(collection(this.db(), "trips"), where("memberUserIds", "array-contains", userId));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Trip)
          .sort((a, b) => a.startDate.localeCompare(b.startDate));
        cb(list);
      },
      () => cb([]),
    );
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

    const watchTrip = () => {
      stopTrip = onSnapshot(
        doc(this.db(), "trips", tripId),
        (snap) => cb(snap.exists() ? (snap.data() as Trip) : null),
        (err) => {
          if (stopped) return;
          if ((err as { code?: string }).code === "permission-denied") watchRequest();
          else cb(null);
        },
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
      joinPolicy: "open",
      joinRequests: [],
      ...(input.destinations && input.destinations.length > 1 ? { destinations: input.destinations } : {}),
      ...(input.agency ? { agency: input.agency } : {}),
      ...(input.plan ? { plan: input.plan } : {}),
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(doc(this.db(), "trips", trip.id), clean(trip));
    // In the background: the server only changes the code if another trip already has it.
    void registerInviteCode(trip.id);
    return trip;
  }

  async updateTrip(tripId: string, patch: TripPatch): Promise<void> {
    await updateDoc(doc(this.db(), "trips", tripId), clean({ ...patch, updatedAt: Date.now() }));
  }

  async setTripEntry(tripId: string, field: "feedback", key: string, value: unknown): Promise<void> {
    await updateDoc(doc(this.db(), "trips", tripId), { [`${field}.${key}`]: value, updatedAt: Date.now() });
  }

  async deleteTrip(tripId: string): Promise<void> {
    const db = this.db();
    const blobKeys: string[] = [];

    // Delete subcollections BEFORE removing the parent trip doc so isMember(tripId) passes in security rules.
    for (const colName of [...TRIP_COLLECTIONS, ...LEGACY_COLLECTIONS]) {
      const snap = await getDocs(collection(db, "trips", tripId, colName));
      if (!snap.empty) {
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          const item = d.data() as Record<string, unknown>;
          if (colName === "photos") {
            if (typeof item.blobKey === "string") blobKeys.push(item.blobKey);
            if (typeof item.thumbKey === "string") blobKeys.push(item.thumbKey);
          } else if (colName === "docs" && item.file && typeof (item.file as { blobKey?: string }).blobKey === "string") {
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

    await deleteDoc(doc(db, "trips", tripId));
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
    const db = this.db();
    const tripRef = doc(db, "trips", tripId);
    const snap = await getDocs(query(collection(db, "trips"), where("memberUserIds", "array-contains", user.id)));
    const found = snap.docs.find((d) => d.id === tripId)?.data() as Trip | undefined;
    if (!found) return;
    if (found.ownerId === user.id) throw new Error("The owner can't leave — delete the trip instead.");
    await updateDoc(tripRef, {
      members: found.members.map((m) => (m.userId === user.id ? { ...m, userId: null } : m)),
      memberUserIds: found.memberUserIds.filter((id) => id !== user.id),
      updatedAt: Date.now(),
    });
  }

  async removeMember(tripId: string, userId: UserId): Promise<void> {
    const tripRef = doc(this.db(), "trips", tripId);
    const snap = await getDoc(tripRef);
    const found = snap.data() as Trip | undefined;
    if (!found) return;
    if (found.ownerId !== firebaseAuth().currentUser?.uid) throw new Error("Only the trip's admin can remove members");
    await updateDoc(tripRef, { ...withoutMemberAccess(found, userId), updatedAt: Date.now() });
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
    const db = this.db();
    const snap = await getDocs(query(collection(db, "trips"), where("memberUserIds", "array-contains", user.id)));
    if (snap.empty) return;
    const batch = writeBatch(db);
    const now = Date.now();
    for (const d of snap.docs) {
      const t = d.data() as Trip;
      batch.update(d.ref, {
        members: t.members.map((m) => (m.userId === user.id ? { ...m, name: user.name, upiId: user.upiId ?? null } : m)),
        updatedAt: now,
      });
    }
    await batch.commit();
  }

  listen<K extends CollectionName>(tripId: string, name: K, cb: (items: CollectionMap[K][]) => void): Unsubscribe {
    const db = this.db();
    if (name !== "docs") {
      return onSnapshot(
        collection(db, "trips", tripId, name),
        (snap) => cb(snap.docs.map((d) => d.data() as CollectionMap[K])),
        () => cb([]),
      );
    }

    // Docs merge shared trip docs with the caller's private docs in users/{uid}/tripDocs.
    let shared: TripDoc[] = [];
    let priv: TripDoc[] = [];
    const emit = () => {
      const merged = new Map<string, TripDoc>();
      for (const d of shared) merged.set(d.id, d);
      for (const d of priv) merged.set(d.id, d);
      cb([...merged.values()] as CollectionMap[K][]);
    };

    const unsubShared = onSnapshot(
      collection(db, "trips", tripId, "docs"),
      (snap) => {
        shared = snap.docs.map((d) => d.data() as TripDoc);
        emit();
      },
      () => {
        shared = [];
        emit();
      },
    );

    let unsubPriv: Unsubscribe = () => {};
    const subscribePriv = (uid: string) => {
      unsubPriv();
      const q = query(collection(db, "users", uid, "tripDocs"), where("tripId", "==", tripId));
      unsubPriv = onSnapshot(
        q,
        (snap) => {
          priv = snap.docs.map((d) => d.data() as TripDoc);
          emit();
        },
        () => {
          priv = [];
          emit();
        },
      );
    };

    const uid = currentUid();
    if (uid) subscribePriv(uid);
    const unsubAuth = firebaseAuth().onAuthStateChanged((u) => {
      if (u) subscribePriv(u.uid);
      else {
        unsubPriv();
        priv = [];
        emit();
      }
    });

    return () => {
      unsubShared();
      unsubPriv();
      unsubAuth();
    };
  }

  async add<K extends CollectionName>(tripId: string, name: K, item: CollectionMap[K]): Promise<void> {
    const db = this.db();
    if (name === "docs") {
      const d = item as TripDoc;
      if (d.visibility === "private") {
        const uid = currentUid() ?? d.createdBy;
        await setDoc(doc(db, "users", uid, "tripDocs", d.id), clean(d));
        return;
      }
    }
    await setDoc(doc(db, "trips", tripId, name, item.id), clean(item));
  }

  async update<K extends CollectionName>(tripId: string, name: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void> {
    const db = this.db();
    if (name === "docs") {
      const uid = currentUid();
      const p = patch as Partial<TripDoc>;
      const sharedRef = doc(db, "trips", tripId, "docs", id);
      const privRef = uid ? doc(db, "users", uid, "tripDocs", id) : null;

      if (p.visibility === "private" && privRef) {
        const sharedDocs = await getDocs(collection(db, "trips", tripId, "docs"));
        const existing = sharedDocs.docs.find((x) => x.id === id)?.data() as TripDoc | undefined;
        if (existing) {
          await setDoc(privRef, clean({ ...existing, ...p }));
          await deleteDoc(sharedRef);
          const key = (p.file ?? existing.file)?.blobKey;
          if (key) void this.blobs.move(key, true);
          return;
        }
      } else if (p.visibility === "shared" && privRef) {
        const privDocs = await getDocs(query(collection(db, "users", uid!, "tripDocs"), where("tripId", "==", tripId)));
        const existing = privDocs.docs.find((x) => x.id === id)?.data() as TripDoc | undefined;
        if (existing) {
          await setDoc(sharedRef, clean({ ...existing, ...p }));
          await deleteDoc(privRef);
          const key = (p.file ?? existing.file)?.blobKey;
          if (key) void this.blobs.move(key, false);
          return;
        }
      }

      if (privRef) {
        try {
          await updateDoc(privRef, clean(patch) as Record<string, unknown>);
          return;
        } catch {
          /* Not in private docs — fall through to shared docs. */
        }
      }
    }
    await updateDoc(doc(db, "trips", tripId, name, id), clean(patch) as Record<string, unknown>);
  }

  async remove<K extends CollectionName>(tripId: string, name: K, id: string): Promise<void> {
    const db = this.db();
    if (name === "docs") {
      const uid = currentUid();
      if (uid) await deleteDoc(doc(db, "users", uid, "tripDocs", id)).catch(() => undefined);
    }
    await deleteDoc(doc(db, "trips", tripId, name, id)).catch(() => undefined);
  }

  putBlob(key: string, blob: Blob, opts?: { private?: boolean }) {
    return this.blobs.put(key, blob, !!opts?.private);
  }
  getBlob(key: string) {
    return this.blobs.get(key);
  }
  deleteBlob(key: string) {
    return this.blobs.delete(key);
  }
  onPendingUploads(cb: (pending: number) => void): Unsubscribe {
    return this.blobs.onPending(cb);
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
    for (const key of keys) {
      const tripId = tripIdOfKey(key);
      if (privateKeys.has(key)) this.blobs.enqueue(key, true);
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
