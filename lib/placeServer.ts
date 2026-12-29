/**
 * The place search server, and the one door to it.
 *
 * THE ONE SETTING: NEXT_PUBLIC_PLACES_URL, the address of a Photon server's search ("https://places.example.com/api/").
 * Left out, it is the public server (photon.komoot.io), which is free, run for everybody and not meant for a launched
 * app: docs/PLACES.md says what a launch needs. Nothing else changes with the address.
 *
 * The public server stops answering a phone that asks several things at once: a 75 stop plan got 6 pins. So every
 * search goes through one line here: one at a time and a second apart, what somebody types before what Orbit looks for
 * by itself, and a pause when the server says it is too much.
 */
export const DEFAULT_PLACES_URL = "https://photon.komoot.io/api/";

export function placesUrlFrom(setting: string | undefined | null): string {
  const raw = (setting ?? "").trim();
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" || u.protocol === "http:") return raw;
  } catch {
    /* not an address: the public server */
  }
  return DEFAULT_PLACES_URL;
}

export const PLACES_URL = placesUrlFrom(process.env.NEXT_PUBLIC_PLACES_URL);

/** The same server's answer to "what stands here": Photon has it beside its search, at /reverse */
export function reverseUrl(c: { lat: number; lng: number }, places = PLACES_URL): string {
  const u = new URL(places);
  u.pathname = u.pathname.replace(/\/(?:api\/?)?$/, "/reverse");
  u.search = new URLSearchParams({ ...Object.fromEntries(u.searchParams), lat: String(c.lat), lon: String(c.lng), lang: "en" }).toString();
  return u.toString();
}

/** Between two searches Orbit makes by itself, and before one that somebody is waiting for */
export const GAP_MS = 1100;
export const TYPED_GAP_MS = 250;
/** After "too many requests" Orbit's own searches wait this long, twice as long each time it says so again */
export const PAUSE_MS = 20_000;
const MAX_PAUSE_MS = 5 * 60_000;

/** The search could not be made: no signal, or the server is busy. It says nothing about whether the place is on the map. */
export class PlacesError extends Error {
  constructor(
    message: string,
    /** The server asked for a pause */
    readonly busy = false,
  ) {
    super(message);
  }
}

interface Waiting {
  url: string;
  typed: boolean;
  signal?: AbortSignal;
  done: (json: unknown) => void;
  fail: (e: unknown) => void;
}

const line: Waiting[] = [];
let running = false;
let lastAt = -Infinity;
let pausedUntil = 0;
let refusals = 0;

/** How long Orbit's own searches still have to wait after the server said "too much" (ms) */
export const pauseLeft = (now = Date.now()): number => Math.max(0, pausedUntil - now);

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function pump(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (;;) {
      // Somebody who is typing goes first; what was given up meanwhile goes without being asked
      for (let i = line.length - 1; i >= 0; i--) if (line[i].signal?.aborted) line.splice(i, 1)[0].fail(new DOMException("Aborted", "AbortError"));
      if (!line.length) return;
      const at = Math.max(0, line.findIndex((w) => w.typed));
      const w = line[at];
      const wait = Math.max(w.typed ? 0 : pauseLeft(), lastAt + (w.typed ? TYPED_GAP_MS : GAP_MS) - Date.now());
      if (wait > 0) {
        // In short steps, so a word typed meanwhile need not wait behind a pause
        await sleep(Math.min(wait, 250));
        continue;
      }
      line.splice(at, 1);
      lastAt = Date.now();
      await ask(w);
    }
  } finally {
    running = false;
  }
}

async function ask(w: Waiting): Promise<void> {
  let res: Response;
  try {
    res = await fetch(w.url, { signal: w.signal });
  } catch (e) {
    if (w.signal?.aborted) return w.fail(e);
    // A refusal can reach a browser as a plain failure, without its number (it carries no "other sites may read this")
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (!offline) rest();
    return w.fail(new PlacesError("Search failed", !offline));
  }
  if (!res.ok) {
    const busy = res.status === 429 || res.status === 403 || res.status >= 500;
    if (busy) rest(Number(res.headers?.get?.("retry-after")) * 1000);
    return w.fail(new PlacesError(`Search failed (${res.status})`, busy));
  }
  refusals = 0;
  pausedUntil = 0;
  try {
    w.done(await res.json());
  } catch (e) {
    w.fail(w.signal?.aborted ? e : new PlacesError("Search failed (no answer)"));
  }
}

function rest(askedFor?: number) {
  const ms = askedFor && askedFor > 0 ? askedFor : PAUSE_MS * 2 ** Math.min(refusals, 5);
  refusals++;
  pausedUntil = Math.max(pausedUntil, Date.now() + Math.min(MAX_PAUSE_MS, ms));
}

/** Asks the place server. `typed`: somebody is waiting for the answer. */
export function askPlaces(params: URLSearchParams, opts: { signal?: AbortSignal; typed?: boolean } = {}): Promise<unknown> {
  if (opts.signal?.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise((done, fail) => {
    line.push({ url: `${PLACES_URL}${PLACES_URL.includes("?") ? "&" : "?"}${params}`, typed: !!opts.typed, signal: opts.signal, done, fail });
    void pump();
  });
}

/** For tests */
export function resetPlaces(): void {
  line.length = 0;
  lastAt = -Infinity;
  pausedUntil = 0;
  refusals = 0;
}
