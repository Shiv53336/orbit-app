// New trip, step "sights": its last card is as wide as the page
const DB = (s) => s["orbit.v1.db"];
const me = (s, name) => { s["orbit.v1.session"].name = name; s["orbit.v1.users"].forEach((u) => (u.name = name)); };
const flat = async (h) => (await h.text()).replace(/\s+/g, " ");
const line = async (h, re) => ((await flat(h)).match(re) ?? ["(not there)"])[0];
const SEARCH = 'input[aria-label="Search for a place"]';
const cut = (page) => page.route(/photon|wikipedia/, (r) => r.abort());
const J = { headers: { "access-control-allow-origin": "*" }, contentType: "application/json" };
const sights = async (page, P) => { await page.route(/photon/, (r) => r.abort()); await page.route(/wikipedia/, (r) => r.fulfill({ ...J, body: JSON.stringify({ query: { pages: P.map(([title, description, lat], i) => ({ pageid: i + 1, index: i + 1, title, description, coordinates: [{ lat, lon: 75.79 }], pageviews: { a: 90 - i } })) } }) })); };
const open = async (page, h, how = cut) => { await how(page); await h.tap("New trip"); await h.wait(1300); };
const next = async (h, what) => { await h.wait(1300); await h.tap(what); await h.wait(900); };
const E = { world: "empty" }, P = [["Hawa Mahal", "Palace in Jaipur, India", 26.92], ["Amber Fort", "Fort in Amer, India", 26.98], ["Panna Meena ka Kund", "Stepwell in Amer, India", 26.99], ["Jal Mahal", "Palace on a lake", 26.95], ["Galta Ji", "Hindu temple in Jaipur, India", 26.917]];
export default [[1, false, 412, 892], [2, true, 360, 640]].map(([z, dark, w, hh]) => ({ id: `new-${z}`, opts: { ...E, z, dark, w, h: hh }, steps: async (page, h) => { await open(page, h, (p) => sights(p, P)); await h.tap("Jaipur India"); await next(h, "Next: dates"); await next(h, "Next: sights"); await h.wait(1800); await h.see("css:.nt-card:last-child"); return page.evaluate(() => [...document.querySelectorAll(".nt-card")].map((c) => c.querySelector("b").innerText + " " + c.querySelector("img")?.src.split("/").pop()).join(", ")); }, mark: "css:.nt-cards > :last-child@@0" }));
