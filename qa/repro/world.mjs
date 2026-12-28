// World bugs shown on a screen. Each entry: see /home/claude/orbit-run/qa/repro.mjs
const at = (s) => Date.parse(s);
let n = 0;
const st = (time, place, c, x = {}) => ({ id: `w${++n}`, time, place, note: "", coords: c ? { lat: c[0], lng: c[1] } : null, done: false, ...x });
/** The four-person trip with another plan in it. `off`: the group's expenses and photos stay, tickets go. */
const plan = (startDate, days, more = {}) => (seed) => {
  const db = seed["orbit.v1.db"], t = db.trips.tirth;
  Object.assign(t, { name: "World trip", startDate, days, destinations: [], theme: "orbit" }, more);
  Object.assign(db.items.tirth, { photos: {}, docs: {}, bookings: {} });
};
const line = async (h, re) => ((await h.text()).split("\n").find((l) => re.test(l)) ?? "NOT FOUND").trim();
const lines = async (h, re) => (await h.text()).split("\n").filter((l) => re.test(l)).slice(0, 6).map((l) => l.trim()).join(" | ") || "NOT FOUND";

const JFK = [40.6413, -73.7781], LHR = [51.47, -0.4543], HND = [35.549, 139.78], LAX = [33.94, -118.4];

const newYork = [
  { title: "London to New York", stay: "", stops: [st("07:00", "Leave the flat, London", [51.51, -0.12], { done: true }), st("10:00", "Heathrow Airport", LHR, { done: true }), st("13:30", "JFK Airport", JFK, { done: true }), st("16:00", "Hotel in Midtown", [40.754, -73.984]), st("19:00", "Broadway show", [40.759, -73.985])] },
  { title: "New York", stay: "", stops: [st("09:00", "Central Park", [40.78, -73.96])] },
];
const dateLine = [
  { title: "Tokyo to Los Angeles", stay: "", stops: [st("11:00", "Senso-ji temple", [35.7148, 139.7967]), st("17:00", "Haneda Airport", HND), st("09:55", "Los Angeles Airport", LAX), st("13:00", "Lunch, Santa Monica", [34.01, -118.49])] },
  { title: "Los Angeles", stay: "", stops: [st("10:00", "Griffith Observatory", [34.1184, -118.3004])] },
];
const airports = [
  { title: "New York to London", stay: "", stops: [st("06:00", "JFK Airport", JFK), st("19:00", "Heathrow Airport", LHR), st("21:00", "Hotel in Paddington", [51.516, -0.176])] },
  { title: "London", stay: "", stops: [st("10:00", "Tower of London", [51.508, -0.076])] },
];
const palma = [
  { title: "Barcelona a Palma", stay: "", stops: [st("09:00", "Hotel Barcelona", [41.387, 2.17]), st("11:00", "Vuelo a Palma", [39.55, 2.74]), st("15:00", "Catedral de Mallorca", [39.5674, 2.6484])] },
  { title: "Palma", stay: "", stops: [st("10:00", "Castell de Bellver", [39.5637, 2.6193])] },
];
const tokyo = [
  { title: "Tokyo", stay: "", stops: [st("09:00", "Senso-ji temple", [35.7148, 139.7967])] },
  { title: "Tokyo", stay: "", stops: [st("09:00", "Meiji Shrine", [35.6764, 139.6993]), st("17:30", "Shibuya Crossing", [35.6595, 139.7005])] },
];
const dc = [
  { title: "Washington", stay: "", stops: [st("09:00", "Lincoln Memorial", [38.8893, -77.0502]), st("14:00", "Union Station", [38.8973, -77.0063])] },
  { title: "Washington", stay: "", stops: [st("10:00", "Smithsonian Castle", [38.8888, -77.026])] },
];

/** The client trip, moved to New York */
const inNewYork = (seed) => {
  const t = seed["orbit.v1.db"].trips.varan, c = [40.754, -73.984];
  t.days.forEach((d) => d.stops.forEach((s, i) => (s.coords = { lat: c[0] + i * 0.004, lng: c[1] })));
  t.destinations = [];
};
const person = (i, name, phone) => (t) => {
  t.members[i].name = name;
  if (phone) t.people[t.members[i].id] = { ...t.people[t.members[i].id], phone };
};

export default [
  { id: "world-n1", opts: { world: "tirth", tz: "America/New_York", locale: "en-US", now: at("2027-01-10T14:30:00-05:00"), patch: plan("2027-01-10", newYork) }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1500); return `phone clock 2:30 PM in New York; ticket: ${await lines(h, /Here now|Next stop|Broadway|Hotel in Midtown/)}`; }, mark: ["css:[data-plan-ticket]@@0"] },
  { id: "world-n2", opts: { world: "tirth", tz: "Asia/Tokyo", locale: "en-US", now: at("2027-01-10T11:30:00+09:00"), patch: plan("2027-01-10", dateLine) }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1500); await h.tap("Open all days"); await h.wait(500); const order = await page.evaluate(() => [...document.querySelectorAll('[data-day="1"] li')].map((l) => l.innerText.replace(/\s+/g, " ").slice(0, 45))); await h.see('css:[data-day="1"] ol'); return `11:30 AM on the day in Tokyo; ${await lines(h, /tomorrow|Live/i)}; order: ${order.join(" > ")}`; }, mark: ['css:[data-day="1"] li@@0'] },
  { id: "world-n3", opts: { world: "tirth", tz: "America/New_York", locale: "en-US", now: at("2027-01-10T06:30:00-05:00"), patch: plan("2027-01-10", airports) }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1500); await h.see("Leave now:"); return await lines(h, /Leave now|late|mi\b|km\b/); }, mark: ["Leave now:"] },
  { id: "world-n4", opts: { world: "agency", tz: "America/Bogota", locale: "es-CO", patch: (seed) => { const t = seed["orbit.v1.db"].trips.varan; person(1, "Carlos Gómez", "310 234 5678")(t); t.pay.currency = "USD"; t.agency.phone = "+57 1 234 5678"; } }, hash: "#trip-varan-manage",
    steps: async (page, h) => { await h.wait(800); await h.tap(/^Travellers/); await h.tap(/^Everyone,/); await h.type('input[placeholder="Find a traveller"]', "Carlos"); await h.tap(/Carlos/); await h.wait(500); const link = await page.evaluate(() => [...document.querySelectorAll('a[href*="wa.me"],a[href*="whatsapp"]')].map((a) => a.href).pop() ?? "no link"); return `number 310 234 5678 (Colombia) opens ${link}`; }, mark: ["css:a[aria-label^=WhatsApp]@@0"] },
  { id: "world-n5", opts: { world: "empty", tz: "Europe/Paris", locale: "fr-FR" }, hash: "#trip-empty",
    steps: async (page, h) => { await h.tap("Import a plan"); await h.tap(/Paste a message/); await h.type("textarea.im-text", "Jour 1\n10h Musée d'Orsay\n15h Louvre\n19h Dîner\nJour 2\n9h Versailles\n14h30 Train"); await h.tap("Read it"); await h.wait(3500); const t = await lines(h, /Orsay|Louvre|Dîner|Versailles|Train|09:00/); await h.see("10h Mus"); return t; }, mark: ["10h Mus", "15h Louvre", "19h D"] },
  { id: "world-n6", opts: { world: "tirth", tz: "Europe/Madrid", locale: "es-ES", now: at("2027-01-10T09:05:00+01:00"), patch: plan("2027-01-10", palma) }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1500); await h.see("Leave now:"); return await lines(h, /Leave now|late|km\b/); }, mark: ["Leave now:"] },
  { id: "world-n7", opts: { world: "empty", tz: "Asia/Kolkata", locale: "en-GB" }, hash: "#trip-empty-expenses",
    steps: async (page, h) => { await h.tap("Add expense"); await h.type("#ex-amount", "500"); return `phone in India, English (UK): currency ${await page.evaluate(() => document.querySelector('select[aria-label="Currency"]').value)}; ${await line(h, /^Add .*500/)}`; }, mark: ["css:.mn-amount-in@@0"] },
  { id: "world-n8", opts: { world: "empty", tz: "Asia/Dhaka", locale: "bn-BD" }, hash: "#trip-empty-expenses",
    steps: async (page, h) => { await h.tap("Add expense"); await h.type("#ex-amount", "৫০০"); return `typed ৫০০, the box holds "${await page.evaluate(() => document.querySelector("#ex-amount").value)}"`; }, mark: ["css:.mn-amount-in@@0"] },
  { id: "world-n9", opts: { world: "tirth", tz: "America/New_York", locale: "ar-EG", now: at("2027-01-10T08:30:00-05:00"), patch: plan("2027-01-10", dc) }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1200); await page.locator('[data-day="1"] li button').first().scrollIntoViewIfNeeded(); await h.tap(/Lincoln Memorial/, 1).catch(() => h.tap(/Lincoln Memorial/)); await h.tap("Edit time and note"); if (!(await page.locator('[aria-label="Stay, hours"]').count())) await h.tap(/^More/); await h.type('[aria-label="Stay, hours"]', "٢"); await h.see('css:[aria-label="Stay, hours"]'); return `typed ٢, the box holds "${await page.evaluate(() => document.querySelector('[aria-label="Stay, hours"]').value)}"`; }, mark: ['css:[aria-label="Stay, hours"]@@0'] },
  { id: "world-n10", opts: { world: "tirth", tz: "Asia/Dhaka", locale: "bn-BD" }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1500); await h.see(" km"); return await lines(h, / km/); }, mark: [" km@@0", " km@@1", " km@@2"] },
  { id: "world-n11", opts: { world: "empty", tz: "America/New_York", locale: "en-US", patch: (seed) => { seed["orbit.v1.session"] = { ...seed["orbit.v1.session"], upiId: null }; seed["orbit.v1.users"] = [seed["orbit.v1.session"]]; } }, hash: "#orbits",
    steps: async (page, h) => { await h.tap(/^Your profile/); await h.see("css:#ps-upi"); return await lines(h, /UPI|pay you back/); }, mark: ["css:div:has(> #ps-upi)@@0"] },
  { id: "world-n12", opts: { world: "agency", tz: "Asia/Ho_Chi_Minh", locale: "en-US", patch: (seed) => { const t = seed["orbit.v1.db"].trips.varan; person(3, "Nguyễn Văn An", "+84 912 345 678")(t); const who = t.members[3].id; t.pay.records = {}; t.pay.paid = {}; for (const m of t.members.slice(1)) if (m.id !== who) t.pay.paid[m.id] = t.pay.price; } }, hash: "#trip-varan-manage",
    steps: async (page, h) => { await h.wait(800); await h.tap(/^Payments/); await h.tap(/^Remind/); await h.wait(500); const box = await page.evaluate(() => document.querySelector("#remind-body")?.value ?? "no message box"); return box.split("\n")[0]; }, mark: ["css:#remind-body@@0"] },
  { id: "world-n13", opts: { world: "agency", patch: (seed) => person(5, "Łukasz Nowak")(seed["orbit.v1.db"].trips.varan) }, hash: "#trip-varan-manage",
    steps: async (page, h) => { await h.wait(800); await h.tap(/^Travellers/); await h.tap(/^Everyone,/); await h.type('input[placeholder="Find a traveller"]', "lukasz"); await h.wait(400); await h.see("Nobody here by that name"); return "Łukasz Nowak is on the list; typing lukasz: " + (await line(h, /Nobody here/)); }, mark: ["Nobody here by that name", 'css:input[placeholder="Find a traveller"]@@0'] },
  { id: "world-n14", opts: { world: "agency", tz: "America/New_York", locale: "en-US", now: at("2026-12-29T10:30:00-05:00"), patch: inNewYork }, hash: "#trip-varan-manage",
    steps: async (page, h) => { await h.wait(1500); await h.tap(/^Emergency help/); await h.wait(500); return await lines(h, /Orbit does not know|911|112|No numbers/); }, mark: ["Orbit does not know the emergency number"] },
  { id: "world-n15", opts: { world: "tirth", tz: "America/New_York", locale: "en-US", now: at("2027-01-11T13:30:00+09:00"), patch: (seed) => { plan("2027-01-10", tokyo)(seed); seed["orbit.v1.db"].trips.tirth.meetingPoints = [{ id: "mp1", day: 2, name: "Harajuku station, west gate", coords: { lat: 35.6702, lng: 139.7027 }, leavesAt: "16:00", note: "", photo: null, by: "ume", at: at("2027-01-11T09:00:00+09:00") }]; } }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1800); await h.see("The group leaves"); return `1:30 PM in Tokyo: ${await lines(h, /The group leaves/)}`; }, mark: ["The group leaves"] },
  { id: "world-n17", opts: { world: "tirth", tz: "America/New_York", locale: "en-US", now: at("2027-01-10T08:30:00-05:00"), patch: plan("2027-01-10", dc) }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1200); await h.tap(/Lincoln Memorial/, 1).catch(() => h.tap(/Lincoln Memorial/)); await h.tap("Edit time and note"); if (!(await page.locator('[aria-label="Miles"]').count())) await h.tap(/^More/); await h.type('[aria-label="Travel, minutes"]', "10"); await h.type('[aria-label="Miles"]', "2"); await h.tap("Save changes"); await h.wait(900); await h.see("1.9 mi"); return `typed 2 miles, the plan says ${await lines(h, /\bmi\b/)}`; }, mark: ["1.9 mi@@0", "1.9 mi@@1"] },
  { id: "world-n18", opts: { world: "tirth", tz: "Europe/Berlin", locale: "en-US" }, hash: "#trip-tirth",
    steps: async (page, h) => { await h.wait(1500); await h.see(" mi"); return `phone in Berlin, English (US): ${await lines(h, /\d mi\b/)}`; }, mark: [" mi@@0", " mi@@1", " mi@@2"] },
  { id: "world-n19", opts: { world: "names" }, hash: "#trip-names",
    steps: async (page, h) => { await h.wait(1000); await h.see("東京スカイツリー"); return await page.evaluate(() => `page language "${document.documentElement.lang}"; other parts marked with a language: ${document.body.querySelectorAll("[lang]").length}`); }, mark: ["東京スカイツリー@@0", "متحف@@0"] },
  { id: "world-n21", opts: { world: "first", tz: "Asia/Phnom_Penh", locale: "km-KH", patch: (seed) => { seed["orbit.intro.v1"] = "1"; seed["orbit.v1.introSeen"] = 1; } }, hash: "",
    steps: async (page, h) => { await h.wait(1500); await h.see("You owe"); return await line(h, /You owe/); }, mark: ["You owe"] },
];
