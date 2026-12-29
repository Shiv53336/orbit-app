// Running late, a day with a skipped stop, reordering and Notes as a whole: phones x text sizes x themes, pictures and measured faults. node qa/latelook.mjs [after]
import { serve, launch, phone, audit, out, b64 } from "./lib.mjs"; import { plan, MUSEUM, TODAY, EARLY } from "./repro/lates.mjs";
const tag = process.argv[2] ?? "after", br = await launch(), res = [], S = {}, copy = (x) => JSON.parse(JSON.stringify(x));
/** Day 2 of the pilgrimage with one open stop skipped */
const skipped = (s) => { const l = s["orbit.v1.db"].trips.tirth.days[1].stops; const x = l[Math.floor(l.length / 2)]; x.done = true; x.skipped = true; };
const q = []; for (const [w, h, z, dark] of [[360, 640, 1, false], [360, 640, 2, true], [412, 892, 1, true], [412, 892, 2, false], [360, 640, 1.3, false]]) for (const kind of ["real", "museum"]) q.push({ w, h, z, dark, kind });
const tap = (page, s) => page.evaluate((s) => { const x = new RegExp(s, "i"); const d = [...document.querySelectorAll("[role=dialog],[role=alertdialog]")].pop() ?? document; const e = [...d.querySelectorAll("button,[role=switch],[role=menuitem]")].find((e) => x.test((e.getAttribute("aria-label") || "") + " " + e.innerText.replace(/\s+/g, " "))) ?? null; if (!e) return false; e.scrollIntoView({ block: "center" }); e.click(); return true; }, s);
await Promise.all([0, 1, 2, 3].map(async () => { while (q.length) { const j = q.shift(), id = `${j.w}-${j.z}-${j.dark ? "dark" : "light"}`; let p; const issues = [], missed = [];
  try { const s = await (S[j.z] ??= serve(j.z)); p = await phone(br, s.url, { world: "tirth", patch: j.kind === "real" ? skipped : plan(TODAY, copy(MUSEUM)), now: j.kind === "real" ? undefined : EARLY, w: j.w, h: j.h, z: j.z, dark: j.dark, dpr: 1.25 }); const { page } = p; await page.route(/photon|wikipedia|osrm/, (r) => r.abort());
    const go = async (what, ms = 800) => { if (!(await tap(page, what))) missed.push(what); await page.waitForTimeout(ms); };
    const shoot = async (name, sel = "main", max = 1, keep = false) => { await page.waitForTimeout(300); if (!keep) await page.evaluate((s) => document.querySelector(s)?.scrollTo({ top: 0 }), sel); for (let n = 0; n < max; n++) { if (n && !(await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const b = e.scrollTop; e.scrollTop += e.clientHeight * 0.75; return e.scrollTop > b + 20; }, sel))) break; await page.waitForTimeout(250); issues.push(...(await page.evaluate(audit)).issues.map((x) => ({ s: name, n, ...x }))); b64("P", `${tag}-late-${id}-${name}-${n}`, await page.screenshot({ type: "jpeg", quality: 55 })); } };
    const sheet = async (name, max = 3) => { await page.evaluate(() => { document.querySelectorAll("[data-qa-sheet]").forEach((e) => e.removeAttribute("data-qa-sheet")); const l = [...document.querySelectorAll("[role=dialog]")].pop(); if (l) [l, ...l.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).pop()?.setAttribute("data-qa-sheet", ""); }); await shoot(name, "[data-qa-sheet]", max); };
    const shut = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(700); };
    const to = (sel) => page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: "center" }), sel);
    await p.fresh("#trip-tirth"); await page.waitForTimeout(800);
    if (j.kind === "real") {
      await go("Running late"); await sheet("a-late", 4); await shut();
      await to(".pl-out"); await shoot("b-skipped", "main", 1, true);
      await go("^Reorder Day 2"); await to(".pl-out"); await shoot("c-reorder", "main", 1, true); await go("^Finish reordering");
      await go("More for Day 2"); await go("Move several stops"); await sheet("d-many", 2); await go("^Move .* down"); await shut(); await shoot("e-ask", ".none", 1); await go("^ ?Discard");
      await page.evaluate(() => (document.querySelector("main").scrollTop = 0)); await go("^ ?Notes"); await shoot("f-notes", "main", 3); await go("Add a note"); await sheet("g-pick", 1); await shut();
      await page.evaluate(() => (location.hash = "#orbits")); await page.waitForTimeout(900); await shoot("h-home", "main", 1);
    } else {
      await go("Running late"); await go("^ ?1 h"); await sheet("k-tips", 4); await go("^Skip it: Skip Charminar"); await sheet("l-picked", 2); await go("Update today"); await page.waitForTimeout(400); await to(".pl-out"); await shoot("m-toast", "main", 1, true);
      await page.waitForTimeout(6000); await shoot("n-day", "main", 1, true); await go("Skipped ?Charminar"); await sheet("o-stop", 2); await go("Put it back"); await shoot("p-back", "main", 1, true);
    }
    res.push({ id, kind: j.kind, missed, issues, errs: p.errs }); } catch (e) { res.push({ id, kind: j.kind, missed, issues, err: String(e.message).slice(0, 200) }); } await p?.ctx.close().catch(() => {}); } }));
for (const r of res) console.log(r.err || r.missed.length || r.errs?.length ? "NO " : "ok ", r.id, r.kind, r.err ?? "", r.missed.join(", "), (r.errs ?? []).join(" | ").slice(0, 200), r.issues.length, "measured");
out(`${tag}-late`, res); process.exit(0);
