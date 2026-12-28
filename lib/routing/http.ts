/**
 * How Orbit asks a route server for anything: politely.
 *  - one request at a time per server, with a pause between them
 *  - a time limit on every request
 *  - "slow down" (429) and "not now" (502, 503, 504) are waited out and tried again, a little longer each time
 *  - a server that keeps failing is left alone for a few minutes: requests come back "busy" at once
 * It never throws: the answer is the server's JSON or a reason.
 */

export interface HttpDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

export interface HttpRequest {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  /** Sent as JSON */
  body?: unknown;
  signal?: AbortSignal;
}

export interface Manners {
  /** Give up on one request after this long */
  timeoutMs: number;
  /** Pause between two requests to the same server */
  minGapMs: number;
  /** Extra tries after "slow down", "not now" or a dropped connection */
  retries: number;
  /** First wait before trying again; doubles each time */
  backoffMs: number;
  /** Never hold the queue longer than this for one wait */
  maxWaitMs: number;
  /** After this many failed requests in a row the server is left alone… */
  restAfterFails: number;
  /** …for this long */
  restMs: number;
}

export const MANNERS: Manners = { timeoutMs: 15_000, minGapMs: 1_100, retries: 2, backoffMs: 2_000, maxWaitMs: 20_000, restAfterFails: 3, restMs: 5 * 60_000 };

export type HttpFailure = {
  ok: false;
  /** "http": the server answered with an error the caller should read (status and json) */
  reason: "offline" | "timeout" | "busy" | "stopped" | "http" | "bad-reply";
  status?: number;
  json?: unknown;
  retryAfterMs?: number;
};
export type HttpResult = { ok: true; status: number; json: unknown } | HttpFailure;

export interface PoliteHttp {
  send(req: HttpRequest, manners?: Partial<Manners>): Promise<HttpResult>;
}

interface HostState {
  tail: Promise<unknown>;
  lastAt: number;
  fails: number;
  restUntil: number;
}

const SLOW_DOWN = new Set([429, 502, 503, 504]);

/** "Retry-After: 30" or an HTTP date. */
function retryAfterMs(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

export function createPoliteHttp(deps: Partial<HttpDeps> = {}): PoliteHttp {
  const d: HttpDeps = {
    fetch: deps.fetch ?? ((input, init) => fetch(input, init)),
    sleep: deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    now: deps.now ?? (() => Date.now()),
  };
  const hosts = new Map<string, HostState>();

  async function once(req: HttpRequest, timeoutMs: number): Promise<HttpResult> {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);
    const stop = () => ctrl.abort();
    req.signal?.addEventListener("abort", stop, { once: true });
    const gaveUp = (): HttpFailure | null => (req.signal?.aborted ? { ok: false, reason: "stopped" } : timedOut ? { ok: false, reason: "timeout" } : null);
    try {
      const hasBody = req.body !== undefined;
      const res = await d.fetch(req.url, {
        method: req.method ?? (hasBody ? "POST" : "GET"),
        headers: { Accept: "application/json", ...(hasBody ? { "Content-Type": "application/json" } : {}), ...req.headers },
        ...(hasBody ? { body: JSON.stringify(req.body) } : {}),
        signal: ctrl.signal,
      });
      let json: unknown;
      let readable = true;
      try {
        json = await res.json();
      } catch {
        readable = false;
      }
      const gone = gaveUp();
      if (gone) return gone;
      if (res.ok) return readable ? { ok: true, status: res.status, json } : { ok: false, reason: "bad-reply", status: res.status };
      if (SLOW_DOWN.has(res.status)) return { ok: false, reason: "busy", status: res.status, json, retryAfterMs: retryAfterMs(res.headers.get("Retry-After"), d.now()) };
      return { ok: false, reason: "http", status: res.status, json };
    } catch {
      return gaveUp() ?? { ok: false, reason: "offline" };
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener("abort", stop);
    }
  }

  async function run(req: HttpRequest, m: Manners, st: HostState): Promise<HttpResult> {
    if (req.signal?.aborted) return { ok: false, reason: "stopped" };
    const resting = st.restUntil - d.now();
    if (resting > 0) return { ok: false, reason: "busy", retryAfterMs: resting };
    let last: HttpResult;
    for (let attempt = 0; ; attempt++) {
      const gap = st.lastAt + m.minGapMs - d.now();
      if (st.lastAt && gap > 0) await d.sleep(gap);
      if (req.signal?.aborted) return { ok: false, reason: "stopped" };
      last = await once(req, m.timeoutMs);
      st.lastAt = d.now();
      if (last.ok || (last.reason !== "busy" && last.reason !== "offline") || attempt >= m.retries) break;
      const wait = last.retryAfterMs ?? m.backoffMs * 2 ** attempt;
      if (wait > m.maxWaitMs) break; // told to stay away for a long time: free the queue and rest instead
      await d.sleep(wait);
    }
    if (last.ok || last.reason === "http" || last.reason === "bad-reply") {
      st.fails = 0; // the server is up and answering
      return last;
    }
    if (last.reason === "stopped") return last;
    st.fails++;
    const now = d.now();
    if (last.retryAfterMs && last.retryAfterMs > m.maxWaitMs) st.restUntil = now + last.retryAfterMs;
    else if (st.fails >= m.restAfterFails) {
      st.restUntil = now + m.restMs;
      st.fails = 0;
    }
    return st.restUntil > now ? { ...last, retryAfterMs: st.restUntil - now } : last;
  }

  return {
    send(req, manners = {}) {
      let host: string;
      try {
        host = new URL(req.url).host;
      } catch {
        return Promise.resolve({ ok: false, reason: "offline" });
      }
      let st = hosts.get(host);
      if (!st) hosts.set(host, (st = { tail: Promise.resolve(), lastAt: 0, fails: 0, restUntil: 0 }));
      const state = st;
      const job = state.tail.then(() => run(req, { ...MANNERS, ...manners }, state)).catch((): HttpResult => ({ ok: false, reason: "offline" }));
      state.tail = job;
      return job;
    },
  };
}
