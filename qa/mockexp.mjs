// The approved Expenses, to stand beside the app.
import http from "node:http"; import fs from "node:fs"; import { launch, b64 } from "./lib.mjs";
const srv = http.createServer((q, a) => { const p = new URL("." + q.url.split("?")[0], new URL("./mock/", import.meta.url)); if (!fs.existsSync(p)) { a.statusCode = 404; return a.end(); } a.setHeader("content-type", p.pathname.endsWith("html") ? "text/html" : "image/jpeg"); a.end(fs.readFileSync(p)); }).listen(0); await new Promise((r) => srv.on("listening", r));
const br = await launch(), c = await br.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, reducedMotion: "reduce" }), p = await c.newPage();
const open = async () => { await p.goto("about:blank"); await p.goto(`http://localhost:${srv.address().port}/traveller.html#expenses`); await p.waitForTimeout(2000); };
const shot = async (n) => { await p.waitForTimeout(700); b64("P", "mockexp-" + n, await p.screenshot({ type: "jpeg", quality: 66 })); };
const tap = async (re) => { const ok = await p.evaluate((re) => { const x = new RegExp(re, "i"); const e = [...document.querySelectorAll("button,[role=button],[role=tab],[role=radio],a,[data-exp],[data-x]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.top < innerHeight; }).find((e) => x.test((e.getAttribute("aria-label") || "") + " " + e.innerText.replace(/\s+/g, " ").trim())); e?.click(); return !!e; }, re); console.log(re, ok); };
await open(); await shot("top"); await p.evaluate(() => document.getElementById("fscr")?.scrollTo({ top: 400 })); await shot("list");
await open(); await tap("^ ?Balances"); await shot("balances"); await open(); await tap("^ ?Breakdown"); await shot("breakdown");
await open(); await tap("add expense|^ ?Add$"); await shot("add"); await open(); await p.evaluate(() => document.getElementById("fscr")?.scrollTo({ top: 300 })); await tap("Paid by"); await shot("detail"); await open(); await tap("Settle up"); await p.waitForTimeout(6000); await shot("bill");
process.exit(0);
