// Plan and Add a stop with their new pictures: small and large phone, light and dark, normal and largest text
import { serve, launch, phone, b64 } from "./lib.mjs";
const br = await launch(), srv = {};
const WIKI = [["Gandikota Fort", "Fort in India", 14.47, 78.82], ["Devuni Kadapa Temple", "Hindu temple in Kadapa, India", 14.472, 78.82], ["Belum Caves", "Cave in India", 14.474, 78.82], ["Pushpagiri Temple Complex", "Hindu temple in India", 14.476, 78.82], ["Vontimitta Kodandarama Temple", "Hindu temple in India", 14.478, 78.82]];
const LOOKS = [["l", 412, 892, 1, false], ["ld", 412, 892, 1, true], ["s", 360, 640, 1, false], ["s2", 360, 640, 2, false], ["l2d", 412, 892, 2, true]];
for (const [tag, w, h, z, dark] of LOOKS) { try {
  const s = (srv[z] ??= await serve(z));
  const { page, ctx, fresh, errs } = await phone(br, s.url, { world: "tirth", w, h, dark, patch: (x) => { x["orbit.v1.db"].trips.tirth.startDate = "2026-12-28"; } });
  const shot = async (n) => { await page.waitForTimeout(500); b64("P", `look-${tag}-${n}`, await page.screenshot({ type: "jpeg", quality: 66 })); };
  const tap = (re) => page.evaluate(([a, b]) => { const x = new RegExp(a, b); const d = [...document.querySelectorAll("[role=dialog]")].pop() ?? document; const e = [...d.querySelectorAll("button")].find((e) => x.test((e.getAttribute("aria-label") || "") + " " + e.innerText.replace(/\s+/g, " "))); e?.scrollIntoView({ block: "center" }); e?.click(); return !!e; }, [re.source, re.flags]);
  await page.route(/wikipedia\.org/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ query: { pages: WIKI.map(([title, description, lat, lon], i) => ({ pageid: 1 + i, title, description, index: i, coordinates: [{ lat, lon }] })) } }) }));
  await fresh("#trip-tirth"); await shot("top");
  const see = (sel) => page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: "start" }), sel);
  await see('[data-day="3"]'); await page.evaluate(() => { const e = document.querySelector('[data-day="3"]'); for (let x = e; x; x = x.parentElement) if (x.scrollTop > 0) { x.scrollTop -= 170; break; } }); await shot("days");
  if (tag === "l") { for (const d of [4, 6]) { await tap(new RegExp(`Upcoming Day ${d}`)); await page.waitForTimeout(500); await see(`[data-day="${d}"]`); await shot(`day${d}`); await tap(new RegExp(`Today Day ${d}|Upcoming Day ${d}`)); } }
  await fresh("#trip-tirth"); await tap(/^Add a stop/); await page.waitForTimeout(1800); await shot("add");
  await page.evaluate(() => document.querySelector(".pl-g2 > :last-child")?.scrollIntoView({ block: "center" })); await shot("add-wide");
  await page.evaluate(() => [...document.querySelectorAll(".pl-g2 > *")].at(-1)?.click()); await shot("picked");
  await fresh("#trip-tirth"); await tap(/^Add a stop/); await page.waitForTimeout(700); await page.locator('input[placeholder^="Search, or paste"]').fill("Meet Ravi"); await page.waitForTimeout(900); await shot("typed"); await tap(/Add as your own stop/); await shot("own");
  if (errs.length) console.log("Error on the page:", tag, errs.slice(0, 3).join(" / ")); await ctx.close();
} catch (e) { console.log("Look failed:", tag, String(e.message).split("\n")[0]); } }
process.exit(0);
