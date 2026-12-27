import { readMapInfo } from "./mapSource";
import { PIECE, readRange, readWhole, savedBytes, type PackFiles } from "./store";
import type { MapManifest } from "./types";

/**
 * The check behind "Ready for no signal". Nothing is taken on trust: every part is read back from the
 * phone and its size and SHA-256 are compared with what was expected.
 */
export async function sha256Hex(data: ArrayBuffer | Blob): Promise<string> {
  const buf = data instanceof Blob ? await data.arrayBuffer() : data;
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type FileProblem = "missing" | "short" | "changed" | "not-a-map";

export interface FileCheck {
  ok: boolean;
  /** Bytes found on the phone */
  bytes: number;
  problem?: FileProblem;
  /** With a per-piece checksum list: the pieces that must be fetched again */
  badPieces?: number[];
}

/** A small file written whole (the plan, the contacts). */
export async function checkSmallFile(store: PackFiles, name: string, want: { bytes: number; sha256: string }): Promise<FileCheck> {
  const blob = await readWhole(store, name);
  if (!blob) return { ok: false, bytes: 0, problem: "missing" };
  if (blob.size !== want.bytes) return { ok: false, bytes: blob.size, problem: "short" };
  return (await sha256Hex(blob)) === want.sha256 ? { ok: true, bytes: blob.size } : { ok: false, bytes: blob.size, problem: "changed" };
}

/**
 * The map file: all of it is there, every piece has the checksum the server gave (or, without a piece
 * list, the whole file has), and it opens as a vector map. A file that is the right size but garbage
 * (a hotel Wi-Fi sign-in page saved 36 MB long) fails here, not on the mountain.
 */
export async function checkMapFile(store: PackFiles, name: string, m: Pick<MapManifest, "bytes" | "sha256" | "pieces" | "pieceBytes">): Promise<FileCheck> {
  const bytes = await savedBytes(store, name);
  if (bytes === 0) return { ok: false, bytes, problem: "missing" };
  if (bytes !== m.bytes) return { ok: false, bytes, problem: "short" };
  if (m.pieces?.length && (m.pieceBytes ?? PIECE) === PIECE) {
    const bad: number[] = [];
    for (let i = 0; i < m.pieces.length; i++) {
      const piece = await store.get(name, i);
      if (!piece || (await sha256Hex(piece)) !== m.pieces[i]) bad.push(i);
    }
    if (bad.length) return { ok: false, bytes, problem: "changed", badPieces: bad };
  } else if ((await sha256Hex(await readRange(store, name, 0, m.bytes))) !== m.sha256) {
    return { ok: false, bytes, problem: "changed" };
  }
  try {
    if (!(await readMapInfo(store, name)).vector) return { ok: false, bytes, problem: "not-a-map" };
  } catch {
    return { ok: false, bytes, problem: "not-a-map" };
  }
  return { ok: true, bytes };
}

/** A vault file: it is on the phone and as long as the vault says. Its checksum is remembered for the next check. */
export async function checkTicket(blob: Blob | undefined, want: { bytes: number; sha256?: string }): Promise<FileCheck & { sha256?: string }> {
  if (!blob) return { ok: false, bytes: 0, problem: "missing" };
  if (blob.size !== want.bytes) return { ok: false, bytes: blob.size, problem: "short" };
  const sha256 = await sha256Hex(blob);
  if (want.sha256 && want.sha256 !== sha256) return { ok: false, bytes: blob.size, problem: "changed", sha256 };
  return { ok: true, bytes: blob.size, sha256 };
}
