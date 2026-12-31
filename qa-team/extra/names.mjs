// Half a place name in New trip: what is asked, and what is saved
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
export const EXTRA = [
  { id: "names-yes", ...F, go: async (h) => { await two(h); await typed(h, "Sint"); h.data("aria", await h.aria()); h.data("focus", await h.focus()); await h.wait(1300); await h.tap("^Yes", 0, true); await h.shot("3-yes"); await words(h, "yes"); await route(h, "4-route"); await create(h); } },
  { id: "names-keep", ...F, go: async (h) => { await two(h); await typed(h, "Sint"); await h.wait(1300); await h.tap("^Keep", 0, true); await h.wait(2500); await h.shot("3-keep"); await words(h, "keep"); await route(h, "4-route"); await create(h); } },
  { id: "names-varansi", ...F, go: whole("Varansi") },
  { id: "names-sintra", ...F, go: whole("Sintra") },
  { id: "names-xyzzy", ...F, go: whole("Xyzzy") },
  { id: "names-goa", ...F, go: whole("Goa") },
  // No signal once New trip is open; the signal comes back before the trip is made
  { id: "names-offline", ...F, go: async (h) => { await two(h); await h.ctx.setOffline(true); await typed(h, "Sint", 1500); await route(h, "4-route"); await h.ctx.setOffline(false); await h.wait(2500); await create(h); } },
  // Next before the list has come: the search answers 4 seconds late
  { id: "names-fast", ...F, go: async (h) => { await two(h); await h.page.route(/photon/, async (r) => { await new Promise((ok) => setTimeout(ok, 4000)); await r.continue().catch(() => {}); }); await typed(h, "Sint", 600); await h.wait(2500); await route(h, "4-route"); await create(h); } },
  { id: "names-home", ...F, go: async (h) => { await h.type("input", "Sint"); await h.shot("0-home"); await h.tap("Start this trip"); await h.wait(3800); await h.shot("1-before"); await words(h, "before"); await h.tap("Next: dates"); await h.wait(500); await h.shot("2-next"); await words(h, "next"); await dock(h, "next"); await h.wait(1300); await h.tap("^Yes", 0, true); await h.shot("3-yes"); await words(h, "yes"); await create(h); } },
  { id: "names-agency", world: "agency", hash: "#orbits", go: async (h) => { await h.tap("New client trip"); await h.wait(600); await h.tap("Start from blank"); await h.type("[role=dialog] textarea", "Sint"); await h.wait(3000); await h.shot("1-before"); await words(h, "before"); await h.tap("Next: dates"); await h.wait(1500); await h.shot("2-next"); await words(h, "next"); await h.tap("have dates yet", 0, true); await h.wait(500); await h.tap("^Next", 0, true); await h.wait(1600); await h.tap("^Create", 0, true); await h.wait(6000); await h.shot("6-made"); await words(h, "made"); await db(h); await h.wait(700); await h.tap("Open trip"); await h.wait(5000); await h.shot("7-plan"); await words(h, "plan"); await h.scroll(500); await h.wait(500); await h.shot("8-plan"); await words(h, "plan2"); } },
  { id: "names-320", ...F, w: 320, h: 640, go: look },
  { id: "names-side", ...F, w: 780, h: 360, go: look },
  { id: "names-big", ...F, z: 2, go: look },
  // Dark, and then a slow double tap (450 ms) on the left part of Next: is "Keep" answered without being read?
  { id: "names-dark", ...F, dark: true, go: async (h) => { await look(h); await h.type(S, "Sin"); await h.wait(300); await h.type(S, "Sint"); await h.wait(3800); await dock(h, "again");
    const b = (await h.eval(() => { const r = document.querySelector(".nt-dock .pp-btn-navy").getBoundingClientRect(); return [r.left + r.width / 4, r.top + r.height / 2]; })) ?? [90, 730];
    await h.page.touchscreen.tap(b[0], b[1]); await h.wait(450); await h.shot("3-first"); await h.page.touchscreen.tap(b[0], b[1]); await h.wait(800); await h.shot("4-second"); await words(h, "second"); h.data("tapped", b); } },
];
