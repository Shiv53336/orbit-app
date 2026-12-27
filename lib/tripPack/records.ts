import { readJSON, writeJSON } from "../storage";
import { restorePack, type PackState } from "./machine";
import type { MapManifest } from "./types";

/**
 * What the phone remembers about each trip's pack (localStorage; the files themselves are in the pack
 * store). It is keyed by trip, not by account, and nothing here needs the network or a sign-in to read:
 * a phone with no signal still knows its packs.
 */
export interface PackRecord {
  tripId: string;
  tripName: string;
  /** Last day of the trip, YYYY-MM-DD: packs of trips that are over are offered for removal */
  endISO: string;
  state: PackState;
  /** Size and checksum of each small file as written */
  plan?: { bytes: number; sha256: string };
  contacts?: { bytes: number; sha256: string };
  /** Vault files by blob key, as last checked on this phone */
  tickets?: Record<string, { bytes: number; sha256: string }>;
  /** The map file on the phone, or on its way */
  map?: MapManifest;
  /** Pieces of the map the last check found damaged: fetched again on the next save */
  redo?: number[];
}

const KEY = "orbit.v1.packs";

export function loadPacks(): Record<string, PackRecord> {
  const all = readJSON<Record<string, PackRecord>>(KEY, {});
  return all && typeof all === "object" ? all : {};
}

export function loadPack(tripId: string): PackRecord | null {
  const r = loadPacks()[tripId];
  return r ? { ...r, state: restorePack(r.state) } : null;
}

export function savePack(record: PackRecord): void {
  writeJSON(KEY, { ...loadPacks(), [record.tripId]: record });
}

export function forgetPack(tripId: string): void {
  const all = loadPacks();
  delete all[tripId];
  writeJSON(KEY, all);
}

/** Bytes a pack holds that removing it gives back: the map and the two small copies. Vault files stay in the vault. */
export function packBytes(r: PackRecord): number {
  const map = r.state.parts.map;
  return (map.status === "saved" ? (map.total ?? 0) : map.done) + (r.plan?.bytes ?? 0) + (r.contacts?.bytes ?? 0);
}

/** Packs of trips that ended more than `graceDays` ago, biggest first: the ones worth offering to remove. */
export function pastPacks(all: Record<string, PackRecord>, todayISO: string, graceDays = 2): PackRecord[] {
  const cut = new Date(`${todayISO}T00:00:00Z`).getTime() - graceDays * 86_400_000;
  return Object.values(all)
    .filter((r) => r.state.phase !== "idle" && new Date(`${r.endISO}T00:00:00Z`).getTime() < cut)
    .sort((a, b) => packBytes(b) - packBytes(a));
}
