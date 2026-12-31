import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { seenFiles } from "./offlineHelper";

const SITE = "https://orbit.example";

describe("what the page hands to the offline helper", () => {
  it("is its own program files and the pictures seen so far, each once, but no film and nobody's own files", () => {
    const loaded = [`${SITE}/_next/static/chunks/a.js`, "/_next/static/chunks/a.js", `${SITE}/_next/static/css/b.css?v=1`, `${SITE}/art/p-temple.jpg`, `${SITE}/welcome/gloock.woff2`, `${SITE}/art/home-train.mp4`, `${SITE}/api/secret.jpg`, `blob:${SITE}/art/1`, "https://elsewhere.example/_next/static/x.js", "http://[", ""];
    expect(seenFiles(loaded, SITE)).toEqual(["/_next/static/chunks/a.js", "/_next/static/css/b.css?v=1", "/art/p-temple.jpg", "/welcome/gloock.woff2"]);
  });
});

/** The helper itself, run with a stand-in for the browser's cache and network */
function helper(server: Set<string>) {
  const asked: string[] = [];
  const net = { up: true };
  const stores = new Map<string, Map<string, string>>();
  const path = (r: string | { url: string }) => {
    const u = new URL(typeof r === "string" ? r : r.url, SITE);
    return u.pathname + u.search;
  };
  const get = async (r: string | { url: string }) => {
    const p = path(r);
    asked.push(p);
    if (!net.up) throw new TypeError("no signal");
    return { ok: server.has(p), body: p, clone: () => ({ ok: true, body: p }) };
  };
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, string>();
    stores.set(name, store);
    return {
      match: async (r: string | { url: string }) => (store.has(path(r)) ? { ok: true, body: store.get(path(r)) } : undefined),
      put: async (r: string | { url: string }, res: { body: string }) => void store.set(path(r), res.body),
      addAll: async (all: string[]) => {
        for (const f of all) store.set(path(f), (await get(f)).body);
      },
    };
  };
  const on: Record<string, (e: unknown) => void> = {};
  const self = { addEventListener: (k: string, f: (e: unknown) => void) => void (on[k] = f), skipWaiting: async () => undefined, clients: { claim: async () => undefined }, location: { origin: SITE } };
  const caches = {
    open: async (n: string) => open(n),
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
    match: async (r: string | { url: string }) => {
      for (const n of stores.keys()) {
        const hit = await open(n).match(r);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), { self, caches, fetch: get, URL, Promise, Response: { error: () => ({ ok: false }) } });
  const send = async (kind: string, more: object = {}) => {
    const waits: Promise<unknown>[] = [];
    on[kind]({ waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<unknown>) => waits.push(p), ...more });
    return (await Promise.all(waits))[0] as { ok: boolean } | undefined;
  };
  return {
    net,
    asked,
    visit: async () => {
      await send("install");
      await send("activate");
    },
    say: (data: unknown) => send("message", { data }),
    open: (p: string, mode = "no-cors") => send("fetch", { request: { method: "GET", url: SITE + p, mode } }),
  };
}

const CHUNKS = Array.from({ length: 26 }, (_, i) => `/_next/static/chunks/${i}.js`);
const site = () => new Set(["/", "/manifest.webmanifest", "/icons/icon.svg", "/icons/icon-192.png", ...CHUNKS]);

describe("the offline helper", () => {
  it("opens the whole program with no signal after one visit", async () => {
    const h = helper(site());
    await h.visit();
    await h.say({ keep: CHUNKS });
    h.net.up = false;
    expect((await h.open("/", "navigate"))?.ok).toBe(true);
    for (const c of CHUNKS) expect((await h.open(c))?.ok, c).toBe(true);
  });

  it("keeps the rest when one file is gone, and asks for none twice", async () => {
    const h = helper(site());
    await h.visit();
    await h.say({ keep: ["/_next/static/chunks/gone.js", ...CHUNKS] });
    const before = h.asked.length;
    await h.say({ keep: CHUNKS });
    expect(h.asked.length).toBe(before);
    h.net.up = false;
    expect((await h.open(CHUNKS[25]))?.ok).toBe(true);
  });

  it("shows the pictures seen before it was there with no signal, and fetches no others", async () => {
    const seen = ["/art/lake.jpg", "/art/p-temple.jpg", "/art/own-stop.jpg"];
    const h = helper(new Set([...site(), ...seen]));
    await h.visit();
    await h.say({ keep: [...CHUNKS, ...seen] });
    expect(h.asked.filter((p) => p.startsWith("/art/")).sort()).toEqual([...seen].sort());
    h.net.up = false;
    for (const p of seen) expect((await h.open(p))?.ok, p).toBe(true);
    expect((await h.open("/art/desert.jpg"))?.ok).toBe(false);
  });

  it("fetches no drawing on the first visit, only once the page asks for them", async () => {
    const h = helper(site());
    await h.visit();
    await h.say({ keep: CHUNKS });
    expect(h.asked.filter((p) => p.startsWith("/art/"))).toEqual([]);
    await h.say({ art: true });
    expect(h.asked.filter((p) => p.startsWith("/art/")).length).toBeGreaterThan(70);
  });

  it("keeps nothing it isn't meant to", async () => {
    const h = helper(site());
    await h.visit();
    const before = h.asked.length;
    await h.say({ keep: ["https://elsewhere.example/x.js", "/api/secret", "/api/art/x.jpg", "/art/home-train.mp4", "/art/../api/x.jpg", 4] });
    await h.say(null);
    expect(h.asked.length).toBe(before);
  });
});
