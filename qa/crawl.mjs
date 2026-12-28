// Opens every screen of a made-up world, then every button on it, then every button inside what opened. Measures and pictures each new state.
import { serve, launch, phone, audit, out, b64, hash, missing } from "./lib.mjs";
const [world, W = "412", H = "892", z = "1", theme = "light", mins = "20", routesArg = "", depth = "2"] = process.argv.slice(2);
const tag = `${world}-${W}-${z}-${theme}`; const end = Date.now() + mins * 60e3;
const TR = { tirth: "tirth", nopins: "tirth", names: "names", empty: "empty", past: "kyoto", agency: "varan", client: "varan" }[world];
const all = ["#orbits", ...(TR ? [`#trip-${TR}`, `#trip-${TR}-todo`, `#trip-${TR}-photos`, `#trip-${TR}-expenses`, `#trip-${TR}-vault`, ...(world === "agency" ? [`#trip-${TR}-manage`, "#trip-goaag-manage", "#trip-kashm-manage"] : []), ...(world === "past" ? ["#trip-japan"] : [])] : [])];
const routes = routesArg ? routesArg.split(",").map((i) => all[+i]).filter(Boolean) : all;
const srv = await serve(+z), br = await launch(); const seen = new Set(), states = []; let shots = 0;
const SEL = "button,a[href],[role=button],[role=tab],[role=switch],[role=checkbox],[role=menuitem],[role=radio],summary";
const list = (page, inside) => page.evaluate(({ SEL, inside }) => { const root = inside ? [...document.querySelectorAll("[role=dialog],[aria-modal=true]")].pop() ?? document : document; const c = {}; return [...root.querySelectorAll(SEL)].map((e, i) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (r.width < 2 || r.height < 2 || s.visibility === "hidden" || e.disabled) return null; const t = (e.getAttribute("aria-label") || e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 60); const g = t.replace(/\d+/g, "#").slice(0, 28) + (typeof e.className === "string" ? e.className.slice(0, 40) : ""); c[g] = (c[g] ?? 0) + 1; return c[g] > 2 ? null : { i, t }; }).filter(Boolean); }, { SEL, inside });
const click = (page, i, inside) => page.evaluate(({ SEL, i, inside }) => { const root = inside ? [...document.querySelectorAll("[role=dialog],[aria-modal=true]")].pop() ?? document : document; const e = root.querySelectorAll(SEL)[i]; if (!e) return false; e.scrollIntoView({ block: "center" }); e.click(); return true; }, { SEL, i, inside }).catch(() => false);
const scrollers = `(()=>{const d=[...document.querySelectorAll("[role=dialog],[aria-modal=true]")].pop();const c=[...(d??document).querySelectorAll("*"),...(d?[d]:[])].filter(e=>{const s=getComputedStyle(e);return /auto|scroll/.test(s.overflowY)&&e.scrollHeight>e.clientHeight+24&&e.clientHeight>200});return c.sort((a,b)=>b.clientHeight*b.clientWidth-a.clientHeight*a.clientWidth)[0]??null})()`;
const slow = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("slow")), ms))]);
async function record(ph, trail, pages) {
  const { page, errs } = ph; let fresh = false;
  for (let n = 0; n < pages; n++) {
    if (n) { const more = await page.evaluate(`(()=>{const s=${scrollers};if(!s)return false;const b=s.scrollTop;s.scrollTop+=s.clientHeight*0.82;return s.scrollTop>b+20})()`).catch(() => false); if (!more) break; await page.waitForTimeout(350); }
    const a = await slow(page.evaluate(audit), 12000).catch((e) => ({ issues: [{ k: "audit-failed", t: String(e.message).slice(0, 100) }], pics: {}, text: "" }));
    const sig = hash(a.text.replace(/\d+/g, "#") + n + (trail.length < 2 ? trail[0] : "")); if (seen.has(sig)) { if (!n) break; continue; } seen.add(sig); fresh = true;
    const id = `${tag}-${String(++shots).padStart(3, "0")}`; states.push({ id, trail, page: n, errs: errs.splice(0), ...a });
    const buf = await slow(page.screenshot({ type: "jpeg", quality: 52, timeout: 12000 }), 14000).catch(() => null); if (buf) b64("P", id, buf); }
  return fresh;
}
const phs = await Promise.all([0, 1, 2].map(() => phone(br, srv.url, { world, w: +W, h: +H, dark: theme === "dark" })));
const jobs = []; for (const r of routes) jobs.push({ r, path: [] });
let clicks = 0;
async function work(ph) {
  while (jobs.length && Date.now() < end) { const j = jobs.shift(); const { page } = ph;
    try {
      await ph.fresh(j.r); let bad = false;
      for (const s of j.path) { if (!(await click(page, s.i, s.inside))) { bad = true; break; } clicks++; await page.waitForTimeout(550); }
      if (bad) continue; const trail = [j.r, ...j.path.map((s) => s.t)];
      const isNew = await record(ph, trail, j.path.length ? 3 : 12); if (!isNew && j.path.length) continue;
      if (j.path.length < +depth) { const dlg = await page.evaluate(() => !!document.querySelector("[role=dialog],[aria-modal=true]")); if (j.path.length && !dlg && page.url().includes("#trip") !== j.r.includes("#trip")) continue;
        const l = await list(page, dlg); const next = l.filter((x) => !/^(Home|Back|Close|Plan|To-do|Photos|Expenses|Vault|Manage)$/i.test(x.t) || !j.path.length).map((x) => ({ r: j.r, path: [...j.path, { ...x, inside: dlg }] })); jobs.push(...next); }
    } catch (e) { states.push({ id: "", trail: [j.r, ...j.path.map((s) => s.t)], errs: ["harness: " + String(e.message).slice(0, 160)], issues: [], pics: {}, text: "" }); if (page.isClosed()) return; }
  }
}
await Promise.all(phs.map(work));
out("states-" + tag, { tag, left: jobs.length, clicks, missing: [...missing], states });
console.log("done", tag, "states", states.length, "left", jobs.length, "clicks", clicks); await br.close(); srv.close(); process.exit(0);
