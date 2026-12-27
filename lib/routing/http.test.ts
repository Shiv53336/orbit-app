import { describe, expect, it } from "vitest";
import { createPoliteHttp, type HttpDeps } from "./http";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

/** A clock that only moves when the code sleeps, and a record of every sleep. */
function world(answers: (() => Response | Promise<Response>)[]) {
  let t = 1_000_000;
  const sleeps: number[] = [];
  const calls: { url: string; at: number; init?: RequestInit }[] = [];
  let open = 0;
  let mostOpen = 0;
  const deps: HttpDeps = {
    now: () => t,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url, at: t, init });
      open++;
      mostOpen = Math.max(mostOpen, open);
      await Promise.resolve();
      try {
        const next = answers.shift();
        if (!next) throw new TypeError("no answer queued");
        return await next();
      } finally {
        open--;
      }
    }) as typeof fetch,
  };
  return { deps, sleeps, calls, mostOpen: () => mostOpen, tick: (ms: number) => (t += ms) };
}

describe("polite requests", () => {
  it("returns the server's JSON, and sends a body as JSON", async () => {
    const w = world([() => json({ hello: 1 })]);
    const res = await createPoliteHttp(w.deps).send({ url: "https://r.example/route", body: { a: 1 }, headers: { "X-Api-Key": "k" } });
    expect(res).toEqual({ ok: true, status: 200, json: { hello: 1 } });
    expect(w.calls[0].init?.method).toBe("POST");
    expect(w.calls[0].init?.body).toBe('{"a":1}');
    expect(w.calls[0].init?.headers).toMatchObject({ "Content-Type": "application/json", "X-Api-Key": "k" });
  });

  it("sends one request at a time per server, with a pause between them", async () => {
    const w = world([() => json(1), () => json(2), () => json(3)]);
    const http = createPoliteHttp(w.deps);
    const all = await Promise.all([1, 2, 3].map((n) => http.send({ url: `https://r.example/${n}` }, { minGapMs: 1100 })));
    expect(all.map((r) => r.ok && r.json)).toEqual([1, 2, 3]);
    expect(w.mostOpen()).toBe(1);
    expect(w.sleeps).toEqual([1100, 1100]);
    expect(w.calls.map((c) => c.url)).toEqual(["https://r.example/1", "https://r.example/2", "https://r.example/3"]);
  });

  it("does not make one server wait for another", async () => {
    const w = world([() => json("a"), () => json("b")]);
    const http = createPoliteHttp(w.deps);
    await Promise.all([http.send({ url: "https://one.example/x" }), http.send({ url: "https://two.example/x" })]);
    expect(w.sleeps).toEqual([]);
  });

  it("waits and tries again when told to slow down, a little longer each time", async () => {
    const w = world([() => json({}, 429), () => json({}, 503), () => json({ ok: 1 })]);
    const res = await createPoliteHttp(w.deps).send({ url: "https://r.example/x" }, { minGapMs: 0, backoffMs: 2000 });
    expect(res.ok).toBe(true);
    expect(w.sleeps).toEqual([2000, 4000]);
  });

  it("waits as long as the server asks (Retry-After)", async () => {
    const w = world([() => json({}, 429, { "Retry-After": "7" }), () => json({ ok: 1 })]);
    const res = await createPoliteHttp(w.deps).send({ url: "https://r.example/x" }, { minGapMs: 0 });
    expect(res.ok).toBe(true);
    expect(w.sleeps).toEqual([7000]);
  });

  it("gives up after its tries and says the server is busy", async () => {
    const w = world([() => json({}, 429), () => json({}, 429), () => json({}, 429)]);
    const res = await createPoliteHttp(w.deps).send({ url: "https://r.example/x" }, { minGapMs: 0, retries: 2 });
    expect(res).toMatchObject({ ok: false, reason: "busy", status: 429 });
    expect(w.calls).toHaveLength(3);
  });

  it("does not hold the queue for a long Retry-After: the server rests and later requests come back at once", async () => {
    const w = world([() => json({}, 429, { "Retry-After": "600" }), () => json({ ok: 1 })]);
    const http = createPoliteHttp(w.deps);
    const first = await http.send({ url: "https://r.example/x" }, { minGapMs: 0 });
    expect(first).toMatchObject({ ok: false, reason: "busy", retryAfterMs: 600_000 });
    const second = await http.send({ url: "https://r.example/y" }, { minGapMs: 0 });
    expect(second).toMatchObject({ ok: false, reason: "busy" });
    expect(w.calls).toHaveLength(1);
    w.tick(600_001);
    expect((await http.send({ url: "https://r.example/z" }, { minGapMs: 0 })).ok).toBe(true);
  });

  it("leaves a server alone for a while after three failed requests in a row", async () => {
    const down = () => {
      throw new TypeError("network");
    };
    const w = world(Array.from({ length: 9 }, () => down));
    const http = createPoliteHttp(w.deps);
    const opts = { minGapMs: 0, retries: 0, restMs: 300_000 };
    expect(await http.send({ url: "https://r.example/1" }, opts)).toEqual({ ok: false, reason: "offline" });
    expect(await http.send({ url: "https://r.example/2" }, opts)).toEqual({ ok: false, reason: "offline" });
    expect(await http.send({ url: "https://r.example/3" }, opts)).toMatchObject({ ok: false, reason: "offline", retryAfterMs: 300_000 });
    expect(await http.send({ url: "https://r.example/4" }, opts)).toMatchObject({ ok: false, reason: "busy" });
    expect(w.calls).toHaveLength(3);
  });

  it("does not retry an answer that will not change: the error and its body go back to the caller", async () => {
    const w = world([() => json({ error_code: 442, error: "No path could be found for input" }, 400)]);
    const res = await createPoliteHttp(w.deps).send({ url: "https://r.example/x" });
    expect(res).toEqual({ ok: false, reason: "http", status: 400, json: { error_code: 442, error: "No path could be found for input" } });
    expect(w.calls).toHaveLength(1);
  });

  it("says so when a good status carries something that is not JSON", async () => {
    const w = world([() => new Response("<html>hello</html>", { status: 200 })]);
    expect(await createPoliteHttp(w.deps).send({ url: "https://r.example/x" })).toEqual({ ok: false, reason: "bad-reply", status: 200 });
  });

  it("stops waiting at the time limit", async () => {
    const hang = (async (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as typeof fetch;
    const res = await createPoliteHttp({ fetch: hang }).send({ url: "https://r.example/x" }, { timeoutMs: 20 });
    expect(res).toMatchObject({ ok: false, reason: "timeout" });
  });

  it("stops when the caller cancels, and does not count it against the server", async () => {
    const ctrl = new AbortController();
    const hang = (async (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as typeof fetch;
    const http = createPoliteHttp({ fetch: hang });
    const job = http.send({ url: "https://r.example/x", signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 5);
    expect(await job).toEqual({ ok: false, reason: "stopped" });
    ctrl.abort();
    expect(await http.send({ url: "https://r.example/y", signal: ctrl.signal })).toEqual({ ok: false, reason: "stopped" });
  });

  it("an address that is not one fails without a request", async () => {
    const w = world([]);
    expect(await createPoliteHttp(w.deps).send({ url: "not a url" })).toEqual({ ok: false, reason: "offline" });
    expect(w.calls).toHaveLength(0);
  });
});
