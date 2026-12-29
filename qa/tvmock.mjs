// The approved To-do and Vault, to stand beside the app.
import http from "node:http"; import fs from "node:fs"; import { launch, b64 } from "./lib.mjs";
const srv = http.createServer((q, a) => { const p = new URL("." + q.url.split("?")[0], new URL("./mock/", import.meta.url)); if (!fs.existsSync(p)) { a.statusCode = 404; return a.end(); } a.setHeader("content-type", p.pathname.endsWith("html") ? "text/html" : "image/jpeg"); a.end(fs.readFileSync(p)); }).listen(0); await new Promise((r) => srv.on("listening", r));
const br = await launch(), c = await br.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, reducedMotion: "reduce" }), p = await c.newPage();
const open = async (h) => { await p.goto("about:blank"); await p.goto(`http://localhost:${srv.address().port}/traveller.html#${h}`); await p.waitForTimeout(1800); };
const shot = async (n) => { await p.waitForTimeout(600); b64("P", "mocktv-" + n, await p.screenshot({ type: "jpeg", quality: 66 })); };
const tap = async (re) => console.log(re, await p.evaluate((re) => { const x = new RegExp(re, "i"); const e = [...document.querySelectorAll("button,[role=button],[role=tab],a,[data-x]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; }).find((e) => x.test(((e.getAttribute("aria-label") || "") + " " + e.innerText.replace(/\s+/g, " ")).trim())); e?.click(); return !!e; }, re));
const down = (y) => p.evaluate((y) => document.getElementById("fscr")?.scrollTo({ top: y }), y);
await open("tasks"); await shot("todo-top"); await down(400); await shot("todo-list"); await open("tasks"); await tap("Just me"); await shot("todo-me"); await open("tasks"); await tap("^\\+? ?Add( |$)"); await shot("todo-add");
await open("vault"); await shot("vault-top"); await down(400); await shot("vault-wallet"); await open("vault"); await tap("Show the ticket|^Show"); await shot("vault-paper"); await open("vault"); await tap("^\\+? ?Add( |$)"); await shot("vault-add");
process.exit(0);
