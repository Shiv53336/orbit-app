// Profile, tickets, receipt and deletion as a whole: phones x text sizes x themes, pictures and measured faults. node qa/proflook.mjs <before|after> <part>/<of>
import { serve, launch, phone, audit, out, b64 } from "./lib.mjs";
const [tag, pt] = process.argv.slice(2), [part, of] = pt.split("/").map(Number), br = await launch(), res = [], S = {};
const NOW = Date.parse("2026-12-29T10:30:00+05:30"), D = 864e5;
const P = { pass: "₹99", big: "₹499", monthly: "₹149", yearly: "₹799", yearlyTrial: false };
const T = (s) => s["orbit.v1.db"].trips.tirth;
const free = (s) => Object.assign(T(s), { plan: "free", terms: 2, big: false });
const thirty = (s) => { free(s); const t = T(s); t.members = Array.from({ length: 30 }, (_, i) => ({ ...t.members[Math.min(i, 1)], id: "m" + i, name: i ? `Friend ${i}` : "Asha Rao", userId: i ? "u" + i : "ume", role: i ? "member" : "owner" })); t.memberUserIds = t.members.map((m) => m.userId); };
const long = (s) => { for (const u of [s["orbit.v1.session"], s["orbit.v1.users"][0]]) { u.name = "Venkatanarasimharajuvaripeta Subrahmanyeswara Rao"; u.email = "venkatasubramanian.krishnamoorthy.iyer@example.com"; } };
const tap = async (p, w) => { const ok = await p.evaluate((w) => { const l = [...document.querySelectorAll("button,a,[role=radio]")].filter((e) => e.getBoundingClientRect().width > 1); const n = (e) => [(e.getAttribute("aria-label") || ""), (e.innerText || "").replace(/\s+/g, " ").trim()]; const d = [...document.querySelectorAll("[role=dialog]")].pop(); const st = l.filter((e) => n(e).some((t) => t.startsWith(w))), all = st.length ? st : l.filter((e) => n(e).some((t) => t.includes(w))); const e = all.find((e) => d?.contains(e)) ?? all[0]; e?.scrollIntoView({ block: "center" }); e?.click(); return !!e; }, w); if (!ok) throw new Error("nothing to tap: " + w); await p.waitForTimeout(700); };
const up = (p) => p.evaluate(() => { for (const e of document.querySelectorAll("[role=dialog],[data-paper-scroll]")) e.scrollTop = 0; });
const prof = async (p) => { await tap(p, "Your profile"); };
const wall = async (p) => { await tap(p, "Trip info for"); await tap(p, "Unlock it for the whole group"); };
const Q = {
  profile: { world: "past", go: prof }, "profile-new": { world: "fresh", go: prof }, "profile-long": { world: "names", patch: long, go: prof, ent: { proUntil: NOW + 200 * D, proPlan: "yearly" } },
  tickets: { hash: "#trip-tirth", patch: free, go: wall }, "tickets-pro": { hash: "#trip-tirth", patch: free, go: async (p) => { await wall(p); await tap(p, "Orbit Pro").catch(() => {}); await up(p); } }, "tickets-30": { hash: "#trip-tirth", patch: thirty, go: wall },
  receipt: { hash: "#trip-tirth", patch: free, go: async (p) => { await wall(p); await tap(p, "Orbit Pro").catch(() => {}); await tap(p, "Get "); await p.waitForTimeout(2100); } },
  plan: { ent: { proUntil: NOW + 200 * D, proPlan: "yearly", passCredits: 1 }, only: "after", go: async (p) => { await prof(p); await tap(p, "You have Orbit Pro"); } },
  delete: { world: "agency", patch: (s) => { delete s["orbit.v1.agency.ume"]; for (const t of Object.values(s["orbit.v1.db"].trips)) t.agency.leaders = []; }, go: async (p) => { await prof(p); await tap(p, "Delete account"); } },
  upi: { go: async (p) => { await prof(p); if (!(await p.locator("#ps-upi").count())) await tap(p, "UPI ID"); await p.fill("#ps-upi", "asha.rao"); await p.locator("#ps-upi").press("Tab"); await p.waitForTimeout(400); } },
  out: { patch: (s) => { const one = Object.values(s["orbit.v1.db"].items.tirth.photos)[0]; s["orbit.v1.waitingPhotos"] = [1, 2, 3].map((i) => ({ ...one, id: "w" + i, waiting: "photos" })); }, go: async (p) => { await prof(p); await tap(p, "Sign out"); await p.waitForTimeout(900); } },
};
const q = []; for (const k of Object.keys(Q)) if (!Q[k].only || Q[k].only === tag) for (const [w, h, z] of [[360, 640, 1], [360, 780, 1.3], [360, 780, 2], [412, 892, 1]]) for (const dark of [false, true]) q.push({ k, w, h, z, dark });
const mine = q.filter((j) => !process.env.ONLY || new RegExp(process.env.ONLY).test(j.k)).filter((_, i) => i % of === part);
await Promise.all([0, 1, 2, 3].map(async () => { while (mine.length) { const j = mine.shift(), o = Q[j.k], id = `${j.k}-${j.w}-${j.z}-${j.dark ? "dark" : "light"}`; let p; try {
  const s = await (S[j.z] ??= serve(j.z)); p = await phone(br, s.url, { world: o.world ?? "tirth", w: j.w, h: j.h, dark: j.dark, dpr: 1.25, patch: o.patch }); await p.fresh(o.hash ?? "#orbits"); await p.page.waitForTimeout(400);
  await p.page.evaluate((o) => Object.assign(globalThis, o), { qaCloud: true, qaPlans: true, qaNative: true, qaPrices: P, qaEnt: o.ent ?? {} }); await o.go(p.page); await p.page.waitForTimeout(300); const issues = [];
  for (let n = 0; n < 6; n++) { if (n && !(await p.page.evaluate(() => { const d = [...document.querySelectorAll("[role=dialog]")].pop(); const e = [d, ...(d?.querySelectorAll("*") ?? [])].find((e) => e && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 6); if (!e) return false; const b = e.scrollTop; e.scrollTop += e.clientHeight * 0.75; return e.scrollTop > b + 6; }))) break; await p.page.waitForTimeout(280); issues.push(...(await p.page.evaluate(audit)).issues.map((x) => ({ n, ...x }))); b64("P", `${tag}-look-${id}-${n}`, await p.page.screenshot({ type: "jpeg", quality: 58 })); }
  res.push({ id, issues, errs: p.errs }); } catch (e) { res.push({ id, err: String(e.message).slice(0, 200) }); if (p) b64("P", `${tag}-look-${id}-ERR`, await p.page.screenshot({ type: "jpeg", quality: 50 }).catch(() => Buffer.from(""))); } await p?.ctx.close().catch(() => {}); } }));
out(`${tag}-proflook-${part}`, res); process.exit(0);
