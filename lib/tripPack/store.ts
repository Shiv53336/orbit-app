import { clear, createStore, del, get, keys, set, type UseStore } from "idb-keyval";

/**
 * Where a trip pack's files live on the phone. A file is kept as numbered pieces of PIECE bytes, so
 *  - a download that breaks keeps every piece it finished and goes on from the next one,
 *  - the map reads a few KB at any offset without loading a 40 MB file into memory.
 * The app's own IndexedDB store for photos and vault files is separate (lib/repo/blobs.ts); it is not copied here.
 */
export const PIECE = 1024 * 1024;

export interface PackFiles {
  put(name: string, index: number, data: Blob): Promise<void>;
  get(name: string, index: number): Promise<Blob | undefined>;
  /** The piece numbers saved for a file, in order. */
  pieces(name: string): Promise<number[]>;
  /** Removes a file, or with a name ending in "/" every file under it. */
  remove(name: string): Promise<void>;
  /** Every file name with at least one piece. */
  names(): Promise<string[]>;
}

const SEP = "#";
const keyOf = (name: string, index: number) => `${name}${SEP}${String(index).padStart(6, "0")}`;
const parse = (key: string): [string, number] => {
  const at = key.lastIndexOf(SEP);
  return [key.slice(0, at), Number(key.slice(at + 1))];
};
const under = (name: string, target: string) => (target.endsWith("/") ? name.startsWith(target) : name === target);

/** In memory: unit tests, and browsers where IndexedDB is blocked (nothing survives a restart there, and the pack says so). */
export class MemoryPackFiles implements PackFiles {
  readonly kind = "memory" as const;
  private map = new Map<string, Blob>();
  async put(name: string, index: number, data: Blob) {
    this.map.set(keyOf(name, index), data);
  }
  async get(name: string, index: number) {
    return this.map.get(keyOf(name, index));
  }
  async pieces(name: string) {
    return [...this.map.keys()].map(parse).filter(([n]) => n === name).map(([, i]) => i).sort((a, b) => a - b);
  }
  async remove(name: string) {
    for (const k of [...this.map.keys()]) if (under(parse(k)[0], name)) this.map.delete(k);
  }
  async names() {
    return [...new Set([...this.map.keys()].map((k) => parse(k)[0]))];
  }
}

/** IndexedDB, one record per piece. Works in browsers, installed web apps and the Android app's web view. */
export class IdbPackFiles implements PackFiles {
  readonly kind = "idb" as const;
  private store: UseStore;
  constructor(db = "orbit-packs") {
    this.store = createStore(db, "pieces");
  }
  async put(name: string, index: number, data: Blob) {
    await set(keyOf(name, index), data, this.store);
  }
  async get(name: string, index: number) {
    return get<Blob>(keyOf(name, index), this.store);
  }
  private async all(): Promise<[string, number][]> {
    return (await keys(this.store)).filter((k): k is string => typeof k === "string").map(parse);
  }
  async pieces(name: string) {
    return (await this.all()).filter(([n]) => n === name).map(([, i]) => i).sort((a, b) => a - b);
  }
  async remove(name: string) {
    for (const [n, i] of await this.all()) if (under(n, name)) await del(keyOf(n, i), this.store);
  }
  async names() {
    return [...new Set((await this.all()).map(([n]) => n))];
  }
  /** Everything, for sign-out on a shared phone (lib/wipe.ts). */
  async clear() {
    await clear(this.store);
  }
}

let files: PackFiles | null = null;

/** The store this phone uses. Falls back to memory when IndexedDB is missing. */
export function packFiles(): PackFiles {
  if (!files) {
    try {
      if (typeof indexedDB === "undefined") throw new Error("no indexedDB");
      files = new IdbPackFiles();
    } catch {
      files = new MemoryPackFiles();
    }
  }
  return files;
}

/** How many bytes of a file are saved without a gap from the start: where a broken download goes on from. */
export async function savedBytes(store: PackFiles, name: string, total?: number): Promise<number> {
  const have = await store.pieces(name);
  let bytes = 0;
  for (let i = 0; have[i] === i; i++) {
    const size = (await store.get(name, i))?.size ?? 0;
    bytes += size;
    if (size < PIECE) break; // a short piece is the end of the file, or of what arrived
  }
  return total == null ? bytes : Math.min(bytes, total);
}

/** Reads `length` bytes at `offset`. Throws when a piece is missing: a half-saved file never reads as a whole one. */
export async function readRange(store: PackFiles, name: string, offset: number, length: number): Promise<ArrayBuffer> {
  const out = new Uint8Array(length);
  let done = 0;
  for (let i = Math.floor(offset / PIECE); done < length; i++) {
    const piece = await store.get(name, i);
    if (!piece) throw new Error(`pack file ${name}: piece ${i} is missing`);
    const from = Math.max(0, offset - i * PIECE);
    const part = piece.slice(from, from + (length - done));
    out.set(new Uint8Array(await part.arrayBuffer()), done);
    done += part.size;
    if (piece.size < PIECE) break; // a short piece is the last one: the file ends here
  }
  return done === length ? out.buffer : out.buffer.slice(0, done);
}

/** Writes a whole small file (the plan, the contacts) in one go, replacing what was there. */
export async function writeWhole(store: PackFiles, name: string, data: Blob): Promise<void> {
  await store.remove(name);
  for (let i = 0; i * PIECE < Math.max(1, data.size); i++) await store.put(name, i, data.slice(i * PIECE, (i + 1) * PIECE));
}

/** The whole file as one Blob, or undefined when no piece is saved. Pieces are joined by reference, not copied. */
export async function readWhole(store: PackFiles, name: string): Promise<Blob | undefined> {
  const have = await store.pieces(name);
  if (!have.length) return undefined;
  const parts: Blob[] = [];
  for (let i = 0; have[i] === i; i++) {
    const p = await store.get(name, i);
    if (!p) break;
    parts.push(p);
  }
  return new Blob(parts);
}
