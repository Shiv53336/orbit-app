import { MAP_URL } from "./mapStyle";

/**
 * Brings the online map's pieces to MapLibre and keeps the ones that were looked at on this phone, so the same part of
 * the map is there again with no signal. (The trip pack saves a trip's whole area on purpose: lib/tripPack.) One piece
 * that can't be had is a gap in the map and nothing more.
 *
 * The map server names a new folder for every version of its map, in the description at MAP_URL. A piece is kept under
 * its own number, whatever folder it came from.
 */
export const MAP_PROTOCOL = "orbit-map";
export const MAP_TILES = `${MAP_PROTOCOL}://{z}/{x}/{y}`;

const STORE = "orbit-map-1";
const KEEP = 500;
/** Trimmed this many at a time, so it isn't done for every piece */
const SLACK = 80;
const WAIT_MS = 25_000;
const HOME = "https://map.orbit.invalid/";

/** What of `caches` is used here, so a test can stand in for it */
export interface PieceStore {
  get(key: string): Promise<ArrayBuffer | null>;
  put(key: string, data: ArrayBuffer): Promise<void>;
}

const phoneStore: PieceStore = {
  async get(key) {
    try {
      const hit = await (await caches.open(STORE)).match(HOME + key);
      return hit ? await hit.arrayBuffer() : null;
    } catch {
      return null;
    }
  },
  async put(key, data) {
    try {
      const store = await caches.open(STORE);
      await store.put(HOME + key, new Response(data.slice(0)));
      if (++added % 20) return;
      const all = await store.keys();
      if (all.length > KEEP + SLACK) await Promise.all(all.filter((r) => !r.url.endsWith("/about")).slice(0, all.length - KEEP).map((r) => store.delete(r)));
    } catch {
      /* no room, or no such store in this browser: the map just isn't kept */
    }
  },
};
let added = 0;

async function bring(url: string, signal?: AbortSignal): Promise<Response> {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal?.addEventListener("abort", stop, { once: true });
  if (signal?.aborted) stop();
  const timer = setTimeout(stop, WAIT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    // The body has the same time limit
    const body = await res.arrayBuffer();
    return new Response(res.status === 204 || !body.byteLength ? null : body, { status: res.ok ? 200 : res.status });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

/** A reader of the map's pieces. One for the app (mapReader); tests make their own. */
export function makeReader(about: string = MAP_URL, store: PieceStore = phoneStore) {
  let folder: Promise<string> | null = null;
  /** The address of a piece, with {z}/{x}/{y} in it */
  const where = (again = false): Promise<string> => {
    if (again) folder = null;
    folder ??= (async () => {
      let text: string;
      try {
        const res = await bring(about);
        if (!res.ok) throw new Error(`The map server answered ${res.status}`);
        text = await res.text();
        void store.put("about", new TextEncoder().encode(text).buffer as ArrayBuffer);
      } catch (e) {
        const kept = await store.get("about");
        if (!kept) throw e;
        text = new TextDecoder().decode(kept);
        // From before: asked for again with the next piece
        setTimeout(() => (folder = null), 0);
      }
      const at = (JSON.parse(text) as { tiles?: string[] }).tiles?.[0];
      if (!at) throw new Error("The map server gave no address for its pieces");
      return at;
    })();
    folder.catch(() => (folder = null));
    return folder;
  };

  return async function piece(z: number, x: number, y: number, signal?: AbortSignal): Promise<ArrayBuffer> {
    const key = `${z}/${x}/${y}`;
    try {
      for (let turn = 0; ; turn++) {
        const at = await where(turn > 0);
        const res = await bring(at.replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`), signal);
        // The folder of an older version is taken away one day: ask once for today's
        if ((res.status === 404 || res.status === 410) && turn === 0) continue;
        if (!res.ok) throw new Error(`The map server answered ${res.status}`);
        const data = await res.arrayBuffer();
        void store.put(key, data);
        return data;
      }
    } catch (e) {
      if (signal?.aborted) throw e;
      const kept = await store.get(key);
      if (kept) return kept;
      throw e;
    }
  };
}

const attached = new WeakSet<object>();

/** Teaches MapLibre to read MAP_TILES addresses (once) */
export function attachMapReader(ml: { addProtocol(name: string, load: (...args: never[]) => unknown): void }): void {
  if (attached.has(ml)) return;
  const piece = makeReader();
  const load = async (ask: { url: string }, abort: AbortController) => {
    const [z, x, y] = ask.url.slice(MAP_PROTOCOL.length + 3).split("/").map(Number);
    return { data: await piece(z, x, y, abort?.signal) };
  };
  ml.addProtocol(MAP_PROTOCOL, load as never);
  attached.add(ml);
}
