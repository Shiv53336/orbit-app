// The Plan's ticket, day cards and forms at several sizes, beside the approved page
import http from "node:http"; import fs from "node:fs"; import { launch, phone, serve, b64, audit, out } from "./lib.mjs";
const br = await launch(), res = [];
const names = (s) => { const t = s["orbit.v1.db"].trips.tirth; t.days[4].stops = []; t.days[4].title = "Rest day"; t.days[8].stay = "The Shangri-La Rasa Sayang Resort and Spa, Batu Ferringhi"; };
const sm = { w: 360, h: 640 }, lg = {};
const L = [
  ["top", {}, null], ["top", { ...sm }, null], ["top", { ...sm, z: 2, dark: true }, null], ["top", { z: 2 }, null], ["top", { dark: true }, null],
  ["days", {}, '[data-day="3"]'], ["days", { ...sm }, '[data-day="3"]'], ["days", { ...sm, z: 1.3 }, '[data-day="3"]'], ["days", { ...sm, z: 2 }, '[data-day="3"]'], ["days", { dark: true }, '[data-day="5"]'], ["days", { z: 2, dark: true }, '[data-day="5"]'],
  ["open", {}, '[data-day="2"]'], ["open", { ...sm, z: 2 }, '[data-day="2"]'], ["open", { ...sm, dark: true }, '[data-day="2"]'],
  ["client", { world: "client", hash: "#trip-varan" }, null], ["client", { world: "client", hash: "#trip-varan", ...sm, z: 2 }, '[data-day="2"]'],
  ["invite", { world: "empty", hash: "#trip-empty", ...sm }, "section[aria-labelledby^=invite]"], ["invite", { world: "empty", hash: "#trip-empty", ...sm, z: 2, dark: true }, "section[aria-labelledby^=invite]"],
  ["form", {}, null, "f"], ["form", { ...sm, z: 2, dark: true }, null, "f"], ["menu", { ...sm }, null, "m"],
];
const srv = {}; const q = [...L];
await Promise.all([0, 1, 2].map(async () => { for (let x; (x = q.shift()); ) { const [name, o, see, act] = x; const z = o.z ?? 1; srv[z] ??= serve(z); const s = await srv[z]; const id = `${name}-${o.w ?? 412}${z > 1 ? "-z" + z : ""}${o.dark ? "-dark" : ""}`;
  try { const ph = await phone(br, s.url, { world: "tirth", patch: o.world ? undefined : names, ...o }); await ph.fresh(o.hash ?? "#trip-tirth"); const p = ph.page; await p.waitForTimeout(900);
    if (act) { await p.evaluate(() => document.querySelector('[aria-label="More for Day 2"]').click()); await p.waitForTimeout(600); if (act === "f") { await p.evaluate(() => [...document.querySelectorAll("[role=dialog] button")].find((b) => /Name this day/.test(b.innerText)).click()); await p.waitForTimeout(600); } }
    if (see) { await p.evaluate((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: "start" }); }, see); await p.waitForTimeout(500); }
    b64("P", "look-" + id, await p.screenshot({ type: "jpeg", quality: 62 })); res.push({ id, issues: (await p.evaluate(audit)).issues.filter((i) => !["small-tap", "under-clock", "soft-picture"].includes(i.k)) }); await ph.ctx.close(); } catch (e) { console.log("NO ", id, String(e.message).slice(0, 200)); } } }));
out("looks", res);
if (process.env.MOCK) { const sv = http.createServer((q, a) => { const p = new URL("." + q.url.split("?")[0], new URL("./mock/", import.meta.url)); if (!fs.existsSync(p)) { a.statusCode = 404; return a.end(); } a.setHeader("content-type", p.pathname.endsWith("html") ? "text/html" : "image/jpeg"); a.end(fs.readFileSync(p)); }).listen(0); await new Promise((r) => sv.on("listening", r));
  const c = await br.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, reducedMotion: "reduce" }), p = await c.newPage(); await p.goto(`http://localhost:${sv.address().port}/traveller.html#plan`); await p.waitForTimeout(1500); const top = (t) => p.evaluate((t) => { const e = [...document.querySelectorAll("*")].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 40 && e.clientHeight > 300); if (e) e.scrollTop = t; }, t);
  b64("P", "mock-plan-0", await p.screenshot({ type: "jpeg", quality: 66 })); await top(480); await p.waitForTimeout(400); b64("P", "mock-plan-1", await p.screenshot({ type: "jpeg", quality: 66 })); await top(1100); await p.waitForTimeout(400); b64("P", "mock-plan-2", await p.screenshot({ type: "jpeg", quality: 66 })); }
process.exit(0);
