// Home as a whole: made-up worlds x phones x text sizes x themes, pictures and measured faults. node qa/homelook.mjs <before|after> <part>
import { serve, launch, phone, audit, out, b64 } from "./lib.mjs";
const [tag, part] = process.argv.slice(2), br = await launch(), res = [], S = {};
const two = (s) => { const d = s["orbit.v1.db"], t = structuredClone(d.trips.tirth); Object.assign(t, { id: "two", name: "Weekend with cousins", code: "ORB-TWO" }); d.trips.two = t; d.items.two = structuredClone(d.items.tirth); };
const W = { tirth: {}, past: {}, empty: {}, fresh: {}, client: {}, names: {}, two: { world: "tirth", patch: two } };
const P = [[360, 640, 1], [360, 780, 1.3], [360, 780, 2], [412, 892, 1]];
const q = []; for (const w of Object.keys(W)) for (const [pw, ph, z] of P) for (const dark of [false, true]) q.push({ w, pw, ph, z, dark });
const mine = q.filter((_, i) => i % 2 === +part);
await Promise.all([0, 1, 2, 3].map(async () => { while (mine.length) { const j = mine.shift(), id = `${j.w}-${j.pw}-${j.z}-${j.dark ? "dark" : "light"}`; let p; try { const s = await (S[j.z] ??= serve(j.z)); p = await phone(br, s.url, { world: j.w, w: j.pw, h: j.ph, z: j.z, dark: j.dark, dpr: 1.25, ...W[j.w] }); await p.fresh("#orbits"); await p.page.waitForTimeout(600); const issues = [];
  for (let n = 0; n < 6; n++) { if (n && !(await p.page.evaluate(() => { const e = document.querySelector(".hm-scroll"), b = e.scrollTop; e.scrollTop += e.clientHeight * 0.8; return e.scrollTop > b + 20; }))) break; await p.page.waitForTimeout(280); issues.push(...(await p.page.evaluate(audit)).issues.map((x) => ({ n, ...x }))); b64("P", `${tag}-look-${id}-${n}`, await p.page.screenshot({ type: "jpeg", quality: 58 })); }
  res.push({ id, issues, errs: p.errs }); } catch (e) { res.push({ id, err: String(e.message).slice(0, 200) }); } await p?.ctx.close().catch(() => {}); } }));
out(`${tag}-look-${part}`, res); process.exit(0);
