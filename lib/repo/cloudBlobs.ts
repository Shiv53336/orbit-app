import { deleteObject, getBlob, ref, uploadBytes, uploadBytesResumable } from "firebase/storage";
import { readPaths, retryable, uploadPath, type BlobScope } from "../blobPaths";
import { firebaseAuth, firebaseStorage } from "../firebase";
import { freeData, onConnectionChange } from "../net";
import { readJSON, writeJSON } from "../storage";
import { BlobStore } from "./blobs";
import type { PendingFiles } from "./types";

/**
 * Photos and vault files with cloud sync. Every blob is saved on the device first
 * (IndexedDB: instant, works offline) and queued for upload to Cloud Storage; the
 * queue survives restarts and drains when the app is online and signed in. Reads
 * come from the device, else download once and stay cached (so a trip's vault
 * keeps working offline).
 */

interface Pending {
  key: string;
  scope: BlobScope;
  /** Whose file it is: on a shared phone it waits until they sign in again. Missing on uploads queued before this was kept. */
  uid?: string;
  /** A photo's original: goes after everything else, on Wi-Fi, and isn't kept here once it's up */
  big?: boolean;
  /** "Send now": this one may use mobile data */
  now?: boolean;
  /**
   * The file's old place in Cloud Storage, to delete once it is up in the new one: a document switched
   * between shared and private. Kept with the upload so it still happens after a spell offline or a restart.
   */
  thenDrop?: string;
  /** The upload is done; only the old copy is still to delete */
  up?: boolean;
  tries: number;
  /** Failed many times: not before this moment, unless the connection changes */
  after?: number;
}

/** Uploads queued by an older version said only private or not. */
type Stored = Omit<Pending, "scope"> & { scope?: BlobScope; private?: boolean };
const loadQueue = (): Pending[] => readJSON<Stored[]>(QUEUE_KEY, []).map(({ private: p, scope, ...rest }) => ({ ...rest, scope: scope ?? (p ? "private" : "trip") }));

const QUEUE_KEY = "orbit.v1.uploads";
/** A deleted file's place in Cloud Storage, until the server has deleted it too: an ID removed with no signal must not stay there for good */
interface Drop {
  path: string;
  uid: string;
  tries: number;
  after?: number;
}
const DROPS_KEY = "orbit.v1.drops";
const PARALLEL = 3;
/** From this many failures on, the minute between two tries grows, up to half an hour. It never gives up: the group would see a grey picture for good. */
const PATIENT = 10;
const LONGEST_WAIT = 30 * 60_000;
const waitAfter = (tries: number) => (tries < PATIENT ? 0 : Math.min(LONGEST_WAIT, 60_000 * 2 ** (tries - PATIENT + 1)));
/** Bigger files go up in pieces, so a dropped connection repeats a piece and not the file */
const IN_PIECES = 1024 * 1024;

const failedOnce = (p: Pick<Pending, "tries">): Pick<Pending, "tries" | "after"> => {
  const tries = p.tries + 1;
  const wait = waitAfter(tries);
  return { tries, ...(wait ? { after: Date.now() + wait } : {}) };
};

export class CloudBlobs {
  readonly local = new BlobStore();
  private queue: Pending[] = loadQueue();
  private drops: Drop[] = readJSON<Drop[]>(DROPS_KEY, []);
  private running: Promise<void> | null = null;
  private reading = new Map<string, Promise<Blob | undefined>>();
  private listeners = new Map<(pending: PendingFiles) => void, string | undefined>();

  constructor() {
    if (typeof window === "undefined") return;
    window.addEventListener("online", () => {
      this.freshStart();
      void this.flush();
    });
    onConnectionChange(() => {
      this.freshStart();
      this.tell();
      void this.flush();
    });
    void firebaseAuth()
      .authStateReady()
      .then(() => this.flush())
      .catch(() => undefined);
    firebaseAuth().onAuthStateChanged((u) => {
      this.tell();
      if (u) void this.flush();
    });
  }

  private uid(): string | null {
    return firebaseAuth().currentUser?.uid ?? null;
  }

  /** The signed-in person's waiting uploads (someone else's on this phone wait for them). */
  private mine(): Pending[] {
    const uid = this.uid();
    return uid ? this.queue.filter((p) => !p.uid || p.uid === uid) : [];
  }

  private tell() {
    this.listeners.forEach((trip, l) => l(this.pending(trip)));
  }

  /** All waiting files, or the photos of one trip: a photo is one, however many files it has, and so is an original still to go */
  private pending(photosOf?: string): PendingFiles {
    const free = freeData();
    const held = (p: Pending) => !!p.big && !p.now && !free;
    if (!photosOf) {
      const mine = this.mine();
      return { count: mine.length, held: mine.filter(held).length };
    }
    const mine = this.mine().filter((p) => p.key.startsWith(`photo-${photosOf}-`));
    const going = new Set(mine.filter((p) => !held(p)).map((p) => p.key.split("-")[2]));
    const waiting = mine.filter(held).length;
    return { count: going.size + waiting, held: waiting };
  }

  /** A better connection may have come: what failed often is tried again at once */
  private freshStart() {
    if (this.queue.some((p) => p.after)) this.queue = this.queue.map(({ after: _, ...p }) => p);
    if (this.drops.some((d) => d.after)) this.drops = this.drops.map(({ after: _, ...d }) => d);
  }

  /** What may go up now: originals wait for Wi-Fi, and go last. */
  private sendable(): Pending[] {
    const free = freeData();
    return this.mine()
      .filter((p) => (!p.big || p.now || free) && (p.after ?? 0) <= Date.now())
      .sort((a, b) => Number(!!a.big) - Number(!!b.big));
  }

  sendHeld() {
    this.freshStart();
    this.queue = this.queue.map((p) => (p.big ? { ...p, now: true } : p));
    this.save();
    void this.flush();
  }

  private save() {
    writeJSON(QUEUE_KEY, this.queue);
    this.tell();
  }

  private saveDrops(next: Drop[]) {
    this.drops = next;
    writeJSON(DROPS_KEY, next);
  }

  /** How many files are waiting on this phone in all, to go up or to be deleted, whoever they belong to. */
  waitingAll(): number {
    return this.queue.length + this.drops.length;
  }

  /** Files still waiting to upload from this phone, or only one trip's photos (`photosOf`). */
  onPending(cb: (pending: PendingFiles) => void, photosOf?: string): () => void {
    this.listeners.set(cb, photosOf);
    cb(this.pending(photosOf));
    return () => {
      this.listeners.delete(cb);
    };
  }

  enqueue(key: string, scope: BlobScope = "trip", big = false, thenDrop?: string) {
    // A move that was still waiting keeps its old copy to delete, unless the file is going back to that very place
    const drop = thenDrop ?? this.queue.find((p) => p.key === key)?.thenDrop;
    const uid = this.uid();
    const keep = drop && uid && drop !== uploadPath(key, uid, scope) ? { thenDrop: drop } : {};
    // Put back after it was deleted
    if (uid && this.drops.length) {
      const back = new Set(readPaths(key, uid));
      if (this.drops.some((d) => back.has(d.path))) this.saveDrops(this.drops.filter((d) => !back.has(d.path)));
    }
    this.queue = [...this.queue.filter((p) => p.key !== key), { key, scope, uid: uid ?? undefined, tries: 0, ...(big ? { big } : {}), ...keep }];
    this.save();
  }

  async put(key: string, blob: Blob, scope: BlobScope = "trip"): Promise<void> {
    await this.local.put(key, blob);
    this.enqueue(key, scope);
    void this.flush();
  }

  async get(key: string, once = false, here = false): Promise<Blob | undefined> {
    const cached = await this.local.get(key);
    if (cached || here) return cached;
    if (once) return this.download(key, false);
    let p = this.reading.get(key);
    if (!p) {
      p = this.download(key).finally(() => this.reading.delete(key));
      this.reading.set(key, p);
    }
    return p;
  }

  private async download(key: string, keep = true): Promise<Blob | undefined> {
    const uid = this.uid();
    if (!uid) return undefined;
    for (const path of readPaths(key, uid)) {
      try {
        const blob = await getBlob(ref(firebaseStorage(), path));
        if (keep) await this.local.put(key, blob);
        return blob;
      } catch {
        /* not there (or not ours): try the next place */
      }
    }
    return undefined;
  }

  async delete(key: string): Promise<void> {
    // Written down before anything is waited for: the app may be closing
    if (this.queue.some((p) => p.key === key)) {
      this.queue = this.queue.filter((p) => p.key !== key);
      this.save();
    }
    this.toDrop(key);
    await this.local.delete(key);
    await this.dropAll();
    this.retryLater();
  }

  private toDrop(key: string) {
    const uid = this.uid();
    if (!uid) return;
    const paths = readPaths(key, uid);
    this.saveDrops([...this.drops.filter((d) => !paths.includes(d.path)), ...paths.map((path) => ({ path, uid, tries: 0 }))]);
  }

  /** Deletes what this person removed, from the cloud too. What fails for a passing reason stays on the list. */
  private async dropAll(): Promise<void> {
    const uid = this.uid();
    if (!uid || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
    const now = this.drops.filter((d) => d.uid === uid && (d.after ?? 0) <= Date.now());
    if (!now.length) return;
    const gone = new Set<string>();
    await Promise.all(now.map(async (d) => (await this.dropOld(d.path)) && gone.add(d.path)));
    const tried = new Set(now.map((d) => d.path));
    // Another delete may have been added meanwhile: it stays as it is
    this.saveDrops(this.drops.filter((d) => !gone.has(d.path)).map((d) => (tried.has(d.path) ? { ...d, ...failedOnce(d) } : d)));
  }

  /** A vault file switched between shared and private: upload it to the new place, then drop the old copy. */
  async move(key: string, from: BlobScope, to: BlobScope): Promise<void> {
    const uid = this.uid();
    if (!uid || !(await this.get(key))) return;
    const old = uploadPath(key, uid, from);
    // The old copy goes once the new one is up, whenever that is: offline it used to be left where it was
    // for good, so a document made private stayed readable by the trip's members (see upload()).
    this.enqueue(key, to, false, old && old !== uploadPath(key, uid, to) ? old : undefined);
    await this.flush();
  }

  /** Deletes a file's old copy. True when it is gone (or was never there); false to try again later. */
  private async dropOld(path: string): Promise<boolean> {
    try {
      await deleteObject(ref(firebaseStorage(), path));
      return true;
    } catch (e) {
      const code = (e as { code?: string }).code;
      return code === "storage/object-not-found" || !retryable(code);
    }
  }

  flush(): Promise<void> {
    if (!this.running) {
      this.running = this.drain().finally(() => {
        this.running = null;
        this.retryLater();
      });
    }
    return this.running;
  }

  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  /** Something failed for a passing reason (network, server busy): try again in a minute. */
  private retryLater() {
    // A file on a longer wait is looked at each minute too, and goes when its time has come
    const uid = this.uid();
    if (this.retryTimer || !(this.drops.some((d) => d.uid === uid) || this.mine().some((p) => !p.big || p.now || freeData())) || typeof window === "undefined") return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flush();
    }, 60_000);
  }

  private async drain(): Promise<void> {
    await this.dropAll();
    const tried = new Set<string>();
    for (let guard = 0; guard < 1000; guard++) {
      const uid = this.uid();
      if (!uid || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
      const next = this.sendable().filter((p) => !tried.has(p.key)).slice(0, PARALLEL);
      if (!next.length) return;
      next.forEach((p) => tried.add(p.key));
      await Promise.all(next.map((p) => this.upload(p, uid)));
    }
  }

  /** Uploads one item; it leaves the queue when done or when it can never work. */
  private async upload(item: Pending, uid: string): Promise<void> {
    const drop = () => {
      this.queue = this.queue.filter((p) => p.key !== item.key);
      this.save();
    };
    const again = () => {
      this.queue = this.queue.map((p) => (p.key === item.key ? { ...p, up: true, ...failedOnce(p) } : p));
      this.save();
    };
    // Uploaded on an earlier try: only the old copy is left to delete
    if (item.up && item.thenDrop) return (await this.dropOld(item.thenDrop)) ? drop() : again();
    const blob = await this.local.get(item.key);
    const path = uploadPath(item.key, uid, item.scope);
    if (!blob || !path) return drop();
    try {
      const meta = {
        contentType: blob.type || "application/octet-stream",
        ...(path.startsWith("badges/") ? { customMetadata: { owner: uid } } : {}),
      };
      const at = ref(firebaseStorage(), path);
      await (blob.size > IN_PIECES ? uploadBytesResumable(at, blob, meta) : uploadBytes(at, blob, meta));
      // Deleted while it was on its way up: it goes again
      if (!this.queue.some((p) => p.key === item.key)) {
        this.toDrop(item.key);
        return this.dropAll();
      }
      if (item.big) await this.local.delete(item.key);
      if (item.thenDrop && !(await this.dropOld(item.thenDrop))) return again();
      return drop();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (!retryable(code)) {
        console.warn(`[blobs] gave up on ${item.key}: ${code ?? (e as Error).message}`);
        return drop();
      }
      this.queue = this.queue.map((p) => (p.key === item.key ? { ...p, ...failedOnce(p) } : p));
      this.save();
    }
  }
}
