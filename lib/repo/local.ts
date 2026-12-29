import { makeInviteCode, newId } from "../ids";
import { DB_VERSION, defaultBadge, migrateDB } from "../migrate";
import { readJSON, writeJSON } from "../storage";
import { planLogAfter } from "../planLog";
import { addMember, handOver, nextColor, withoutMemberAccess } from "../members";
import {
  type AppUser,
  type CollectionMap,
  type CollectionName,
  type Day,
  type JoinRequest,
  type Member,
  type Photo,
  type Trip,
  type TripFeedback,
  type UserId,
} from "../types";
import { forgetSafety } from "../safetyFile/phone";
import { filesOf, forgetTripWaiting, waitingPhotos } from "../waitingPhotos";
import { BlobStore } from "./blobs";
import { autoTitle } from "../planText";
import type { NewTripInput, PendingFiles, Repository, ShareAnswer, TripPatch, Unsubscribe } from "./types";

const DB_KEY = "orbit.v1.db";

type TripItems = { [K in CollectionName]?: Record<string, CollectionMap[K]> };

interface LocalDB {
  version: number;
  trips: Record<string, Trip>;
  items: Record<string, TripItems>;
}

const emptyDB = (): LocalDB => ({ version: DB_VERSION, trips: {}, items: {} });

/** Reads the stored DB and upgrades v1 data (written back on the next change). */
function loadDB(): LocalDB {
  const raw = readJSON<LocalDB>(DB_KEY, emptyDB());
  const db = migrateDB(raw) as LocalDB;
  if (db !== raw) writeJSON(DB_KEY, db);
  return db;
}

function sameArray<T>(a: T[] | undefined, b: T[]): boolean {
  if (!a || a.length !== b.length) return false;
  return a.every((x, i) => x === b[i]);
}

export function defaultDays(count: number): Day[] {
  return Array.from({ length: count }, (_, i) => ({
    title: autoTitle(i + 1),
    stops: [],
  }));
}

export { addMember, nextColor } from "../members";

export class LocalRepository implements Repository {
  readonly kind = "local" as const;
  private db: LocalDB;
  private listeners = new Set<() => void>();
  private blobs = new BlobStore();

  constructor() {
    this.db = loadDB();
    if (typeof window !== "undefined") {
      // Another tab (e.g. a second "traveler" signed in) changed the data.
      window.addEventListener("storage", (e) => {
        if (e.key === DB_KEY) {
          this.db = loadDB();
          this.emit();
        }
      });
    }
  }

  // ---------- plumbing ----------

  private commit(mutate: (db: LocalDB) => LocalDB) {
    this.db = mutate(this.db);
    writeJSON(DB_KEY, this.db);
    this.emit();
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  /** Re-runs compute on every change; only calls back when the result actually changed. */
  private watch<T>(compute: () => T[], cb: (v: T[]) => void): Unsubscribe {
    let last: T[] | undefined;
    const run = () => {
      const next = compute();
      if (!sameArray(last, next)) {
        last = next;
        cb(next);
      }
    };
    this.listeners.add(run);
    run();
    return () => {
      this.listeners.delete(run);
    };
  }

  private requireTrip(tripId: string): Trip {
    const t = this.db.trips[tripId];
    if (!t) throw new Error("Orbit not found");
    return t;
  }

  private patchTrip(tripId: string, fn: (t: Trip) => Trip) {
    const t = this.requireTrip(tripId);
    this.commit((db) => ({ ...db, trips: { ...db.trips, [tripId]: { ...fn(t), updatedAt: Date.now() } } }));
  }

  private uniqueCode(name: string): string {
    const taken = new Set(Object.values(this.db.trips).map((t) => t.code));
    for (let i = 0; i < 50; i++) {
      const code = makeInviteCode(name);
      if (!taken.has(code)) return code;
    }
    return `ORB-${newId().slice(-6).toUpperCase()}`;
  }

  // ---------- trips ----------

  listenMyTrips(userId: UserId, cb: (trips: Trip[]) => void): Unsubscribe {
    return this.watch(
      () =>
        Object.values(this.db.trips)
          .filter((t) => t.memberUserIds.includes(userId))
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      cb,
    );
  }

  listenTrip(tripId: string, cb: (trip: Trip | null) => void): Unsubscribe {
    return this.watch(
      () => [this.db.trips[tripId] ?? null],
      (arr) => cb(arr[0]),
    );
  }

  async createTrip(input: NewTripInput, owner: AppUser): Promise<Trip> {
    const members: Member[] = [{ id: newId(), name: owner.name, color: "indigo", userId: owner.id, role: "owner", upiId: owner.upiId ?? null }];
    for (const name of input.travelerNames) {
      if (members.some((m) => m.name.toLowerCase() === name.toLowerCase())) continue;
      members.push({ id: newId(), name, color: nextColor(members), userId: null, role: "member" });
    }
    const now = Date.now();
    const trip: Trip = {
      id: input.id ?? newId(),
      name: input.name,
      code: this.uniqueCode(input.name),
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
      createdAt: now,
      updatedAt: now,
    };
    this.commit((db) => ({ ...db, trips: { ...db.trips, [trip.id]: trip }, items: { ...db.items, [trip.id]: {} } }));
    return trip;
  }

  async lookUp(): Promise<{ gone: null }> {
    return { gone: null };
  }

  unsent(): boolean {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  async updateTrip(tripId: string, patch: TripPatch): Promise<void> {
    const uid = readJSON<{ id?: string } | null>("orbit.v1.session", null)?.id ?? null;
    this.patchTrip(tripId, (t) => {
      const planLog = planLogAfter(t, patch, uid);
      return { ...t, ...patch, ...(planLog ? { planLog } : {}) };
    });
  }

  async resetInviteCode(tripId: string): Promise<string> {
    const code = this.uniqueCode(this.requireTrip(tripId).name);
    this.patchTrip(tripId, (t) => ({ ...t, code }));
    return code;
  }

  async saveFeedback(tripId: string, _userId: UserId, memberId: string, value: TripFeedback): Promise<void> {
    this.patchTrip(tripId, (t) => ({ ...t, feedback: { ...(t.feedback ?? {}), [memberId]: value } }));
  }

  async tripIfBare(tripId: string): Promise<Trip | null> {
    const used = Object.values(this.db.items[tripId] ?? {}).some((c) => Object.keys(c ?? {}).length) || waitingPhotos().some((p) => p.tripId === tripId);
    return used ? null : (this.db.trips[tripId] ?? null);
  }

  async deleteTrip(tripId: string): Promise<void> {
    const items = this.db.items[tripId] ?? {};
    const keys: string[] = forgetTripWaiting(tripId);
    forgetSafety(tripId);
    for (const p of Object.values(items.photos ?? {})) keys.push(...filesOf(p));
    for (const d of Object.values(items.docs ?? {})) if (d.file) keys.push(d.file.blobKey);
    for (const e of Object.values(items.expenses ?? {})) if (e.receipt) keys.push(e.receipt.blobKey);
    for (const p of this.db.trips[tripId]?.meetingPoints ?? []) if (p.photo) keys.push(p.photo.blobKey);
    const badge = this.db.trips[tripId]?.badge;
    if (badge?.kind === "photo") keys.push(badge.blobKey);
    this.commit((db) => {
      const trips = { ...db.trips };
      const rest = { ...db.items };
      delete trips[tripId];
      delete rest[tripId];
      return { ...db, trips, items: rest };
    });
    await Promise.all(keys.map((k) => this.blobs.delete(k)));
  }

  async findTripByCode(code: string): Promise<Trip | null> {
    return Object.values(this.db.trips).find((t) => t.code === code) ?? null;
  }

  async joinTrip(tripId: string, user: AppUser, claimMemberId: string | null): Promise<void> {
    const t = this.requireTrip(tripId);
    if (t.memberUserIds.includes(user.id)) return;
    if ((t.joinPolicy ?? "open") === "approval") throw new Error("The organiser says yes to each new person on this trip. Ask to join instead");
    this.patchTrip(tripId, (trip) => addMember(trip, user, claimMemberId));
  }

  async requestToJoin(tripId: string, user: AppUser): Promise<void> {
    this.patchTrip(tripId, (t) => {
      if (t.memberUserIds.includes(user.id) || t.joinRequests?.some((r) => r.userId === user.id)) return t;
      const req: JoinRequest = { userId: user.id, name: user.name, email: user.email, upiId: user.upiId ?? null, requestedAt: Date.now() };
      return { ...t, joinRequests: [...(t.joinRequests ?? []), req] };
    });
  }

  async approveJoinRequest(tripId: string, userId: UserId): Promise<void> {
    this.patchTrip(tripId, (t) => {
      const req = t.joinRequests?.find((r) => r.userId === userId);
      if (!req) return t;
      const rest = (t.joinRequests ?? []).filter((r) => r.userId !== userId);
      const user: AppUser = { id: req.userId, name: req.name, email: req.email, upiId: req.upiId, createdAt: req.requestedAt };
      return { ...addMember(t, user, null), joinRequests: rest };
    });
  }

  async removeJoinRequest(tripId: string, userId: UserId): Promise<void> {
    this.patchTrip(tripId, (t) => ({ ...t, joinRequests: (t.joinRequests ?? []).filter((r) => r.userId !== userId) }));
  }

  listenMyJoinRequests(userId: UserId, cb: (trips: Trip[]) => void): Unsubscribe {
    return this.watch(
      () =>
        Object.values(this.db.trips)
          .filter((t) => !t.memberUserIds.includes(userId) && (t.joinRequests ?? []).some((r) => r.userId === userId))
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
      cb,
    );
  }

  async syncMemberProfile(user: AppUser): Promise<void> {
    const mine = Object.values(this.db.trips).filter((t) => t.memberUserIds.includes(user.id));
    if (!mine.length) return;
    this.commit((db) => {
      const trips = { ...db.trips };
      for (const t of mine) {
        trips[t.id] = {
          ...t,
          members: t.members.map((m) => (m.userId === user.id ? { ...m, name: user.name, upiId: user.upiId ?? null } : m)),
          updatedAt: Date.now(),
        };
      }
      return { ...db, trips };
    });
  }

  async leaveTrip(tripId: string, user: AppUser): Promise<void> {
    const t = this.requireTrip(tripId);
    if (t.ownerId === user.id) throw new Error("The owner can't leave — delete the trip instead.");
    this.patchTrip(tripId, (trip) => ({ ...trip, ...withoutMemberAccess(trip, user.id) }));
  }

  async handOverTrip(tripId: string, userId: UserId): Promise<void> {
    const patch = handOver(this.requireTrip(tripId), userId);
    if (!patch) throw new Error("They have to join the trip first");
    this.patchTrip(tripId, (trip) => ({ ...trip, ...patch }));
  }

  async removeMember(tripId: string, userId: UserId): Promise<void> {
    this.patchTrip(tripId, (trip) => ({ ...trip, ...withoutMemberAccess(trip, userId) }));
  }

  // ---------- per-trip collections ----------

  listen<K extends CollectionName>(tripId: string, name: K, cb: (items: CollectionMap[K][]) => void): Unsubscribe {
    return this.watch(() => Object.values((this.db.items[tripId]?.[name] ?? {}) as Record<string, CollectionMap[K]>), cb);
  }

  private writeCollection<K extends CollectionName>(
    tripId: string,
    name: K,
    fn: (col: Record<string, CollectionMap[K]>) => Record<string, CollectionMap[K]>,
  ) {
    this.requireTrip(tripId);
    this.commit((db) => {
      const tripItems: TripItems = db.items[tripId] ?? {};
      const col = (tripItems[name] ?? {}) as Record<string, CollectionMap[K]>;
      return { ...db, items: { ...db.items, [tripId]: { ...tripItems, [name]: fn(col) } } };
    });
  }

  async add<K extends CollectionName>(tripId: string, name: K, item: CollectionMap[K]): Promise<void> {
    this.writeCollection(tripId, name, (col) => ({ ...col, [item.id]: item }));
  }

  async update<K extends CollectionName>(tripId: string, name: K, id: string, patch: Partial<CollectionMap[K]>): Promise<void> {
    this.writeCollection(tripId, name, (col) => (col[id] ? { ...col, [id]: { ...col[id], ...patch } } : col));
  }

  /** Everything lives on this phone: there is no server to wait for. */
  async allSaved(): Promise<boolean> {
    return true;
  }

  async setLike(tripId: string, photoId: string, userId: string, on: boolean): Promise<void> {
    this.writeCollection(tripId, "photos", (col) => {
      const p = col[photoId];
      if (!p) return col;
      const rest = (p.favBy ?? []).filter((u) => u !== userId);
      return { ...col, [photoId]: { ...p, favBy: on ? [...rest, userId] : rest } };
    });
  }

  async setTick(tripId: string, itemId: string, userId: string, on: boolean): Promise<void> {
    this.writeCollection(tripId, "checklist", (col) => {
      const c = col[itemId];
      if (!c) return col;
      const rest = (c.doneBy ?? []).filter((u) => u !== userId);
      return { ...col, [itemId]: { ...c, doneBy: on ? [...rest, userId] : rest } };
    });
  }

  async remove<K extends CollectionName>(tripId: string, name: K, id: string): Promise<void> {
    this.writeCollection(tripId, name, (col) => {
      const next = { ...col };
      delete next[id];
      return next;
    });
  }

  // ---------- blobs ----------

  putBlob(key: string, blob: Blob, _opts?: { private?: boolean; ticket?: boolean; phoneOnly?: boolean }) {
    return this.blobs.put(key, blob);
  }
  getBlob(key: string) {
    return this.blobs.get(key);
  }
  deleteBlob(key: string) {
    return this.blobs.delete(key);
  }

  sendBlob() {}
  sendHeld() {}
  async sharePhoto(photo: Photo): Promise<ShareAnswer> {
    await this.add(photo.tripId, "photos", photo);
    return "ok";
  }
  async countDownload() {}

  onPendingUploads(cb: (pending: PendingFiles) => void): Unsubscribe {
    cb({ count: 0, held: 0 });
    return () => {};
  }
}
