// Talks to the app's own web view with plain debugging messages (Playwright can't attach to a web view inside an app).
import { WORLDS } from "./worlds.mjs";
const [cmd, arg] = process.argv.slice(2); const late = setTimeout(() => { console.log("cdp: no answer", cmd, arg); process.exit(0); }, 20000);
let t; for (let i = 0; i < 6 && !t; i++) { try { t = (await (await fetch("http://127.0.0.1:9222/json/list")).json()).find((x) => x.type === "page"); } catch (e) { if (i === 5) { console.log("cdp:", e.message); process.exit(0); } } if (!t) await new Promise((r) => setTimeout(r, 1500)); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error("socket")); });
const run = (f, a) => new Promise((r) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result?.result?.value ?? JSON.stringify(d.result?.exceptionDetails ?? d.error ?? null)); }; ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: `(${f})(${JSON.stringify(a ?? null)})`, returnByValue: true, awaitPromise: true, userGesture: true } })); });
let r;
if (cmd === "seed") { const w = WORLDS[arg](); const d = Math.round((Date.now() - Date.parse("2026-12-29T10:30:00+05:30")) / 864e5); for (const x of Object.values(w["orbit.v1.db"]?.trips ?? {})) x.startDate = new Date(Date.parse(x.startDate) + d * 864e5).toISOString().slice(0, 10);
  r = await run((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); return Object.keys(localStorage).length; }, w); await new Promise((x) => setTimeout(x, 1500)); }
if (cmd === "go") r = await run((h) => { location.hash = "#" + h; return location.hash; }, arg);
if (cmd === "scroll") r = await run((f) => { const s = [...document.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 24).sort((a, b) => b.clientHeight - a.clientHeight)[0]; if (s) s.scrollTop += s.clientHeight * f; return s?.scrollTop ?? "nothing scrolls"; }, +arg);
if (cmd === "tap") r = await run((re) => { const x = new RegExp(re, "i"); const e = [...document.querySelectorAll("button,a,[role=button],[role=tab]")].find((b) => x.test((b.getAttribute("aria-label") || b.innerText || "").trim())); if (!e) return "nothing to tap for " + re; e.scrollIntoView({ block: "center" }); e.click(); return "tapped " + (e.getAttribute("aria-label") || e.innerText).slice(0, 40); }, arg);
if (cmd === "focus") r = await run((s) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getBoundingClientRect().width > 40).pop(); e?.focus(); return !!e; }, arg);
clearTimeout(late); console.log("@cdp", cmd, arg, JSON.stringify(r)); process.exit(0);
