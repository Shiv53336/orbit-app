import { clear, createStore, del, get, set, type UseStore } from "idb-keyval";
import { newId } from "./ids";
import { readJSON, writeJSON } from "./storage";
import type { UserId } from "./types";

/**
 * Photos picked for a trip and not read yet. They were kept only in the app's memory: closing Orbit at "Adding 5 of 20"
 * lost fifteen of them without a word. Each one is now written on a list at once, and its file is copied into a store of
 * its own while the queue works (lib/photos.ts). Opened again, Orbit goes on with the files it has and names the others.
 */
export interface Adding {
  /** Also the id the photo gets, so one that was just finished can't be added twice */
  id: string;
  tripId: string;
  memberId: string;
  by?: UserId;
  name: string;
  size: number;
  type: string;
  modified: number;
  /** Which open Orbit is working on it: another tab must not start on it too */
  tab: string;
  /** Orbit closed before the file was copied: only its name is left, to ask for it again */
  lost?: boolean;
}

const KEY = "orbit.v1.adding";
const NONE: Adding[] = [];
export const TAB = newId();

let cache: Adding[] | null = null;
const subs = new Set<() => void>();

export function adding(): Adding[] {
  if (typeof window === "undefined") return NONE;
  return (cache ??= readJSON<Adding[]>(KEY, []));
}

/** Read again before each change: another tab writes the same list */
function change(f: (list: Adding[]) => Adding[]) {
  cache = f(readJSON<Adding[]>(KEY, []));
  writeJSON(KEY, cache);
  subs.forEach((s) => s());
}

export function subscribeAdding(cb: () => void): () => void {
  subs.add(cb);
  return () => void subs.delete(cb);
}

let store: UseStore | null = null;
const files = (): UseStore | null => {
  if (typeof indexedDB === "undefined") return null;
  return (store ??= createStore("orbit-inbox", "files"));
};

/** Files still to copy, one after another so the photo being read isn't kept waiting */
let toCopy: { id: string; file: File }[] = [];
let copying = false;

async function copy() {
  if (copying) return;
  copying = true;
  for (let next = toCopy.shift(); next; next = toCopy.shift()) {
    const { id, file } = next;
    const wanted = () => adding().some((a) => a.id === id);
    if (!wanted()) continue;
    try {
      const db = files();
      if (!db) break;
      await set(id, file, db);
      // Read and shared while it was being copied
      if (!wanted()) await del(id, db);
    } catch {
      toCopy = []; // the phone is full: these stay on the list by name
    }
  }
  copying = false;
}

/** On the list at once, before anything is read; the copies follow. */
export function keepAdding(list: { item: Omit<Adding, "tab" | "lost">; file: File }[]) {
  holdTab();
  const ids = new Set(list.map((x) => x.item.id));
  change((all) => [...all.filter((a) => !ids.has(a.id)), ...list.map((x) => ({ ...x.item, tab: TAB }))]);
  toCopy.push(...list.map((x) => ({ id: x.item.id, file: x.file })));
  void copy();
}

/** Added, unreadable, or not wanted any more */
export function doneAdding(ids: string[]) {
  if (!adding().some((a) => ids.includes(a.id))) return;
  change((all) => all.filter((a) => !ids.includes(a.id)));
  const db = files();
  if (db) for (const id of ids) void del(id, db).catch(() => undefined);
}

export function forgetTripAdding(tripId: string) {
  doneAdding(adding().filter((a) => a.tripId === tripId).map((a) => a.id));
}

export async function wipeAdding(): Promise<void> {
  const db = files();
  if (db) await clear(db);
}

/** While Orbit is open in this tab it holds a lock with the tab's name, so another tab can tell */
let held = false;
function holdTab() {
  if (held || typeof navigator === "undefined" || !navigator.locks) return;
  held = true;
  void navigator.locks.request(`orbit-adding-${TAB}`, () => new Promise(() => undefined)).catch(() => undefined);
}
async function openTabs(): Promise<Set<string>> {
  try {
    const { held: locks = [] } = (await navigator.locks?.query()) ?? {};
    return new Set(locks.flatMap((l) => (l.name?.startsWith("orbit-adding-") ? [l.name.slice(13)] : [])));
  } catch {
    return new Set();
  }
}

/**
 * What an Orbit that has closed left behind for a trip, now this one's to finish: the files that were copied in time.
 * The others stay on the list as `lost`.
 */
export async function takeOver(tripId: string, uid: UserId | undefined): Promise<{ item: Adding; file: File }[]> {
  const left = () => adding().filter((a) => a.tripId === tripId && a.tab !== TAB && !a.lost && (!a.by || a.by === uid));
  if (!left().length) return [];
  holdTab();
  const open = await openTabs();
  const mine = left().filter((a) => !open.has(a.tab));
  const ids = new Set(mine.map((a) => a.id));
  if (!mine.length) return [];
  // Claimed before the files are read: a second call finds nothing left to take
  change((all) => all.map((a) => (ids.has(a.id) ? { ...a, tab: TAB } : a)));
  const out: { item: Adding; file: File }[] = [];
  const lost = new Set<string>();
  const db = files();
  for (const item of mine) {
    const blob = db ? await get<Blob>(item.id, db).catch(() => undefined) : undefined;
    if (blob?.size) out.push({ item: { ...item, tab: TAB }, file: new File([blob], item.name, { type: item.type || blob.type, lastModified: item.modified }) });
    else lost.add(item.id);
  }
  if (lost.size) change((all) => all.map((a) => (lost.has(a.id) ? { ...a, lost: true } : a)));
  return out;
}

/** Trips with photos left over from an Orbit that has closed */
export const tripsLeft = (uid: UserId): string[] => [...new Set(adding().filter((a) => a.tab !== TAB && !a.lost && (!a.by || a.by === uid)).map((a) => a.tripId))];
