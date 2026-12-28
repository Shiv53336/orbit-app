import { chromium } from "playwright"; import { WORLDS } from "./worlds.mjs";
const [cmd, arg] = process.argv.slice(2);
let br; for (let i = 0; i < 6; i++) { try { br = await chromium.connectOverCDP("http://localhost:9222", { timeout: 8000 }); break; } catch (e) { if (i === 5) { console.log("cdp:", e.message.slice(0, 200)); process.exit(0); } await new Promise((r) => setTimeout(r, 1500)); } }
const page = br.contexts()[0].pages()[0]; let r;
if (cmd === "seed") { // trips dated around the emulator's own today
  const w = WORLDS[arg](); const shift = Date.now() - Date.parse("2026-12-29T10:30:00+05:30"); const d = Math.round(shift / 864e5); for (const t of Object.values(w["orbit.v1.db"]?.trips ?? {})) t.startDate = new Date(Date.parse(t.startDate) + d * 864e5).toISOString().slice(0, 10);
  r = await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); return Object.keys(localStorage).length; }, w); }
if (cmd === "go") r = await page.evaluate((h) => { location.hash = "#" + h; }, arg);
if (cmd === "scroll") r = await page.evaluate((f) => { const s = [...document.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 24).sort((a, b) => b.clientHeight - a.clientHeight)[0]; if (s) s.scrollTop += s.clientHeight * f; return s?.scrollTop; }, +arg);
if (cmd === "tap") r = await page.evaluate((re) => { const x = new RegExp(re, "i"); const e = [...document.querySelectorAll("button,a,[role=button],[role=tab]")].find((b) => x.test((b.getAttribute("aria-label") || b.innerText || "").trim())); if (!e) return "nothing to tap for " + re; e.scrollIntoView({ block: "center" }); e.click(); return "tapped " + (e.getAttribute("aria-label") || e.innerText).slice(0, 40); }, arg);
if (cmd === "focus") r = await page.evaluate((s) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getBoundingClientRect().width > 40).pop(); e?.focus(); return !!e; }, arg);
console.log(cmd, arg, JSON.stringify(r)); process.exit(0);
