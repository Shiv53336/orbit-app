// Performance QA: only what speed, heavy and the films don't show
const T = "#trip-desert";
/** Every address the page and its helper ask for, with what kept it */
const watch = async (h) => { const seen = []; h.ctx.on("request", (r) => { try { seen.push({ u: r.url().replace(/^https?:\/\/[^/]+/, ""), sw: !!r.serviceWorker?.() }); } catch { seen.push({ u: String(r.url()) }); } }); return seen; };
const kept = () => (async () => { const out = {}; for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname); return { ctl: !!navigator.serviceWorker?.controller, out }; })();
const loaded = () => performance.getEntriesByType("resource").map((e) => [new URL(e.name).pathname, e.initiatorType, Math.round(e.startTime), e.decodedBodySize]);
/** Position of the plan's tabs, each frame, around a tap on one of them */
const track = async (h, words, ms) => h.eval(async ([w, ms]) => {
  const tab = () => window.__qa.find("^" + w + "$", 0, true) ?? window.__qa.find(w, 0, false), out = [], t0 = performance.now();
  const main = tab().closest("main"), at = (x) => { const e = tab(), r = e?.getBoundingClientRect(); out.push([Math.round(x - t0), r ? +r.top.toFixed(1) : null, main ? Math.round(main.scrollTop) : null]); };
  at(performance.now()); tab().click(); at(performance.now());
  while (performance.now() - t0 < ms) at(await new Promise((q) => requestAnimationFrame(q)));
  return out; }, [words, ms]);
/** Scrolls to the very end in steps, waiting for rows that come with scrolling. Notes any gap left empty at the bottom */
const toEnd = async (h, sel, step) => h.eval(async ([sel, step]) => {
  const main = [...document.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 24 && e.clientHeight > 150).sort((a, b) => b.clientHeight - a.clientHeight)[0];
  const log = [], count = () => document.querySelectorAll(sel).length; let still = 0, last = -1;
  for (let i = 0; i < 1200 && still < 15; i++) { main.scrollTop += step; await new Promise((q) => requestAnimationFrame(q)); const s = main.scrollTop, c = count(); if (i % 10 === 0) log.push([Math.round(s), main.scrollHeight, c]); still = s === last ? still + 1 : 0; last = s; }
  return { end: main.scrollTop, height: main.scrollHeight, view: main.clientHeight, count: count(), nodes: document.querySelectorAll("*").length, log }; }, [sel, step]);

export const EXTRA = [
  // One visit with signal, then none, with the browser's own copies gone
  { id: "perf-offline", site: true, world: "desert", hash: "#orbits", go: async (h) => {
    const seen = await watch(h); await h.wait(15000); await h.shot("1-online"); h.data("kept", await h.eval(kept)); h.data("asked", seen);
    await h.cdp.send("Network.enable"); await h.cdp.send("Network.clearBrowserCache"); await h.ctx.setOffline(true);
    h.data("really-off", await h.eval(async () => { try { return (await fetch("/robots.txt?probe=" + Math.random())).status; } catch (e) { return String(e); } }));
    await h.page.reload({ waitUntil: "commit" }).catch((e) => h.data("reload-error", String(e.message))); await h.wait(5000); await h.shot("2-nosignal-home");
    h.data("words-home", await h.items()); await h.tap("Open Desert week", 0, false, 3000); await h.shot("3-nosignal-trip"); h.data("words-trip", await h.items());
  } },
  // A new person's first visit: what is fetched, and is any small stop picture among it. 15 s on the welcome
  { id: "perf-firstvisit", site: true, world: "first", go: async (h) => { await h.wait(15000); h.data("loaded", await h.eval(loaded)); h.data("kept", await h.eval(kept)); await h.shot("1"); } },
  // 25 s in a trip: now the small pictures may come
  { id: "perf-tripart", site: true, world: "desert", hash: T, go: async (h) => { await h.wait(4000); h.data("kept-4s", await h.eval(kept)); await h.wait(22000); h.data("kept-26s", await h.eval(kept)); } },
  // The same with data saving on
  { id: "perf-savedata", site: true, world: "desert", hash: T, go: async (h) => {
    await h.page.addInitScript(() => Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true, effectiveType: "4g", addEventListener() {}, removeEventListener() {} } }));
    await h.eval(async () => { for (const k of await caches.keys()) await caches.delete(k); }); await h.page.reload(); await h.wait(22000); h.data("kept", await h.eval(kept)); } },
  // The pictures behind the cover tiles
  { id: "perf-cover", world: "desert", hash: "#orbits", go: async (h) => { await h.tap("Options for Desert week"); await h.tap("Change cover"); await h.wait(1200); await h.shot("1");
    h.data("tiles", await h.eval(() => [...document.querySelectorAll(".in-covers img")].map((i) => { const r = i.getBoundingClientRect(); return [i.currentSrc.replace(/^.*\/art\//, "").slice(0, 60), i.naturalWidth, i.naturalHeight, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), i.closest("button")?.getAttribute("aria-pressed")]; }))); } },
  { id: "perf-cover820", world: "desert", hash: "#orbits", w: 820, h: 1180, dpr: 1.5, go: async (h) => { await h.tap("Options for Desert week"); await h.tap("Change cover"); await h.wait(1200); await h.shot("1"); } },
  // Long lists to their very end
  { id: "perf-exp-end", world: "heavy", hash: `${T}-expenses`, go: async (h) => { await h.shot("1-top"); h.data("start", await h.eval(() => [document.querySelectorAll(".mn-box > *").length, document.querySelectorAll("*").length])); h.data("end", await toEnd(h, ".mn-box > *", 240)); await h.wait(600); await h.shot("2-end"); h.data("words", await h.items());
    h.data("want", await h.eval(() => { const d = JSON.parse(localStorage.getItem("orbit.v1.db")); return Object.values(d.items.desert ?? {}).map((c) => Object.keys(c ?? {}).length); })); } },
  { id: "perf-photo-end", world: "heavy", hash: `${T}-photos`, go: async (h) => { await h.shot("1-top"); h.data("start", await h.eval(() => [document.querySelectorAll("[data-photo-id]").length, document.querySelectorAll("*").length])); h.data("end", await toEnd(h, "[data-photo-id]", 240)); await h.wait(900); await h.shot("2-end"); h.data("words", await h.items()); } },
  // Map from deep in the plan, a film with the tabs' place in every frame, then Notes
  { id: "perf-map", world: "desert", hash: T, film: true, go: async (h) => { await h.wait(1500); await h.tap("Upcoming Day 3", 0, false, 900); await h.scroll(400); await h.wait(600); await h.mark("Map"); h.data("map", await track(h, "Map", 2500)); await h.mark("Notes"); h.data("notes", await track(h, "Notes", 1500)); await h.mark("Days"); h.data("days", await track(h, "Days", 1500)); } },
  { id: "perf-map-top", world: "desert", hash: T, film: true, go: async (h) => { await h.wait(1500); h.data("map", await track(h, "Map", 2500)); } },
  { id: "perf-map320", world: "desert", hash: T, w: 320, h: 568, film: true, go: async (h) => { await h.wait(1500); await h.tap("Upcoming Day 3", 0, false, 900); await h.scroll(400); await h.wait(600); h.data("map", await track(h, "Map", 2500)); } },
  // The welcome left alone: how many times a second it paints, and does it come to rest
  { id: "perf-rest", world: "first", film: true, go: async (h) => {
    const paints = async () => h.eval(async () => { const P = CanvasRenderingContext2D.prototype, was = P.drawImage; let n = 0; P.drawImage = function (...a) { n++; return was.apply(this, a); }; let f = 0; const t0 = performance.now(); while (performance.now() - t0 < 1000) { await new Promise((q) => requestAnimationFrame(q)); f++; } P.drawImage = was; return { draws: n, screen: f, at: Math.round(t0) }; });
    const out = []; for (let i = 0; i < 26; i++) { out.push(await paints()); await h.wait(600); if (i === 4) await h.shot("moving"); } await h.shot("rest-a"); await h.wait(1500); await h.shot("rest-b"); await h.mark("touch"); await h.page.touchscreen.tap(180, 300); for (let i = 0; i < 3; i++) out.push(await paints()); h.data("paints", out); } },
  // Memory of the opening's pictures: every unpacked picture and canvas, and when it is let go
  ...[[360, 640], [412, 915], [780, 360]].map(([w, hh]) => ({ id: `perf-memory-${w}`, world: "first", w, h: hh, dpr: 2, reduce: false, go: async (h) => {
    await h.page.addInitScript(() => { const L = (window.__bmp = []), was = window.createImageBitmap; window.createImageBitmap = async (...a) => { const b = await was.apply(window, a); const r = { w: b.width, h: b.height, at: Math.round(performance.now()), gone: null }; L.push(r); const c = b.close.bind(b); b.close = () => { r.gone = Math.round(performance.now()); c(); }; return b; }; });
    await h.eval(() => localStorage.removeItem("orbit.v1.introSeen")); await h.page.reload(); await h.wait(7000); await h.shot("day");
    h.data("bitmaps", await h.eval(() => ({ list: window.__bmp, canvas: [...document.querySelectorAll("canvas")].map((c) => [c.width, c.height]), imgs: [...document.images].map((i) => [i.currentSrc.split("/").pop(), i.naturalWidth, i.naturalHeight]) }))); } })),
];
