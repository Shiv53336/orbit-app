import { PIECE, savedBytes, type PackFiles } from "./store";

/**
 * Downloads one big file into the pack store, a piece at a time, with byte-range requests.
 *  - Real progress: bytes are counted as they arrive, not per finished piece.
 *  - Resume: it starts at the first byte that is not on the phone yet. A dropped connection or a
 *    closed app costs at most the piece that was in flight.
 *  - It refuses to mix two versions of a file: if the server's file is not the size the manifest
 *    promised, what was saved is thrown away and the caller is told.
 */
export type DownloadFailure = "network" | "server" | "changed" | "storage" | "aborted";

export class DownloadError extends Error {
  constructor(
    readonly kind: DownloadFailure,
    message: string,
  ) {
    super(message);
  }
}

export interface DownloadOptions {
  url: string;
  /** The file's name in the pack store */
  name: string;
  /** Its size, from the manifest */
  bytes: number;
  store: PackFiles;
  fetch?: typeof fetch;
  signal?: AbortSignal;
  onProgress?: (done: number) => void;
  /** Pieces to fetch again even though they are on the phone (the check found them damaged) */
  redo?: number[];
  /** Give up on a piece when nothing has arrived for this long (default 30 s): a dead signal often hangs instead of failing */
  stallMs?: number;
}

const totalOf = (res: Response): number | null => {
  const m = /\/(\d+)\s*$/.exec(res.headers.get("Content-Range") ?? "");
  return m ? Number(m[1]) : null;
};

async function readBody(res: Response, onBytes: (n: number) => void): Promise<Blob> {
  const reader = res.body?.getReader?.();
  if (!reader) {
    const blob = await res.blob();
    onBytes(blob.size);
    return blob;
  }
  const chunks: BlobPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value as BlobPart);
    onBytes(value.byteLength);
  }
  return new Blob(chunks);
}

/** Resolves with the number of bytes on the phone (always `bytes`), or throws a DownloadError. */
export async function downloadFile(o: DownloadOptions): Promise<number> {
  const get = o.fetch ?? fetch;
  const lastPiece = Math.ceil(o.bytes / PIECE) - 1;
  for (const i of o.redo ?? []) {
    // Only this piece is dropped; the pieces after it stay and are skipped below
    await fetchPiece(i);
  }
  let at = await savedBytes(o.store, o.name, o.bytes);
  // A short piece in the middle (a cut-off write) is replaced: start again at its first byte
  at = Math.floor(at / PIECE) * PIECE === at ? at : Math.floor(at / PIECE) * PIECE;
  o.onProgress?.(at);
  for (let i = Math.floor(at / PIECE); i <= lastPiece; i++) {
    const have = await o.store.get(o.name, i);
    const want = i === lastPiece ? o.bytes - i * PIECE : PIECE;
    if (have?.size === want) {
      // Already here (the file was resumed, or a damaged piece before it was re-fetched)
      at = i * PIECE + want;
      o.onProgress?.(at);
      continue;
    }
    await fetchPiece(i, (n) => o.onProgress?.(i * PIECE + n));
    at = i * PIECE + want;
    o.onProgress?.(at);
  }
  return at;

  async function fetchPiece(i: number, onBytes?: (inPiece: number) => void): Promise<void> {
    if (o.signal?.aborted) throw new DownloadError("aborted", "stopped");
    const from = i * PIECE;
    const to = Math.min(o.bytes, from + PIECE) - 1;
    let res: Response;
    let blob: Blob;
    // One controller per piece: stopped by the caller's signal, or by the watchdog when the connection goes quiet
    const piece = new AbortController();
    const onStop = () => piece.abort();
    o.signal?.addEventListener("abort", onStop);
    let stalled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ((stalled = true), piece.abort()), o.stallMs ?? 30_000);
    };
    alive();
    try {
      res = await get(o.url, { headers: { Range: `bytes=${from}-${to}` }, signal: piece.signal });
      alive();
      if (res.status !== 206 && !(res.status === 200 && from === 0 && o.bytes <= PIECE)) {
        if (res.status === 200) throw new DownloadError("server", "the map server does not serve byte ranges");
        if (res.status === 416 || res.status === 404 || res.status === 410) throw new DownloadError("changed", `the map file is gone or shorter (${res.status})`);
        throw new DownloadError("server", `the map server answered ${res.status}`);
      }
      const total = res.status === 206 ? totalOf(res) : null;
      if (total != null && total !== o.bytes) throw new DownloadError("changed", `the map file is ${total} bytes, not ${o.bytes}`);
      let got = 0;
      blob = await readBody(res, (n) => (alive(), onBytes?.((got += n))));
    } catch (e) {
      if (e instanceof DownloadError) {
        if (e.kind === "changed") await o.store.remove(o.name);
        throw e;
      }
      if (stalled) throw new DownloadError("network", "nothing arrived for a while");
      if (o.signal?.aborted || (e as Error)?.name === "AbortError") throw new DownloadError("aborted", "stopped");
      throw new DownloadError("network", (e as Error)?.message ?? "connection lost");
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onStop);
    }
    // A connection that closes early gives a short body with no error: don't keep it as a whole piece
    if (blob.size !== to - from + 1) throw new DownloadError("network", `piece ${i} came ${blob.size} bytes long, not ${to - from + 1}`);
    try {
      await o.store.put(o.name, i, blob);
    } catch (e) {
      throw new DownloadError("storage", (e as Error)?.message ?? "the phone would not save it");
    }
  }
}
