// Expenses as a whole: views x phones x text sizes x themes, pictures and measured faults. node qa/explook.mjs <before|after> <0|1>
import { serve, launch, phone, audit, out, b64 } from "./lib.mjs";
const [tag, part] = process.argv.slice(2), br = await launch(), res = [], S = {};
const q = []; for (const [w, h, z] of [[412, 892, 1], [360, 640, 1], [360, 780, 1.3], [360, 780, 2]]) for (const dark of [false, true]) if (!dark || z !== 1.3) q.push({ w, h, z, dark });
q.push({ w: 320, h: 640, z: 1, dark: false });
const mine = q.filter((_, i) => i % 2 === +part);
const tap = (page, s) => page.evaluate((s) => { const x = new RegExp(s, "i"); const d = [...document.querySelectorAll("[role=dialog]")].pop() ?? document; const e = [...d.querySelectorAll("button")].find((e) => x.test(((e.getAttribute("aria-label") || "") + " " + e.innerText.replace(/\s+/g, " ")).trim())); if (!e) return false; e.scrollIntoView({ block: "center" }); e.click(); return true; }, s);
await Promise.all([0, 1, 2].map(async () => { while (mine.length) { const j = mine.shift(), id = `${j.w}-${j.z}-${j.dark ? "dark" : "light"}`; let p;
  try { const s = await (S[j.z] ??= serve(j.z)); p = await phone(br, s.url, { world: "tirth", w: j.w, h: j.h, z: j.z, dark: j.dark, dpr: 1.25 }); const { page } = p; await page.route(/photon|wikipedia|osrm/, (r) => r.abort()); await p.fresh("#trip-tirth-expenses"); await page.waitForTimeout(700);
    const issues = []; const shoot = async (name, sel = "main", max = 4) => { await page.waitForTimeout(500); await page.evaluate((s) => document.querySelector(s)?.scrollTo({ top: 0 }), sel); for (let n = 0; n < max; n++) { if (n && !(await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const b = e.scrollTop; e.scrollTop += e.clientHeight * 0.75; return e.scrollTop > b + 20; }, sel))) break; await page.waitForTimeout(250); issues.push(...(await page.evaluate(audit)).issues.map((x) => ({ s: name, n, ...x }))); b64("P", `${tag}-exp-${id}-${name}-${n}`, await page.screenshot({ type: "jpeg", quality: 62 })); } };
    const sheet = async (name) => { await page.waitForTimeout(600); await page.evaluate(() => { document.querySelectorAll("[data-qa-sheet]").forEach((e) => e.removeAttribute("data-qa-sheet")); const l = [...document.querySelectorAll("[role=dialog]")].pop(); if (l) [l, ...l.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).pop()?.setAttribute("data-qa-sheet", ""); }); await shoot(name, "[data-qa-sheet]", 3); };
    const shut = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(500); if (await tap(page, "^Discard")) await page.waitForTimeout(500); };
    const top = () => page.evaluate(() => (document.querySelector("main").scrollTop = 0));
    await shoot("a-list"); await top(); await tap(page, "^Balances"); await shoot("b-balances"); await top(); await tap(page, "^Breakdown"); await shoot("c-breakdown"); await top(); await tap(page, "^Expenses$");
    await page.waitForTimeout(400); await tap(page, "Add expense"); await page.waitForTimeout(500); await page.locator("#ex-amount").fill("1250"); await page.locator("#ex-title").fill("Dinner"); await sheet("d-add"); await shut();
    await tap(page, "Haritha Hotel"); await sheet("e-detail"); await shut(); await tap(page, "Share summary"); await sheet("f-share"); await shut();
    await top(); await tap(page, "Settle up"); await page.waitForTimeout(1500); await shoot("g-bill", ".none", 1); await shut();
    res.push({ id, issues, errs: p.errs }); } catch (e) { res.push({ id, err: String(e.message).slice(0, 200) }); } await p?.ctx.close().catch(() => {}); } }));
out(`${tag}-exp-${part}`, res); process.exit(0);
