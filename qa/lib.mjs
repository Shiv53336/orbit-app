import { writeSync as wr } from "node:fs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { chromium } from "playwright";
import { WORLDS, NOW } from "./worlds.mjs";
export { NOW };
const ROOT = new URL("..", import.meta.url).pathname;
const raw = fs.readFileSync(ROOT + ".preview/local.html", "utf8");
/** Android's text size: every font size and fixed line height times the setting, as WebView's text zoom does. */
export const zoomed = (z) => z === 1 ? raw : raw.replace(/<style>([\s\S]*?)<\/style>/, (_, css) => `<style>${css
  .replace(/font-size:\s*([^;}!]+)/g, (m, v) => /^(inherit|medium|1em|\.?\d*\.?\d+em|\d+%)$/.test(v.trim()) ? m : `font-size:calc((${v.trim()})*${z})`)
  .replace(/line-height:\s*(\d*\.?\d+)(px|rem)/g, (_, n, u) => `line-height:${n * z}${u}`)}</style>`);
const MIME = { ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".pbf": "application/x-protobuf", ".css": "text/css", ".mp3": "audio/mpeg" };
export const missing = new Set();
export function serve(z = 1) {
  const html = zoomed(z).replace(/<head[^>]*>/, (m) => `${m}<script type="importmap">{"imports":{"mediabunny":"/_mb/mediabunny.min.mjs"}}</script>`);
  return new Promise((r) => { const s = http.createServer((q, a) => {
    const p = decodeURIComponent(q.url.split(/[?#]/)[0]);
    if (p === "/" || p === "/index.html") { a.setHeader("content-type", "text/html"); return a.end(html); }
    const f = p.startsWith("/_mb/") ? path.join(ROOT, "node_modules/mediabunny/dist/bundles", path.basename(p)) : path.join(ROOT, "public", path.normalize(p));
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { missing.add(p); a.statusCode = 404; return a.end(); }
    a.setHeader("content-type", MIME[path.extname(f)] ?? "application/octet-stream"); fs.createReadStream(f).pipe(a);
  }).listen(0, () => r({ url: `http://localhost:${s.address().port}/`, close: () => s.close() })); });
}
export const launch = () => chromium.launch({ ...(process.env.CHROME ? { channel: "chrome" } : {}), args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] });
const put = (l) => { let b = Buffer.from(l); while (b.length) { try { b = b.subarray(wr(1, b)); } catch (e) { if (e.code !== "EAGAIN") throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); } } };
export const b64 = (kind, id, buf) => { const s = buf.toString("base64"); const n = Math.ceil(s.length / 7600); for (let i = 0; i < n; i++) put(`@@${kind}|${id}|${i}|${n}|${s.slice(i * 7600, (i + 1) * 7600)}\n`); };
export const out = (kind, o) => b64("J", kind, Buffer.from(JSON.stringify(o)));
/** One phone with a world on it. */
export async function phone(browser, base, { world, w = 412, h = 892, dark = false, dpr = 1.5, tz = "Asia/Kolkata", locale = "en-IN", bar = 28, nav = 24, perms = [], offline = false, reduce = true, now = NOW, patch }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, colorScheme: dark ? "dark" : "light", timezoneId: tz, locale, permissions: perms, reducedMotion: reduce ? "reduce" : "no-preference" });
  const seed = WORLDS[world](); if (dark && seed["orbit.v1.prefs"]) seed["orbit.v1.prefs"].theme = "dark"; if (patch) patch(seed);
  const store = Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const shots = Object.values(seed["orbit.v1.db"]?.items ?? {}).flatMap((i) => Object.values(i.photos ?? {}).map((p) => p.blobKey));
  await ctx.addInitScript(({ store, now, bar, nav }) => {
    const off = now - Date.now(), RD = Date;
    class FD extends RD { constructor(...a) { a.length ? super(...a) : super(RD.now() + off); } static now() { return RD.now() + off; } }
    window.Date = FD;
    if (!sessionStorage.getItem("qa-seeded")) { localStorage.clear(); for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v); sessionStorage.setItem("qa-seeded", "1"); }
    const put = () => { const r = document.documentElement; if (!r) return setTimeout(put, 5); r.style.setProperty("--safe-area-inset-top", bar + "px"); r.style.setProperty("--safe-area-inset-bottom", nav + "px"); }; put();
    window.addEventListener("DOMContentLoaded", () => { const d = document.createElement("div"); d.id = "qa-bar"; d.setAttribute("aria-hidden", "true"); d.style.cssText = `position:fixed;left:0;right:0;top:0;height:${bar}px;z-index:2147483000;pointer-events:none;display:flex;justify-content:space-between;align-items:center;padding:0 22px;font:600 13px/1 Roboto,sans-serif;color:#1a1a1a`; d.innerHTML = "<span>10:30</span><span>5G ▲ ▮ 82%</span>"; document.body.appendChild(d); });
  }, { store, now, bar, nav });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push("page: " + String(e.message).slice(0, 200))); page.on("console", (m) => m.type() === "error" && !/Failed to load resource|net::/.test(m.text()) && errs.push("console: " + m.text().slice(0, 200)));
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  await page.goto(base);
  if (shots.length) await page.evaluate(async (keys) => { // made-up photos: the app's own drawings, cropped
    const arts = ["river", "coast", "hills", "island", "palace", "temple", "snow", "forest", "ruins", "city"];
    const { promise: db, resolve } = Promise.withResolvers(); const r = indexedDB.open("orbit-blobs"); r.onupgradeneeded = () => r.result.createObjectStore("blobs"); r.onsuccess = () => resolve(r.result); const d = await db;
    if (!d.objectStoreNames.contains("blobs")) return;
    const blobs = await Promise.all(arts.map((a) => fetch(`/art/${a}.jpg`).then((x) => x.blob())));
    const tx = d.transaction("blobs", "readwrite"); keys.forEach((k, i) => tx.objectStore("blobs").put(blobs[i % arts.length], k)); await new Promise((q) => (tx.oncomplete = q)); d.close();
  }, shots).catch((e) => console.log("seed photos:", e.message));
  const fresh = async (hash = "") => { await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, store).catch(() => {}); await page.goto("about:blank"); await page.goto(base + hash); await page.waitForTimeout(650); };
  if (offline) await ctx.setOffline(true);
  return { ctx, page, errs, fresh, store };
}
/** What a careful eye would measure on the screen as it stands. Only what is in view and not covered. */
export function audit() {
  const W = innerWidth, H = innerHeight, res = [], seen = new Set();
  const vis = (e) => { const s = getComputedStyle(e); return s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05; };
  const alpha = (e) => { let o = 1; for (let x = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; return o; };
  const name = (e) => { let s = e.tagName.toLowerCase(); const c = (typeof e.className === "string" ? e.className : "").trim().split(/\s+/).slice(0, 4).join("."); if (c) s += "." + c; return s; };
  const add = (k, e, r, x = "") => { const t = (e.innerText || e.getAttribute("aria-label") || e.alt || "").replace(/\s+/g, " ").slice(0, 90); const id = k + name(e) + t.slice(0, 30); if (seen.has(id)) return; seen.add(id); res.push({ k, t, el: name(e), r: [r.left, r.top, r.width, r.height].map(Math.round), x }); };
  const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[ ,/]+/).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; } const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (a, b) => { const o = a[3]; return [0, 1, 2].map((i) => a[i] * o + b[i] * (1 - o)).concat(1); };
  const onTop = (e, x, y) => { const t = document.elementFromPoint(x, y); return !t || t === e || e.contains(t) || t.contains(e) ? null : t; };
  if (document.documentElement.scrollWidth > W + 1) res.push({ k: "sideways", t: `page is ${document.documentElement.scrollWidth}px wide on a ${W}px phone`, el: "html", r: [0, 0, W, H], x: "" });
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode()); ) {
    const txt = n.nodeValue.trim(), e = n.parentElement; if (!txt || !e || e.closest("#qa-bar,script,style,noscript") || !vis(e) || alpha(e) < 0.1) continue;
    const rg = document.createRange(); rg.selectNodeContents(n); const r = rg.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 2 || r.top > H - 2) continue;
    if (e.closest("[aria-hidden=true]") && r.width < 3) continue; const cs = getComputedStyle(e);
    if (cs.clip !== "auto" && r.width < 3) continue; const eb = e.getBoundingClientRect(); if (eb.width <= 1 || eb.height <= 1) continue;
    let clipX = 0, clipY = 0, dots = false;
    for (let x = e, i = 0; x && i < 5; x = x.parentElement, i++) { const s = getComputedStyle(x), b = x.getBoundingClientRect(); if (/hidden|clip/.test(s.overflowX) && (r.right > b.right + 1.5 || r.left < b.left - 1.5)) { clipX = Math.max(clipX, r.right - b.right, b.left - r.left); dots ||= s.textOverflow === "ellipsis"; } if (/hidden|clip/.test(s.overflowY) && r.bottom > b.bottom + 3 && b.height > 0) { clipY = Math.max(clipY, r.bottom - b.bottom); if (s.webkitLineClamp !== "none") dots = true; } }
    const inView = r.top > 0 && r.bottom < H; const cx = Math.min(W - 2, Math.max(2, r.left + r.width / 2)), cy = r.top + r.height / 2;
    const cov = inView ? onTop(e, cx, cy) : null;
    if (clipX > 2) add(dots ? "cut-dots" : "cut-hard", e, r, `${Math.round(clipX)}px hidden of ${Math.round(r.width)}`); else if (clipY > 4) add(dots ? "cut-lines" : "cut-hard", e, r, `${Math.round(clipY)}px hidden below`);
    if (cov) { const bar = cov.closest("[role=dialog],nav,header"); if (!bar) add("covered", e, r, "by " + name(cov) + " " + (cov.innerText || "").slice(0, 40)); continue; }
    if (!clipX && (r.right > W + 1 || r.left < -1)) { let sc = false; for (let x = e; x; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth + 2) sc = true; if (!sc) add("off-side", e, r, `${Math.round(Math.max(r.right - W, -r.left))}px past the edge`); }
    if (inView && r.top < 26 && r.bottom > 6) { const col = lum(rgb(cs.color)); add("under-clock", e, r, `text at ${Math.round(r.top)}px, colour ${col.toFixed(2)}`); }
    const fs = parseFloat(cs.fontSize); if (fs < 11 && txt.length > 1) add("tiny", e, r, fs.toFixed(1) + "px");
    for (const m of n.nodeValue.matchAll(/[\p{L}\p{N}]{4,}/gu)) { if (/[\u3040-\u9fff\u0e00-\u0eff]/.test(m[0])) continue; const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); const q = [...g.getClientRects()].filter((z) => z.width > 1); if (q.length > 1 && q[q.length - 1].top > q[0].top + 6) { add("word-split", e, r, m[0]); break; } }
    if (inView) { let bg = null, pic = false, stack = []; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.backgroundImage !== "none" && /url|gradient/.test(s.backgroundImage)) { pic = true; break; } const c = rgb(s.backgroundColor); if (c[3] > 0.02) { stack.push(c); if (c[3] > 0.98) break; } }
      const at = document.elementsFromPoint(cx, cy); const i0 = at.indexOf(e); if (at.slice(i0 + 1).some((x) => /IMG|CANVAS|VIDEO|svg/i.test(x.tagName) && !x.contains(e))) pic = true;
      if (!pic && stack.length) { bg = [255, 255, 255, 1]; for (const c of stack.reverse()) bg = over(c, bg); let fg = rgb(cs.color); fg[3] *= alpha(e); fg = over(fg, bg); const a = lum(fg), b = lum(bg), ct = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); const big = fs >= 24 || (fs >= 18.6 && +cs.fontWeight >= 700); const off = e.closest("[disabled],[aria-disabled=true]"); if (ct < (big ? 3 : 4.5) - 0.05 && !off) add("faint", e, r, `${ct.toFixed(2)}:1 at ${fs.toFixed(0)}px`); } }
  }
  const taps = [...document.querySelectorAll("button,a[href],[role=button],[role=tab],[role=switch],[role=checkbox],input,select,textarea")].filter((e) => vis(e) && !e.closest("#qa-bar"));
  const boxes = [];
  for (const e of taps) { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 4 || r.top > H - 4 || r.right < 4 || r.left > W - 4) continue; const a = getComputedStyle(e, "::after"), p = getComputedStyle(e, "::before"); const grow = [a, p].map((s) => (s.content !== "none" && s.position === "absolute" ? [parseFloat(s.width) || 0, parseFloat(s.height) || 0] : [0, 0])); const w = Math.max(r.width, ...grow.map((g) => g[0])), h = Math.max(r.height, ...grow.map((g) => g[1]));
    const lab = e.closest("label")?.getBoundingClientRect(); const ww = Math.max(w, lab?.width ?? 0), hh = Math.max(h, lab?.height ?? 0); if ((ww < 40 || hh < 40) && !/INPUT/.test(e.tagName + (e.type === "file" ? "" : "x"))) add("small-tap", e, r, `${Math.round(ww)}×${Math.round(hh)}`);
    if (!(e.innerText || "").trim() && !e.getAttribute("aria-label") && !e.getAttribute("aria-labelledby") && !e.title && !e.querySelector("img[alt]:not([alt='']),[aria-label],title") && !/INPUT|SELECT|TEXTAREA/.test(e.tagName)) add("no-name", e, r);
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && e.type !== "file" && e.type !== "hidden" && !e.getAttribute("aria-label") && !e.getAttribute("aria-labelledby") && !e.closest("label") && !(e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`))) add("field-no-name", e, r, e.placeholder || "");
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2; if (cx > 0 && cx < W && cy > 30 && cy < H - 30) { const c = onTop(e, cx, cy); if (c && !c.closest("[role=dialog],nav,header,label")) add("tap-blocked", e, r, "by " + name(c)); }
    boxes.push([e, r]); }
  for (const i of document.images) { const r = i.getBoundingClientRect(); if (r.width < 8 || r.bottom < 0 || r.top > H || !vis(i)) continue; if (i.complete && !i.naturalWidth) add("broken-picture", i, r, i.src.slice(-60)); else if (i.naturalWidth && getComputedStyle(i).objectFit !== "contain") { const s = Math.max(r.width / i.naturalWidth, r.height / i.naturalHeight); if (s * 2.6 > 1.6 && r.width > 60) add("soft-picture", i, r, `${i.naturalWidth}px file drawn at ${Math.round(r.width * 2.6)}px, ${i.src.split("/").pop().slice(0, 30)}`); if (getComputedStyle(i).objectFit === "fill" && Math.abs(r.width / r.height / (i.naturalWidth / i.naturalHeight) - 1) > 0.06) add("stretched", i, r, i.src.split("/").pop().slice(0, 30)); } }
  const pics = {}; for (const i of document.images) { const r = i.getBoundingClientRect(); if (r.width > 20 && r.bottom > 0 && r.top < H && vis(i)) (pics[i.src.split("/").pop().slice(0, 40)] ??= []).push(1); }
  return { issues: res, pics: Object.fromEntries(Object.entries(pics).map(([k, v]) => [k, v.length])), text: document.body.innerText.replace(/\s+/g, " ").slice(0, 2500) };
}
export const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 10);
