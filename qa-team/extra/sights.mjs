// Which sights each version offers, with the encyclopedia's own answers kept so both versions can be run on the same ones afterwards
/** In short steps: the run without a screen cuts every wait at 0.4 s */
const w = async (h, ms) => { for (; ms > 0; ms -= 400) await h.wait(Math.min(ms, 400)); };
/** Keeps every answer of the encyclopedia and the first ones of the map search, from now on */
const listen = (h) => { const got = [], busy = new Set(); h.page.on("response", (r) => { const u = r.url(); if (!/wikipedia\.org|photon|nominatim/.test(u)) return; const p = r.json().catch((e) => "no json: " + e.message).then((body) => got.push({ url: u, status: r.status(), body })); busy.add(p); p.finally(() => busy.delete(p)); });
  h.page.on("requestfailed", (r) => { const u = r.url(); if (/wikipedia\.org|photon|nominatim/.test(u)) got.push({ url: u, status: 0, body: r.failure()?.errorText ?? "failed" }); });
  return async () => { await Promise.race([Promise.all([...busy]), new Promise((r) => setTimeout(r, 4000))]); return got.slice(); }; };
/** Every card on the page, on the screen or not, in its order */
const cards = (h) => h.eval(() => [...document.querySelectorAll(".nt-cards button, .nt-cards label, .nt-cards [role=checkbox], .pl-pk")].map((e) => e.innerText.replace(/\s*\n\s*/g, " | ").trim()));
/** Waits until the lists have come (or up to 14 s), then a moment for the pictures */
const settle = async (h) => { await w(h, 4000); for (let i = 0; i < 20; i++) { const wait = await h.eval(() => !!document.querySelector(".nt-card-wait, .pl-wait")); if (!wait) break; await w(h, 500); } await w(h, 1200); };
const may = async (h, x) => { try { await h.tap(x, 0, true); return true; } catch { return false; } };
const list = async (h, raw, n = "") => { await settle(h); await h.shot("list" + n); h.data("top" + n, await h.items()); await may(h, "^Show all"); await w(h, 700); h.data("cards" + n, await cards(h)); await h.scroll(560); await w(h, 500); await h.shot("more" + n); h.data("raw" + n, await raw()); };
const toSights = async (h) => { await h.tap("Next: dates"); await w(h, 700); await h.tap("Next: sights"); };
const start = async (h, place) => { if (place === "Bali") { await h.tap("Bali"); await h.tap("Start this trip"); await w(h, 900); return; }
  // Home's own box takes a name without asking the map, so in through Bali, take it out, and pick the first result here
  await h.tap("Bali"); await h.tap("Start this trip"); await w(h, 900); await h.tap("Remove Bali"); await w(h, 500); await h.type('input[aria-label="Search for a place"]', place); await w(h, 400); await w(h, 3000);
  await h.shot("found"); h.data("found", await h.items()); await h.tap("Add$", 0, true); await w(h, 700); };
const city = (id, place, more) => ({ id: "sights-" + id, world: "fresh", hash: "#orbits", go: async (h) => { const raw = listen(h); await start(h, place); await toSights(h); await list(h, raw); await more?.(h, raw); } });

/** The real line about each name of the made-up list, asked in one go */
const NAMES = ["Coney Island Cyclone", "Racławice Panorama", "Borodino Panorama", "July Column", "Vasa (ship)", "Mary Rose", "Donner Summit", "Tiger Hill, Darjeeling", "Pushkar Fair", "Sonepur Mela", "Kumbh Mela", "Prayag Kumbh Mela", "Magh Mela", "Surajkund International Crafts Mela", "Kala Ghoda Arts Festival", "Cochin Carnival", "Kochi-Muziris Biennale", "Thrissur Pooram", "Oktoberfest", "Notting Hill Carnival", "Theresienwiese", "Ramlila Maidan", "Pragati Maidan", "Jallianwala Bagh", "Jallianwala Bagh massacre", "Hiroshima Peace Memorial", "Surajkund", "Ateshgah of Baku", "Mount Vesuvius", "Storm King Art Center", "Earthquake Park", "Summit One Vanderbilt", "Bombay Stock Exchange", "Attari–Wagah border ceremony", "Beer Hall Putsch", "Munich Agreement", "Great Fire of Rome", "Occupy Wall Street", "Dutch intervention in Bali (1906)", "Quit India Movement", "Sack of Rome (1527)", "Storming of the Bastille", "Puputan", "Monument to the Great Fire of London", "Circus Maximus", "Macau Grand Prix", "Guia Circuit", "Circuit de Monaco", "Bibighar", "Anand Bhavan"];
const PEAKS = ["Ha Ling Peak", "Mount Rundle", "Cascade Mountain (Alberta)", "Sulphur Mountain (Alberta)", "Tunnel Mountain", "Mount Lady Macdonald", "Castle Mountain", "Mount Temple (Alberta)", "Mitre Peak", "Roys Peak", "Zoroaster Temple (Grand Canyon)", "Vishnu Temple (Grand Canyon)", "Angels Landing", "Great White Throne", "The Watchman (Utah)", "Cathedral Mountain (Zion)", "Half Dome", "El Capitan", "Diamond Head", "Mount Sinai", "Table Mountain", "Lion's Head (Cape Town)", "Sugarloaf Mountain", "Arthur's Seat", "Mount Batur", "Mount Agung", "Kalsubai", "Doddabetta", "Anamudi", "Nandi Hills, India", "Triund", "Deo Tibba", "Chandrashila", "Mullayanagiri", "Tadiandamol", "Guru Shikhar", "Kedarkantha", "Snowdon", "Ben Nevis", "Scafell Pike", "Zugspitze", "Matterhorn", "Jungfrau", "Pilatus (mountain)", "Rigi", "Schilthorn", "Aiguille du Midi", "Mount Hermon", "Mount Nemrut", "Victoria Peak"];
const lines = async (h) => { for (const [n, t] of [["names", NAMES], ["peaks", PEAKS]]) h.data(n, await h.eval(async (t) => { try { const r = await fetch("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", redirects: "1", prop: "coordinates|description", coprimary: "primary", colimit: "50", titles: t.join("|") })); return await r.json(); } catch (e) { return String(e); } }, t)); };

export const EXTRA = [
  city("bali", "Bali"),
  city("varanasi", "Varanasi"), city("amritsar", "Amritsar"), city("pushkar", "Pushkar"), city("prayagraj", "Prayagraj"), city("kochi", "Kochi"),
  city("hiroshima", "Hiroshima"), city("munich", "Munich"), city("paris", "Paris"), city("rome", "Rome"), city("newyork", "New York"),
  // Mountains: many have "Mountain summit in …" as their line, and "summit" is one of the rule's words
  city("banff", "Banff", lines), city("interlaken", "Interlaken"), city("lisbon", "Lisbon"), city("coney", "Coney Island"),
  city("ajmer", "Ajmer"), city("madurai", "Madurai"), city("tirupati", "Tirupati"), city("ujjain", "Ujjain"), city("puri", "Puri"), city("dwarka", "Dwarka"), city("haridwar", "Haridwar"), city("rameswaram", "Rameswaram"), city("hampi", "Hampi"), city("agra", "Agra"), city("goa", "Goa"), city("cairo", "Cairo"), city("dachau", "Dachau"), city("london", "London"),
  // The same place in Add a stop, and in Pick your places from an empty plan of one's own
  { id: "sights-add", world: "fresh", hash: "#orbits", go: async (h) => { const raw = listen(h); await start(h, "Bali"); await toSights(h); await settle(h); await h.tap("Create trip"); await w(h, 1800); await h.tap("Open the plan"); await w(h, 1800); await h.shot("plan"); h.data("plan", await h.items());
    await h.tap("^Add a stop|^Add$|^Add stop", 0, true); await list(h, raw); } },
  { id: "sights-agency", world: "agency", hash: "#orbits", go: async (h) => { const raw = listen(h); await h.tap("New client trip"); await w(h, 600); await h.tap("Start from blank"); await h.type("textarea", "Bali"); await h.tap("Next: dates"); await w(h, 500); await h.tap("Thursday, December 31, 2026"); await h.tap("Next: travellers"); await w(h, 700); await h.tap("Create trip"); await w(h, 2500); await h.shot("made"); await h.tap("Open trip"); await w(h, 2500); await h.shot("manage"); h.data("manage", await h.items());
    await h.tap("^Plan", 0, true); await settle(h); await h.shot("plan"); h.data("plan", await h.items()); await may(h, "^Pick sights"); await list(h, raw); } },
];
