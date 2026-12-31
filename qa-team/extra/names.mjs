// Place names in New trip: what is asked, and what is saved
const S = '[aria-label="Search for a place"]';
const words = async (h, n) => h.data(n, await h.items());
const db = async (h) => { const v = await h.eval(() => localStorage.getItem("orbit.v1.db")); h.data("db", v ? Object.values(JSON.parse(v).trips ?? {}).map((t) => ({ id: t.id, name: t.name, badge: t.badge, destinations: t.destinations, stops: t.days?.map((d) => d.stops?.map((s) => s.place)) })) : null); };
/** The buttons at the foot and the question, with their places, and whether any runs over */
const dock = async (h, n) => h.data(`dock-${n}`, await h.eval(() => ({ win: [innerWidth, innerHeight], sideways: document.documentElement.scrollWidth - innerWidth, foot: (() => { const r = document.querySelector(".nt-dock")?.getBoundingClientRect(); return r && [r.left, r.top, r.width, r.height]; })(), parts: [...document.querySelectorAll(".nt-dock button, .nt-dock p")].map((e) => { const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { t: e.textContent || e.getAttribute("aria-label"), b: [r.left, r.top, r.width, r.height].map((v) => +v.toFixed(1)), cut: e.scrollWidth - e.clientWidth, covered: !(a && (e.contains(a) || a.contains(e))) }; }) })));
const two = async (h) => { await h.tap("Lisbon"); await h.tap("Start this trip"); await h.wait(1300); await h.type(S, "Porto"); await h.wait(3500); await h.tap("^(Use .?)?Porto", 0, true); await h.wait(700); };
/** Typed and not tapped, then Next */
const typed = async (h, w, ms = 3800) => { await h.type(S, w); await h.wait(ms); await h.shot("1-before"); await words(h, "before"); await dock(h, "before"); await h.tap("Next: dates"); await h.wait(500); await h.shot("2-next"); await words(h, "next"); await dock(h, "next"); };
const route = async (h, n) => { await h.wait(1300); await h.tap("Back"); await h.wait(700); await h.shot(n); await words(h, "route"); await h.wait(1300); await h.tap("Next: dates"); await h.wait(1300); };
const create = async (h) => { await h.wait(1300); await h.tap("Next: sights"); await h.wait(3000); await h.shot("5-sights"); await words(h, "sights"); await h.tap("^Create", 0, true); await h.wait(6000); await h.shot("6-made"); await words(h, "made"); await db(h); };
const whole = (w) => async (h) => { await two(h); await typed(h, w); await route(h, "4-route"); await create(h); };
const look = async (h) => { await two(h); await typed(h, "Sint"); h.data("aria", await h.aria()); };
const F = { world: "fresh", hash: "#orbits" };
/** The route's rows as they are shown: name and the line under it */
const rows = (h) => h.eval(() => [...document.querySelectorAll(".nt-row")].map((e) => [e.querySelector("b")?.textContent.trim(), e.querySelector("small")?.textContent.trim()]));
const hits = (h) => h.eval(() => [...document.querySelectorAll("#nt-hits .nt-hit")].slice(0, 6).map((e) => [e.querySelector("b")?.textContent, e.querySelector("small")?.textContent]));
const asked = (h) => h.eval(() => { const q = document.querySelector(".nt-mean"); return q ? { q: q.innerText.replace(/\n/g, " | "), buttons: [...document.querySelectorAll(".nt-dock button")].map((b) => b.innerText || b.getAttribute("aria-label")) } : null; });
/** Many names one after the other. `ms`: how long after typing Next is pressed. A question gets a yes. */
const many = (names, ms, first) => async (h) => { const out = []; if (first) { await h.tap(first); await h.tap("Start this trip"); await h.wait(1300); } else { await h.tap("Bali"); await h.tap("Start this trip"); await h.wait(1300); await h.tap("Remove Bali"); await h.wait(500); }
  for (const name of names) { const r = { name }; try { await h.type(S, name); await h.wait(ms); r.list = await hits(h); await h.tap("Next: dates"); await h.wait(500); r.asked = await asked(h);
    if (r.asked) { if (!first && out.filter((x) => x.asked).length < 3) await h.shot("ask-" + name.replace(/\W/g, "")); await h.wait(900); await h.tap("^Yes", 0, true); }
    await h.wait(1300); await h.tap("Back"); await h.wait(1600); r.rows = await rows(h); if (!r.asked && out.length < 4) await h.shot("row-" + name.replace(/\W/g, ""));
    const last = r.rows.at(-1)?.[0]?.replace(/^\d+\. /, ""); if (r.rows.length > (first ? 1 : 0)) { await h.tap("Remove " + last); await h.wait(500); } } catch (e) { r.fail = String(e.message).slice(0, 200); }
    out.push(r); h.data("many", out); } };
const chunk = (l, n) => l.reduce((o, x, i) => (i % n ? o.at(-1).push(x) : o.push([x]), o), []);
const FAMOUS = ["Goa", "Sintra", "Salem", "Georgia", "Cambridge", "Springfield", "San Jose", "Hampi", "Paris", "London", "Delhi", "Puri", "Manali", "Ooty", "Leh", "Valencia", "Cordoba", "Granada", "Santiago", "Victoria", "Birmingham", "Alexandria", "Tripoli", "Hyderabad", "Aurangabad", "Udaipur", "Bilaspur", "Kashmir", "Rome", "Florence", "Naples", "Athens", "Perth", "Melbourne", "Peru", "Jordan", "Shirdi", "Nashik", "Bali", "Nara", "Nice", "Bath", "Split", "Cork", "Male", "Hassan", "Kerala", "Ladakh", "Mexico", "Singapore", "Panama", "Hawaii", "Darjeeling", "Pushkar", "Mandi", "Satara"];
const HOME = ["Goa", "Sintra", "Salem", "Georgia", "Sint", "Hyderabad"];
export const EXTRA = [
  { id: "names-goa", ...F, go: whole("Goa") },
  { id: "names-sintra", ...F, go: whole("Sintra") },
  ...["Salem", "Georgia"].flatMap((n) => [
    { id: `names-${n.toLowerCase()}-yes`, ...F, go: async (h) => { await two(h); await typed(h, n); h.data("aria", await h.aria()); await h.wait(1300); await h.tap("^Yes", 0, true); await h.shot("3-yes"); await route(h, "4-route"); await create(h); } },
    { id: `names-${n.toLowerCase()}-no`, ...F, go: async (h) => { await two(h); await typed(h, n); await h.wait(1300); await h.tap("No, another one"); await h.wait(600); await h.shot("3-no"); await words(h, "no"); h.data("focus", await h.focus()); h.data("list", await hits(h)); } } ]),
  { id: "names-yes", ...F, go: async (h) => { await two(h); await typed(h, "Sint"); await h.wait(1300); await h.tap("^Yes", 0, true); await h.shot("3-yes"); await words(h, "yes"); await route(h, "4-route"); await create(h); } },
  { id: "names-keep", ...F, go: async (h) => { await two(h); await typed(h, "Sint"); await h.wait(1300); await h.tap("^Keep", 0, true); await h.wait(2500); await h.shot("3-keep"); await route(h, "4-route"); await create(h); } },
  { id: "names-offline", ...F, go: async (h) => { await two(h); await h.ctx.setOffline(true); await typed(h, "Goa", 1500); await route(h, "4-route"); await h.ctx.setOffline(false); await h.wait(2500); await create(h); } },
  // From Home's own box, which goes on without asking the map
  ...HOME.map((n) => ({ id: "names-home-" + n.toLowerCase(), ...F, go: async (h) => { await h.type("input", n); await h.tap("Start this trip"); await h.wait(3800); await h.shot("1-before"); h.data("rows", await rows(h)); await h.tap("Next: dates"); await h.wait(500); await h.shot("2-next"); h.data("asked", await asked(h)); await h.wait(1300); await h.tap("^Yes", 0, true).catch(() => {}); await create(h); } })),
  ...["Goa", "Salem"].map((n) => ({ id: "names-agency-" + n.toLowerCase(), world: "agency", hash: "#orbits", go: async (h) => { await h.tap("New client trip"); await h.wait(600); await h.tap("Start from blank"); await h.type("[role=dialog] textarea", n); await h.wait(3000); await h.shot("1-before"); await words(h, "before"); await h.tap("Next: dates"); await h.wait(1500); await h.shot("2-next"); await words(h, "next"); } })),
  { id: "names-320", ...F, w: 320, h: 640, z: 2, go: async (h) => { await two(h); await typed(h, "Georgia"); } },
  { id: "names-side", ...F, w: 780, h: 360, go: async (h) => { await two(h); await typed(h, "Salem"); } },
  { id: "names-dark", ...F, dark: true, go: async (h) => { await two(h); await typed(h, "Salem"); } },
  ...chunk(FAMOUS, 5).map((l, i) => ({ id: "names-many-" + (i + 1), ...F, go: many(l, 3000) })),
  // Next at once, before the map has answered
  ...chunk(["Goa", "Sintra", "Salem", "Georgia", "Hampi", "Paris", "Aurangabad", "Puri", "Bali", "Peru", "Udaipur", "Varansi"], 6).map((l, i) => ({ id: "names-atonce-" + (i + 1), ...F, go: many(l, 60) })),
  // With Lisbon in the trip already
  { id: "names-near-1", ...F, go: many(["Goa", "Sintra", "Valencia", "Cambridge"], 3000, "Lisbon") },
  { id: "names-near-2", ...F, go: many(["Salem", "Santiago", "Evora", "Braga"], 3000, "Lisbon") },
];
