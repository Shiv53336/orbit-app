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
const late = (h, ms) => h.page.route(/photon|nominatim/, async (r) => { await new Promise((ok) => setTimeout(ok, ms)); await r.continue().catch(() => {}); });
const step = async (h, n) => { await h.shot(n); h.data(n, { asked: await asked(h), dialog: await h.eval(() => (([...document.querySelectorAll("[role=dialog]")].pop() ?? document.body).innerText).replace(/\n+/g, " | ").slice(0, 700)) }); };
/** Next at once after typing, then what happens while and after the list comes */
const quick = (name, delay, more, first) => async (h) => { if (delay) await late(h, delay); if (first) { await h.tap(first); await h.tap("Start this trip"); await h.wait(1300); } else { await h.tap("Bali"); await h.tap("Start this trip"); await h.wait(1300); await h.tap("Remove Bali"); await h.wait(500); }
  await h.type(S, name); await h.tap("Next: dates", 0, false, 100); await h.wait(500); await step(h, "1-at-once"); await h.wait(delay + 3500); await step(h, "2-later"); await more?.(h); };
const yes = async (h) => { await h.tap("^Yes", 0, true); await h.wait(900); await step(h, "3-yes"); await h.tap("Back"); await h.wait(900); await step(h, "4-route"); h.data("rows", await rows(h)); await h.wait(900); await h.tap("Next: dates"); await create(h); };
const no = async (h) => { await h.tap("No, another one"); await h.wait(3500); await step(h, "3-no"); h.data("list", await hits(h)); await h.tap("Tamil Nadu|Add$", 0, true); await h.wait(900); h.data("rows", await rows(h)); await step(h, "4-picked"); };
const plainOn = async (h) => { await h.tap("Back").catch(() => {}); await h.wait(900); h.data("rows", await rows(h)); await step(h, "3-route"); await h.tap("Next: dates"); await create(h); };
/** On through all the steps before the list has come */
const rush = async (h) => { await h.tap("Bali"); await h.tap("Start this trip"); await h.wait(1300); await h.tap("Remove Bali"); await h.wait(500); await late(h, 12000); await h.type(S, "Salem"); await h.tap("Next: dates"); await h.wait(1500); await h.tap("Next: sights"); await h.wait(1500); await step(h, "1-sights"); await h.tap("^Create", 0, true); await h.wait(3000); await step(h, "2-made"); await h.wait(12000); await step(h, "3-after"); await db(h); };
const AUR = ["Aurangabad", "Chhatrapati Sambhajinagar", "Sambhajinagar", "Aurangabad, Bihar", "Aurangabad Bihar", "aurangabad ", "Chhatrapati Sambhaji Nagar", "Kashmir"];
const RENAMED = ["Bombay", "Mumbai", "Calcutta", "Madras", "Bangalore", "Bengaluru", "Allahabad", "Prayagraj", "Banaras", "Pondicherry", "Mysore", "Trivandrum", "Osmanabad", "Ahmednagar", "Birmingham", "Braga"];
const seeAll = (names) => async (h) => { const out = []; await h.tap("Bali"); await h.tap("Start this trip"); await h.wait(1300); await h.tap("Remove Bali"); await h.wait(500); for (const n of names) { await h.type(S, n); await h.wait(3300); out.push({ n, list: await hits(h) }); if (out.length < 5) await h.shot("list-" + n.replace(/\W+/g, "")); h.data("lists", out); } };
export const EXTRA = [
  { id: "names-aur", ...F, go: seeAll(AUR) },
  ...chunk(AUR.slice(0, 4), 4).map((l, i) => ({ id: "names-aursaved-" + (i + 1), ...F, go: many(l, 3000) })),
  ...chunk(RENAMED, 4).map((l, i) => ({ id: "names-renamed-" + (i + 1), ...F, go: many(l, 3000) })),
  // The one in Bihar, tapped in the list
  { id: "names-bihar", ...F, go: async (h) => { await two(h); await h.type(S, "Aurangabad"); await h.wait(3500); h.data("list", await hits(h)); await h.shot("1"); await h.eval(() => { const b = [...document.querySelectorAll("#nt-hits .nt-hit")].find((e) => /Bihar/.test(e.innerText)); b?.click(); }); await h.wait(900); h.data("rows", await rows(h)); await h.shot("2"); await h.tap("Next: dates"); await create(h); } },
  { id: "names-quick", ...F, go: quick("Salem", 0, yes) }, { id: "names-quick-no", ...F, go: quick("Salem", 0, no) },
  { id: "names-quick-slow", ...F, go: quick("Salem", 4000, yes) }, { id: "names-quick-slower", ...F, go: quick("Salem", 9000, no) },
  { id: "names-quick-net", ...F, net: "slow", settle: 9000, go: quick("Salem", 0, yes) },
  { id: "names-quick-goa", ...F, go: quick("Goa", 2500, plainOn) }, { id: "names-quick-paris", ...F, go: quick("Paris", 2500, plainOn) }, { id: "names-quick-georgia", ...F, go: quick("Georgia", 2500, yes, "Lisbon") }, { id: "names-quick-hampi", ...F, go: quick("Hampi", 2500, plainOn, "Lisbon") }, { id: "names-quick-xyzzy", ...F, go: quick("Xyzzy", 2500, plainOn) }, { id: "names-quick-varansi", ...F, go: quick("Varansi", 2500, plainOn) },
  { id: "names-rush", ...F, go: rush },
  { id: "names-quick-320", ...F, w: 320, h: 600, z: 2, go: quick("Georgia", 0) }, { id: "names-quick-dark", ...F, dark: true, go: quick("Salem", 0) }, { id: "names-quick-side", ...F, w: 780, h: 360, go: quick("Salem", 0) },
  ...["Salem", "Goa", "Aurangabad", "Sint"].map((n) => ({ id: "names-home-" + n.toLowerCase(), ...F, go: async (h) => { await h.type("input", n); await h.tap("Start this trip", 0, false, 100); await h.tap("Next: dates"); await h.wait(500); await step(h, "1-at-once"); await h.wait(3800); await step(h, "2-later"); if (await asked(h)) await yes(h); else await plainOn(h); } })),
  { id: "names-offline", ...F, go: async (h) => { await two(h); await h.ctx.setOffline(true); await h.type(S, "Salem"); await h.wait(900); await h.tap("Next: dates"); await h.wait(700); await step(h, "1-offline"); await h.ctx.setOffline(false); await h.wait(5000); await step(h, "2-online"); if (await asked(h)) await yes(h); else await plainOn(h); } },
  // The same as last time: is anything asked more or less than before?
  ...chunk(["Goa", "Sintra", "Georgia", "Cambridge", "Paris", "London", "Delhi", "Puri", "Manali", "Hyderabad", "Udaipur", "Rome", "Kerala", "Peru", "Nice"], 5).map((l, i) => ({ id: "names-many-" + (i + 1), ...F, go: many(l, 3000) })),
];
