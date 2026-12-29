// NEW-1 to NEW-20 one by one, the same steps on the old and the new New trip. Made-up people only. TAG=before|after node qa/repro.mjs newfix
const DB = (s) => s["orbit.v1.db"];
const me = (s, name) => { s["orbit.v1.session"].name = name; s["orbit.v1.users"].forEach((u) => (u.name = name)); };
const flat = async (h) => (await h.text()).replace(/\s+/g, " ");
const line = async (h, re) => ((await flat(h)).match(re) ?? ["(not there)"])[0];
const SEARCH = 'input[aria-label="Search for a place"]';
const cut = (page) => page.route(/photon|wikipedia/, (r) => r.abort());
const J = { headers: { "access-control-allow-origin": "*" }, contentType: "application/json" };
const sights = async (page, P) => { await page.route(/photon/, (r) => r.abort()); await page.route(/wikipedia/, (r) => r.fulfill({ ...J, body: JSON.stringify({ query: { pages: P.map(([title, description, lat], i) => ({ pageid: i + 1, index: i + 1, title, description, coordinates: [{ lat, lon: 75.79 }], pageviews: { a: 90 - i } })) } }) })); };
const LONG = [["Basilica of Our Lady of the Angels", "Roman Catholic church and monastery", 26.91], ["Museum of Contemporary Photography", "Museum of photography and film", 26.92], ["Monument to the Discovery Seafarers", "Monument on the old harbour front", 26.93], ["Botanical Garden of the Old University", "Garden with rare trees and palms", 26.9]];
const SHORT = [["Hawa Mahal", "Palace in Jaipur, India", 26.92], ["Amber Fort", "Fort in Amer, India", 26.98], ["City Palace", "Palace in Jaipur, India", 26.93], ["Jal Mahal", "Palace on a lake", 26.95]];
const found = (page, list) => page.route(/photon/, (r) => r.fulfill({ ...J, body: JSON.stringify({ features: list.map(([name, state, country, lat, lng]) => ({ geometry: { coordinates: [lng, lat] }, properties: { name, state, country, osm_key: "place", osm_value: "city" } })) }) }));
const open = async (page, h, how = cut) => { await how(page); await h.tap("New trip"); await h.wait(1300); };
const next = async (h, what) => { await h.wait(1300); await h.tap(what); await h.wait(900); };
const byName = async (h, name) => { await h.type(SEARCH, name); await h.wait(1500); await h.tap(`Use “${name}”`); await h.wait(700); };
const toMore = async (page, h, place = "Bali Indonesia") => { await open(page, h); await h.tap(place); await next(h, "Next: dates"); await next(h, "Next: sights"); await h.tap("More options"); await h.wait(900); };
/** Words on more than one line inside one word, and words out of the box that clips them */
const words = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const t = document.createTreeWalker(e, 4).nextNode(), r = document.createRange(), b = e.getBoundingClientRect(); const bad = []; for (const m of (t?.data ?? "").matchAll(/\S{3,}/g)) { r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); const q = [...r.getClientRects()]; if (new Set(q.map((x) => Math.round(x.top / 8))).size > 1) bad.push("BROKEN " + m[0]); } r.selectNodeContents(e); const g = r.getBoundingClientRect(); if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3) bad.push("CUT"); return `${e.innerText.trim()} (${Math.round(g.width)} x ${Math.round(g.height)} in ${Math.round(b.width)}) ${bad.join(" ")}`.trim(); }), sel);
/** Does a card's name lie under its tick box */
const ticks = (page) => page.evaluate(() => [...document.querySelectorAll(".nt-card")].slice(0, 4).map((c) => { const b = c.querySelector("b"), i = c.querySelector("i"), r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), k = i.getBoundingClientRect(), cb = c.getBoundingClientRect(); return `${b.innerText.slice(0, 24)}: card ${Math.round(cb.height)} high, name from ${Math.round(t.top - cb.top)}, box to ${Math.round(k.bottom - cb.top)}${t.top < k.bottom && [...r.getClientRects()].some((q) => q.top < k.bottom && q.right > k.left) ? " UNDER THE BOX" : ""}`; }));
const E = { world: "empty" };
const FRESH = (s) => { DB(s).trips = {}; DB(s).items = {}; };
const daysRow = "css:.nt-row b";
const NO = /I don't have dates yet/;
const undated = async (page, h, place = "Jaipur India") => { await open(page, h, (p) => sights(p, SHORT)); await h.tap(place); await next(h, "Next: dates"); await h.tap(NO).catch(async () => { await page.locator("#nt-unsure-title").count().then((n) => { if (!n) throw new Error("no switch for no dates"); }); await page.evaluate(() => document.querySelector("[aria-labelledby=nt-unsure-title]").click()); await h.wait(500); }); };
const make = async (h) => { await next(h, "Next: sights"); await h.wait(700); await h.tap("Hawa Mahal Palace").catch(() => {}); await h.tap("Amber Fort").catch(() => {}); await next(h, "Create trip"); await h.wait(1600); };

// NEW-10, on a build where the shop asks the server only while the phone is offline (see run.json), as the real app does
export default [
  { id: "10-start", opts: E, steps: async (page, h) => { await cut(page); await page.context().setOffline(true); await h.wait(400); await h.tap("New trip"); await h.wait(1300); return line(h, /You're offline.{0,110}/); } },
  { id: "10-later", opts: E, steps: async (page, h) => { await open(page, h); await h.tap("Bali Indonesia"); await page.context().setOffline(true); await next(h, "Next: dates"); return line(h, /You're offline.{0,110}/); } },
  { id: "10-end", opts: E, steps: async (page, h) => { await open(page, h); await h.tap("Bali Indonesia"); await page.context().setOffline(true); await next(h, "Next: dates"); await next(h, "Next: sights"); await next(h, "Create trip"); await h.wait(600); const a = await page.evaluate(() => [...document.querySelectorAll("[role=alert],[role=status]")].map((e) => e.innerText.trim()).filter(Boolean).join(" | ")); const t = (await flat(h)).includes("Your trip is ready"); await page.context().setOffline(false); await h.wait(500); await h.tap("Create trip"); await h.wait(1600); return `${a}; made: ${t}; online again: ${(await flat(h)).includes("Your trip is ready") ? "made" : "not made"}`; } },
  { id: "10-end-look", opts: E, steps: async (page, h) => { await open(page, h); await h.tap("Bali Indonesia"); await page.context().setOffline(true); await next(h, "Next: dates"); await next(h, "Next: sights"); await next(h, "Create trip"); await h.wait(600); return line(h, /(Connect to|You're offline).{0,100}/); } },
];
