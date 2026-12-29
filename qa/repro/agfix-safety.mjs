// AGF-1 to AGF-16 on the old and the new code: each says "OK:" when the fault is gone and "BUG:" when it is there.
// AGF-5 (the phone's own status bar) can't be seen in a browser: it returns "CODE:" and its proof is components/ui/statusIcons.test.ts.
const DB = (s) => s["orbit.v1.db"], T = (s, id = "varan") => DB(s).trips[id];
const NOW = Date.parse("2026-12-29T05:00:00Z");
const flat = async (h) => (await h.text()).replace(/\s+/g, " ");
const said = async (h, re) => (await flat(h)).match(re)?.[0] ?? "not on screen";
const safety = (s, o) => { s["orbit.v1.safety"] = o; };
const form = (parts, title = "Risk form") => ({ v: 1, title, parts: parts.map((p, i) => ({ id: `p${i}`, ...p })), updatedAt: NOW - 864e5, updatedBy: "ume" });
const AGREE = [{ kind: "agree", text: "I follow the tour leader." }];
const withForm = (parts = AGREE, title) => (s) => safety(s, { varan: { form: form(parts, title) } });
const manage = "#trip-varan-manage";
const is = (ok, fact) => `${ok ? "OK" : "BUG"}: ${fact}`;
const ASKS = /Discard your changes|Discard what you typed|Keep editing/i;
const has = (page, name) => page.evaluate((n) => [...document.querySelectorAll("button")].some((b) => b.getAttribute("aria-label") === n), name);
/** The outline of a field against what is inside it, as WCAG counts contrast */
const edge = (page, sel) => page.evaluate((q) => {
  const e = document.querySelector(q); if (!e) return null;
  const c = getComputedStyle(e), rgb = (v) => (v.match(/[\d.]+/g) ?? []).map(Number);
  const lum = ([r, g, b]) => { const f = (x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  if (parseFloat(c.borderTopWidth) < 1) return 1;
  const [a, b] = [lum(rgb(c.borderTopColor)), lum(rgb(c.backgroundColor))].sort((x, y) => y - x);
  return Math.round(((a + 0.05) / (b + 0.05)) * 10) / 10;
}, sel);
const trek = async (h) => { await h.tap(/^Safety file/); await h.tap(/^Start from a trek form/); };
const OWN = "Our own words about the risks of this trek, typed for ten minutes.";

/** Emergency help with every place of the trip put at one spot */
const help = (id, where, at, want, never = [], opts = {}) => ({ id, opts: { world: "agency", ...opts, patch: (s) => { T(s).days.forEach((d) => d.stops.forEach((x) => (x.coords = { lat: at[0], lng: at[1] }))); } }, hash: manage, steps: async (page, h) => {
  await h.wait(1500); await h.tap(/Emergency help/); await h.wait(500);
  const calls = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] a[href^='tel:']")].map((a) => a.getAttribute("href").slice(4)).filter((n) => n.length <= 5));
  const wrong = calls.filter((n) => never.includes(n));
  return is(!wrong.length && (want ? calls.includes(want) : true), `${where}: short numbers offered: ${calls.join(", ") || "none"}${want ? `, wanted ${want}` : ""}${wrong.length ? `, wrong country: ${wrong.join(", ")}` : ""}`);
} });
const look = (id, opts, open) => ({ id, opts: { world: "agency", ...opts }, hash: manage, steps: async (page, h) => {
  await h.tap(/^Safety file/); if (open) await open(page, h);
  const r = await page.evaluate(() => { const d = [...document.querySelectorAll("[role=dialog]")].pop(); return { ticket: !!d.querySelector(".pp-tk"), art: [...d.querySelectorAll("img")].filter((i) => /\/art\//.test(i.src)).length, over: Math.max(0, d.scrollWidth - d.clientWidth) }; });
  return is((r.ticket || (open && r.art > 0)) && r.over <= 1, `paper ticket: ${r.ticket}; drawings: ${r.art}; wider than the screen by ${r.over} px`);
} });
const tabs = (id, opts) => ({ id, opts: { world: "agency", w: 360, h: 780, patch: withForm(), ...opts }, hash: manage, steps: async (page, h) => {
  await h.tap(/^Safety file/); await h.see("Need a look");
  const l = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => /^(Need a look|To sign|Signed)\W/.test(b.innerText.replace(/\s+/g, " "))).map((b) => ({ t: b.innerText.replace(/\s+/g, " ").trim(), cut: b.scrollWidth - b.clientWidth })));
  return is(l.length === 3 && l.every((x) => x.cut <= 1), l.map((x) => `${x.t}: ${x.cut > 1 ? `cut by ${x.cut} px` : "whole"}`).join("; "));
} });

export default [
  { id: "AGF-1", opts: { world: "agency" }, hash: manage, steps: async (page, h) => { await trek(h); await page.locator("textarea").first().fill(OWN); await h.wait(300); await h.tap("Back"); await h.wait(700); const asked = ASKS.test(await h.text()); return is(asked, `Back after typing: ${asked ? "asks first" : "closed at once, the words are gone"}`); } },
  { id: "AGF-1-b", opts: { world: "agency" }, hash: manage, steps: async (page, h) => { await trek(h); await h.tap("Remove part 2"); await page.keyboard.press("Escape"); await h.wait(900); const asked = ASKS.test(await h.text()); return is(asked, `Android Back after taking a part away: ${asked ? "asks first" : "closed at once"}`); } },
  { id: "AGF-1-c", opts: { world: "agency" }, hash: manage, steps: async (page, h) => { await trek(h); await page.locator("textarea").first().fill(OWN); await h.wait(300); await page.keyboard.press("Escape"); await h.wait(700); if (!ASKS.test(await h.text())) return is(false, "closed without asking"); await h.tap("Cancel"); const kept = await page.locator("textarea").first().inputValue(); return is(kept === OWN, `after Cancel the box holds ${kept.length} letters of ${OWN.length}`); } },
  help("AGF-2", "New York", [40.758, -73.985], "911"),
  help("AGF-2-b", "Tokyo", [35.68, 139.76], "119"),
  help("AGF-2-c", "Lisbon", [38.72, -9.14], "112"),
  help("AGF-2-d", "Johor Bahru, by Singapore: never Singapore's 995", [1.4927, 103.7414], null, ["995"]),
  help("AGF-2-e", "Singapore", [1.283, 103.86], "995", ["994"]),
  help("AGF-2-f", "Bangkok, 360 px, text at 200%, dark", [13.75, 100.5], "191", [], { w: 360, h: 780, z: 2, dark: true }),
  { id: "AGF-3", opts: { world: "agency" }, hash: manage, steps: async (page, h) => {
    await h.tap(/^Contacts and emergency/); await h.see("Ramesh (driver)");
    if (!(await has(page, "Change Ramesh (driver)"))) return is(false, "a contact has Call and an x only, no way to change it");
    await h.tap("Change Ramesh (driver)"); await h.type("#ct-phone", "+91 98220 00077"); await h.tap("Save"); await h.wait(500);
    const c = (T({ "orbit.v1.db": await h.db() }).contacts ?? []).filter((x) => /Ramesh/.test(x.name)); await h.see("Ramesh (driver)");
    return is(c.length === 1 && c[0].phone === "+91 98220 00077", `number after the change: ${c.map((x) => x.phone).join(" and ")}`);
  } },
  { id: "AGF-3-b", opts: { world: "agency", w: 360, h: 780, z: 1.3 }, hash: manage, steps: async (page, h) => { await h.tap(/^Contacts and emergency/); if (!(await has(page, "Change Ramesh (driver)"))) return is(false, "no way to change a contact"); await h.tap("Change Ramesh (driver)"); await h.type("#ct-phone", "+91 9"); await page.keyboard.press("Escape"); await h.wait(700); const asked = ASKS.test(await h.text()); return is(asked, `closing with a half typed number: ${asked ? "asks first" : "closed at once"}`); } },
  { id: "AGF-4", opts: { world: "agency" }, hash: manage, steps: async (page, h) => {
    await h.tap(/^Good to know/); const before = T({ "orbit.v1.db": await h.db() }).info.length; await h.tap("Add a part"); await h.type("textarea.mg-field-area", "Bring a torch\nBring water\nNo plastic bags"); await h.tap("Save"); await h.wait(500);
    const open = await page.locator("textarea.mg-field-area").count(), asks = /Give this part a heading/.test(await h.text()); if (open) await h.see("Give this part a heading");
    return is(open > 0 && asks, open ? `asks for a heading: ${asks}; the points are still there` : `it closed and says Saved; parts before ${before}, after ${T({ "orbit.v1.db": await h.db() }).info.length}, the 3 new points are gone`);
  } },
  { id: "AGF-5", opts: { world: "agency", patch: withForm() }, hash: manage, steps: async (page, h) => { await h.tap(/^Safety file/); await h.tap(/^Edit/); return "CODE: the clock and battery of a phone are not drawn in a browser; see components/ui/statusIcons.test.ts"; } },
  look("AGF-6", { patch: withForm() }),
  look("AGF-6-b", {}),
  look("AGF-6-c", { patch: withForm(), dark: true }),
  look("AGF-6-d", { patch: withForm(), w: 360, h: 780, z: 2 }),
  look("AGF-6-e", { patch: withForm() }, async (page, h) => { await h.tap(/^Edit/); }),
  look("AGF-6-f", { patch: withForm() }, async (page, h) => { await h.tap(/Rahul Patil/); await h.tap("Fill in on this phone"); }),
  look("AGF-6-g", { patch: withForm() }, async (page, h) => { await h.tap("Make the hand-over file"); }),
  { ...look("AGF-6-h", { patch: withForm() }), steps: async (page, h) => { await h.tap(/^Safety file/); await h.see("Make the hand-over file"); const art = (await h.pics()).filter((p) => /^m-/.test(p)); return is(art.length > 0, `lower half, drawings in view: ${art.join(", ") || "none"}`); } },
  { id: "AGF-7", opts: { world: "agency", patch: withForm() }, hash: manage, steps: async (page, h) => {
    await h.tap(/^Safety file/); await h.tap(/Rahul Patil/); await h.tap("Fill in on this phone");
    await page.evaluate(() => [...document.querySelectorAll("[role=dialog] [role=checkbox]")].pop()?.click()); await h.wait(300); await h.tap("Next");
    const pad = "svg[aria-label^='Signature:']";
    const draw = async (a, b) => { await h.see("css:" + pad); const r = await page.locator(pad).boundingBox(); await page.mouse.move(r.x + r.width * a, r.y + r.height * 0.3); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(r.x + r.width * (a + ((b - a) * i) / 8), r.y + r.height * (i % 2 ? 0.7 : 0.3)); await page.mouse.up(); await h.wait(300); };
    const ink = () => page.evaluate((p) => { const r = document.querySelector(p).getBoundingClientRect(), q = document.querySelector(p + " path")?.getBoundingClientRect(); return q ? [Math.round(((q.left - r.left) / r.width) * 100), Math.round(((q.right - r.left) / r.width) * 100)] : [-1, -1]; }, pad);
    await draw(0.1, 0.45); const a = await ink(); await h.tap("Type my name"); await h.tap("Sign with your finger"); await draw(0.55, 0.9); const b = await ink();
    return is(b[0] >= 0 && b[0] <= a[0] + 3 && b[1] > a[1], `first stroke covers ${a.join(" to ")}% of the pad; after coming back and one more stroke the ink covers ${b.join(" to ")}%`);
  } },
  { id: "AGF-8", opts: { world: "agency", reduce: true, patch: withForm() }, hash: manage, steps: async (page, h) => {
    await h.tap(/^Safety file/); await h.see("Need a look"); await h.tap(/Rahul Patil/); await h.tap("Fill in on this phone"); await h.wait(500);
    // The page on top must be a layer of its own, or anything raised on the page behind is drawn over it
    const r = await page.evaluate(() => { const l = [...document.querySelectorAll("[role=dialog]")], top = l.pop(), c = getComputedStyle(top); const own = c.isolation === "isolate" || c.transform !== "none" || c.translate !== "none" || (c.zIndex !== "auto" && c.position !== "static"); const raised = l.flatMap((d) => getComputedStyle(d).isolation === "isolate" ? [] : [...d.querySelectorAll("[role=radio]")]).filter((e) => getComputedStyle(e).zIndex === "1").length; return { own, raised }; });
    return is(r.own || !r.raised, `the signing page is a layer of its own: ${r.own}; raised buttons behind it that show through: ${r.own ? 0 : r.raised}`);
  } },
  { id: "AGF-9", opts: { world: "agency", patch: (s) => { const until = Date.parse("2026-12-30T00:00:00+05:30"); s["orbit.v1.location.ume"] = { varan: { group: { agreed: { v: 1, at: until - 864e5 }, on: { date: "2026-12-29", until, kind: "leader" } } } }; } }, hash: "#trip-varan", steps: async (page, h) => {
    // Refused for good, as after "Don't allow" in the phone's settings
    await page.evaluate(() => { navigator.permissions.query = async () => ({ state: "denied" }); });
    await h.wait(500); if (!(await h.text()).includes("Location sharing is paused")) throw new Error("the paused bar is not on screen");
    await h.tap(/^(Allow|Try again)$/); await h.wait(700); const bar = await said(h, /Location sharing is paused.{0,200}?(Allow|Try again|Stop)/), tells = /settings/i.test(bar);
    return is(tells, `after a tap on Allow the bar ${tells ? "says where to allow it" : "is just as it was"}: ${bar}`);
  } },
  { id: "AGF-10", opts: { world: "agency", locale: "en-US", patch: withForm() }, hash: manage, steps: async (page, h) => { await h.tap(/^Safety file/); const t = await said(h, /last changed .{0,28}/i); return is(/changed [A-Z][a-z]{2} \d+, 2026, \d+:\d\d [AP]M/.test(t), `phone in US English: ${t}`); } },
  { id: "AGF-10-b", opts: { world: "agency", locale: "de-DE", patch: withForm() }, hash: manage, steps: async (page, h) => { await h.tap(/^Safety file/); const t = await said(h, /last changed .{0,28}/i); return is(/2026, \d\d:\d\d(?! ?[ap]m)/i.test(t), `phone in German, 24 hour clock: ${t}`); } },
  { id: "AGF-11", opts: { world: "agency" }, hash: manage, steps: async (page, h) => { await h.tap(/^Good to know/); await h.tap(/^Remove /); await page.keyboard.press("Escape"); await h.wait(900); const asked = ASKS.test(await h.text()); return is(asked, `closing after taking a part away: ${asked ? "asks first" : "closed at once, the change is lost"}`); } },
  { id: "AGF-12", opts: { world: "agency" }, hash: manage, steps: async (page, h) => { await h.tap(/^Good to know/); const c = await edge(page, ".mg-field"); return is(c >= 3, `outline of a box against its inside: ${c} to 1 (3 to 1 is the least that can be seen well)`); } },
  { id: "AGF-12-b", opts: { world: "agency", dark: true }, hash: manage, steps: async (page, h) => { await h.tap(/^Good to know/); const c = await edge(page, ".mg-field"); return is(c >= 3, `dark theme, outline against its inside: ${c} to 1`); } },
  { id: "AGF-12-c", opts: { world: "agency" }, hash: manage, steps: async (page, h) => { await h.tap("Send an update"); await h.see("css:#up-text"); const c = await edge(page, "#up-text"); return is(c >= 3, `the update's box: ${c} to 1 (1 is no outline)`); } },
  { id: "AGF-12-d", opts: { world: "agency" }, hash: manage, steps: async (page, h) => { await h.tap(/^Rooms tonight/); await h.tap("More for rooms"); await h.tap(/^Add another hotel/); await h.see("css:#st-hotel"); const c = await edge(page, "#st-hotel"); return is(c >= 3, `the hotel's name box: ${c} to 1`); } },
  { id: "AGF-13", opts: { world: "client", patch: withForm(Array.from({ length: 13 }, (_, i) => ({ kind: i < 8 ? "agree" : "yesno", text: i < 8 ? `I understand rule ${i + 1} of this trek.` : `Health question ${i - 7}?` }))) }, hash: "#trip-varan", steps: async (page, h) => { await h.see("Takes "); const t = await said(h, /Takes (about )?\d+ minutes?/); return is(Number(t.match(/\d+/)?.[0]) > 1, `a form with 13 parts: "${t}"`); } },
  { id: "AGF-13-b", opts: { world: "client", patch: withForm() }, hash: "#trip-varan", steps: async (page, h) => { await h.see("Takes "); const t = await said(h, /Takes (about )?\d+ minutes?/); return is(t === "Takes 1 minute", `a form with 1 part: "${t}"`); } },
  { id: "AGF-14", opts: { world: "agency", patch: withForm([{ kind: "yesno", text: "Do you need a pickup from the station?" }], "Pickup form") }, hash: manage, steps: async (page, h) => { await h.tap(/^Safety file/); await h.tap(/^Need a look/); await h.see("Nobody has answered yes"); const t = await said(h, /Nobody has answered yes[^.]*\./); return is(!/health/i.test(t), `the only question is about a pickup; it says "${t}"`); } },
  tabs("AGF-15", { z: 1.3 }),
  tabs("AGF-15-b", { z: 2 }),
  tabs("AGF-15-c", { z: 1.3, dark: true }),
  { id: "AGF-16", opts: { world: "agency", patch: (s) => { const t = T(s), g = t.members.slice(2), names = Object.fromEntries(g.map((m) => [m.id, m.name])); t.rollCall = null; safety(s, { varan: { rolls: [{ id: "r1", label: "Morning boat", startedAt: NOW - 9e6, at: NOW - 8.5e6, counted: [{ uid: "ume", name: "Asha Rao" }], here: g.slice(2).map((m) => m.id), missing: [], away: g.slice(0, 2).map((m) => m.id), names }] } }); } }, hash: manage, steps: async (page, h) => { await h.tap(/^Safety file/); await h.tap(/^Morning boat/); await h.see("Here:"); const t = await flat(h), every = t.includes("Everyone on the list was here."), named = t.match(/Not coming: .{0,60}/)?.[0]; return is(!every && !!named, `2 people were not coming; it says "${t.match(/(Everyone|Nobody) [^.]{0,40}\./)?.[0]}" and ${named ? `names them: ${named}` : "does not name them"}`); } },
];
