import { EARLY, fromRestFields, parseShared, SHARE_API, SHARE_ID, type RestValue, type SharedTrip } from "./shareLink";
import { readJSON, removeKey, writeJSON } from "./storage";

/**
 * Opening a view-only link (the /t page). The copy is read straight from Firestore's REST API with
 * a plain fetch: no sign-in, and no Firebase SDK to download first, so the plan shows quickly on a
 * slow phone. The security rules let anyone read one copy by its id and nothing else.
 *
 * The last copy seen is kept on the device, so the page still shows the plan with no signal.
 */

/** The address a copy is read from. */
export function sharedUrl(id: string, base: string = SHARE_API): string {
  return `${base}/sharedTrips/${encodeURIComponent(id)}`;
}

interface Answer {
  status: number;
  ok: boolean;
  json(): Promise<unknown>;
}
type Fetcher = (url: string, init?: { signal?: AbortSignal; cache?: RequestCache; credentials?: RequestCredentials; referrerPolicy?: ReferrerPolicy }) => Promise<Answer>;

/** The request the page already started for this link, if any. Used once. */
function takeEarly(id: string): Promise<Answer> | null {
  const g = globalThis as unknown as Record<string, { id?: string; res?: Promise<Answer> } | undefined>;
  const early = g[EARLY];
  if (!early) return null;
  delete g[EARLY];
  return early.id === id && early.res ? early.res : null;
}

/**
 * The plan behind a link. null: there is no such link (it was turned off, or never existed).
 * Throws when the server can't be reached or doesn't answer properly.
 */
export async function fetchShared(id: string, base: string = SHARE_API, fetcher: Fetcher = fetch, timeoutMs = 15_000): Promise<SharedTrip | null> {
  if (!SHARE_ID.test(id)) return null;
  if (process.env.NEXT_PUBLIC_REPO_PROVIDER === "local") return (await import("./shareLocal")).localShared(id);
  const stop = new AbortController();
  const late = new Promise<never>((_, reject) => stop.signal.addEventListener("abort", () => reject(new Error("The plan took too long to open"))));
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  const ask = () => fetcher(sharedUrl(id, base), { signal: stop.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  try {
    const early = base === SHARE_API ? takeEarly(id) : null;
    const res = await Promise.race([early ? early.catch(ask) : ask(), late]);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`The plan couldn't be opened (${res.status})`);
    const body = (await Promise.race([res.json(), late])) as { fields?: Record<string, RestValue> };
    const trip = parseShared(fromRestFields(body?.fields));
    if (!trip) throw new Error("The plan couldn't be read");
    return trip;
  } finally {
    clearTimeout(timer);
    late.catch(() => undefined);
  }
}

const cacheKey = (id: string) => `orbit.shared.v1.${id}`;

/** The copy this device saw last, for when there is no signal. */
export function cachedShared(id: string): SharedTrip | null {
  return SHARE_ID.test(id) ? parseShared(readJSON<unknown>(cacheKey(id), null)) : null;
}

/** Keeps the copy for next time. null: the link is gone, so its copy goes too. */
export function cacheShared(id: string, trip: SharedTrip | null): void {
  if (!SHARE_ID.test(id)) return;
  if (trip) writeJSON(cacheKey(id), trip);
  else removeKey(cacheKey(id));
}
