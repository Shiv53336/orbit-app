import { createStore, del, get, keys, set, type UseStore } from "idb-keyval";

const fullListeners = new Set<() => void>();

/** Told when a file could not be written because the phone is out of space. Returns the way to stop listening. */
export function onStorageFull(cb: () => void): () => void {
  fullListeners.add(cb);
  return () => void fullListeners.delete(cb);
}

const isFull = (e: unknown) => /quota|no space|disk.?full/i.test(`${(e as Error)?.name ?? ""} ${(e as Error)?.message ?? ""}`);

/**
 * Binary storage for photos and vault files. IndexedDB on device (offline by
 * nature); falls back to memory where IndexedDB is unavailable.
 */
export class BlobStore {
  private store: UseStore | null = null;
  private memory = new Map<string, Blob>();
  /** IndexedDB can't be opened at all here. A write that fails does not set this: see put(). */
  private failed = false;

  private db(): UseStore | null {
    if (this.failed) return null;
    if (!this.store) {
      try {
        if (typeof indexedDB === "undefined") throw new Error("no indexedDB");
        this.store = createStore("orbit-blobs", "blobs");
      } catch {
        this.failed = true;
        return null;
      }
    }
    return this.store;
  }

  /**
   * Saves a file. One failed write (a full phone, mostly) used to switch the whole store to memory for the
   * session: everything already saved became unreadable, and every later photo lived in memory only, so its
   * upload was lost when the app closed. Now only the file that could not be written is kept in memory, the
   * next write tries the disk again, and a full phone is said out loud (onStorageFull).
   */
  async put(key: string, blob: Blob): Promise<void> {
    const store = this.db();
    if (store) {
      try {
        await set(key, blob, store);
        this.memory.delete(key);
        return;
      } catch (e) {
        if (isFull(e)) fullListeners.forEach((l) => l());
      }
    }
    this.memory.set(key, blob);
  }

  async get(key: string): Promise<Blob | undefined> {
    const local = this.memory.get(key);
    if (local) return local;
    const store = this.db();
    if (!store) return undefined;
    try {
      return await get<Blob>(key, store);
    } catch {
      return undefined;
    }
  }

  async delete(key: string): Promise<void> {
    this.memory.delete(key);
    const store = this.db();
    if (!store) return;
    try {
      await del(key, store);
    } catch {
      /* ignore */
    }
  }

  /** Every key on this device (IndexedDB and the in-memory fallback). */
  async keys(): Promise<string[]> {
    const out = new Set(this.memory.keys());
    const store = this.db();
    if (store) {
      try {
        for (const k of await keys(store)) if (typeof k === "string") out.add(k);
      } catch {
        /* ignore */
      }
    }
    return [...out];
  }
}
