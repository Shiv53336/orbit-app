// Round three: plan pictures that did not show their fault, taken again; plus replays for new finds. See /home/claude/orbit-run/qa/repro.mjs
const at = (s) => Date.parse(s);
let n = 0;
const st = (time, place, c, x = {}) => ({ id: `q${++n}`, time, place, note: "", coords: c ? { lat: c[0], lng: c[1] } : null, done: false, ...x });
const day = (title, stops, stay = "") => ({ title, stay, stops });
/** Another plan in the four-person trip; its tickets and photos go. */
const plan = (startDate, days, more = {}) => (seed) => {
  const db = seed["orbit.v1.db"], t = db.trips.tirth;
  Object.assign(t, { name: "Test trip", startDate, days, destinations: [], theme: "orbit" }, more);
  Object.assign(db.items.tirth, { photos: {}, docs: {}, bookings: {} });
};
const T = "#trip-tirth";
const KM = "input[aria-label='Kilometres']";
/** A stop's edit page with More open */
const edit = async (page, h, re) => { await h.tap(re); await h.tap("Edit time and note"); await h.wait(500); if (!(await page.locator("#stop-place").count())) await h.tap("Name, place on the map"); await h.wait(400); };

const HYD = [17.385, 78.4867], BAD = [11.75, 75.5], SRI = [16.074, 78.868], SAK = [16.09, 78.89];
const roadDay = (mannanur) => [
  st("04:00", "Leave Hyderabad", HYD, { chips: [{ text: "🚗 Car", tone: "sky" }] }), st("06:45", "Mannanur checkpost", mannanur), st("09:15", "Srisailam parking", SRI), st("09:30", "Mallikarjuna Swamy darshan", [16.0745, 78.8686]),
  st("12:15", "Sakshi Ganapati darshan", SAK), st("12:45", "Lunch", SRI, { chips: [{ text: "🚗 Car", tone: "sky" }] }), st("13:30", "Leave for Mahanandi"), st("17:30", "Mahanandi check-in"), st("18:30", "Mahanandeeswara darshan"), st("20:00", "Dinner, rest")];
const SAT = "2027-01-23", TODAY = "2026-12-29";
const later = [day("Rest", [st("10:00", "Beach")])];
const smallOf = (page, d) => page.evaluate((d) => document.querySelector(`[data-day="${d}"] small`)?.innerText, d);

/** The words on a day's card, clear of the bar at the top */
const dayWords = async (page, h, d) => { await h.see(`css:[data-day="${d}"] small`); await h.wait(300); return smallOf(page, d); };
const MUSEUM = [day("Museum day", [st("09:00", "Charminar", null, { note: "Meet Imran at the east gate, tickets are paid" }), st("11:00", "Salar Jung Museum", null, { closesAt: "12:00" }), st("14:00", "Lunch")]), ...later];

export default [
  { id: "plan-0", opts: { patch: plan(SAT, [day("Hyderabad to Mahanandi", roadDay(BAD)), ...later]) }, hash: T,
    steps: async (page, h) => { await h.tap("Show only Day 1"); await h.wait(4000); return `with one wrong pin the day says: ${await dayWords(page, h, 1)}. Hyderabad to Srisailam alone is about 200 km`; }, mark: ['css:[data-day="1"] small@@0', "Check pin@@0", "Check pin@@1"] },
  { id: "plan-1", opts: { patch: plan(SAT, [day("Srisailam to Mahanandi", roadDay(null).slice(2)), ...later]) }, hash: T,
    steps: async (page, h) => { await h.tap("Show only Day 1"); await h.wait(4000); return `day says: ${await dayWords(page, h, 1)}; 4 of its 8 stops have no pin and the drive to Mahanandi (about 115 km) is not counted`; }, mark: ['css:[data-day="1"] small@@0'] },
  { id: "plan-4", opts: { patch: plan(SAT, [day("Hyderabad to Mahanandi", roadDay(BAD)), ...later]) }, hash: T,
    steps: async (page, h) => { await h.tap("Show only Day 1"); await h.wait(1500); return `only Mannanur's pin is wrong; card: ${await dayWords(page, h, 1)}`; }, mark: ['css:[data-day="1"] small b@@0', "Check pin@@0", "Check pin@@1"] },
  { id: "plan-9", hash: T, steps: async (page, h) => { await h.tap("Show only Day 3"); await dayWords(page, h, 3); return "stay saved for the day: " + (await h.db()).trips.tirth.days[2].stay + "; on the card: " + (await page.evaluate(() => document.querySelector('[data-day="3"] .pl-dh').innerText.replace(/\n/g, " / "))); }, mark: ['css:[data-day="3"] .pl-dh@@0'] },
  { id: "plan-16", hash: T, steps: async (page, h) => { await h.see('css:[data-day="8"] h3'); return page.evaluate(() => { const e = document.querySelector('[data-day="8"] h3'); return `${Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))} lines: ${e.innerText}`; }); }, mark: ['css:[data-day="8"] h3@@0'] },
  { id: "plan-30", opts: { patch: (seed) => { const db = seed["orbit.v1.db"]; Object.values(db.items.tirth.docs).find((d) => d.id === "d1").stopId = db.trips.tirth.days[1].stops[2].id; } }, hash: T,
    steps: async (page, h) => { await edit(page, h, /^10:00 AM.*Kadapa/); const had = await page.evaluate(() => !!document.querySelector('[aria-label="Unlink Tirumala darshan ticket"]')); await h.type("#stop-place", "Kadapa tea"); await h.tap("Unlink Tirumala darshan ticket"); await h.wait(500); await h.tap("Back"); await h.tap("Discard"); await h.wait(900); await edit(page, h, /^10:00 AM.*Kadapa/); await h.see("Tickets for this stop"); return `ticket there at first: ${had}; after Unlink, Back and Discard the ticket's stop is: ${JSON.stringify((await h.db()).items.tirth.docs.d1.stopId)}, and the name is back to: ${await page.locator("#stop-place").inputValue()}`; }, mark: ["Tickets for this stop", "css:select[aria-label='Attach a ticket from the Vault']@@0"] },
  { id: "plan-67", opts: { w: 360, h: 780, patch: (seed) => { seed["orbit.v1.db"].trips.tirth.destinations = [{ id: "x1", name: "Thiruvananthapuram", coords: { lat: 8.48, lng: 76.94 }, fromDay: 1, toDay: 5 }, { id: "x2", name: "Visakhapatnam", coords: { lat: 17.69, lng: 83.22 }, fromDay: 6, toDay: 9 }]; } }, hash: T,
    steps: async (page, h) => { await h.tap("Trip info for"); await h.wait(500); await h.tap(/^Places /); await h.wait(600); await h.see("css:h4.nt-h + ol .nt-grow b"); return "360 px phone, normal text"; }, mark: ["css:h4.nt-h + ol .nt-grow b@@0", "css:h4.nt-h + ol .nt-grow b@@1"] },
  { id: "plan-81", hash: T, steps: async (page, h) => { const open = async () => { await h.tap(/^10:00 AM.*Kadapa/); await h.tap("More for this stop"); await h.tap("Move to another day"); }; await open(); await page.keyboard.press("Escape"); await h.wait(700); const left = await page.evaluate(() => document.querySelectorAll("[role=dialog]").length); await open(); return `this sheet has no way back to the stop; sheets still open after one Back from it: ${left}`; }, mark: ["css:[role=dialog] .pl-sht@@0"] },
  { id: "plan-n1", hash: T, steps: async (page) => "at the tea stop in Kadapa; ticket: " + (await page.evaluate(() => document.querySelector("[data-plan-ticket] .pl-tk-body").innerText.replace(/\n/g, " / "))), mark: ["css:[data-plan-ticket] .pp-note@@0"] },
  { id: "plan-n2", hash: T, steps: async (page, h) => { await h.tap("Running late?"); await h.wait(500); await h.see("You reach"); return page.evaluate(() => { const l = [...document.querySelectorAll("ul[aria-label='New times'] li")].map((e) => e.innerText.replace(/\n/g, " ")); return l.slice(-2).join(" / ") + " / " + [...document.querySelectorAll("[role=dialog] p")].map((p) => p.innerText).find((t) => t.includes("You reach")); }); }, mark: ["You reach", "css:ul[aria-label='New times'] li@@4"] },
  { id: "plan-n15", hash: T, steps: async (page, h) => { await h.tap("Running late?"); await h.wait(500); return "choices: " + (await page.evaluate(() => [...document.querySelectorAll(".pl-lc button")].map((b) => b.innerText).join(", "))); }, mark: ["css:.pl-lc@@0"] },
  { id: "plan-n16", opts: { now: at("2026-12-29T08:30:00+05:30"), patch: plan(TODAY, MUSEUM) }, hash: T,
    steps: async (page, h) => { await h.tap("Running late?"); await h.tap("1 hour"); await h.wait(500); return page.evaluate(() => [...document.querySelectorAll("[role=dialog] p")].map((p) => p.innerText).find((t) => t.includes("gets tight")) + " / " + document.querySelectorAll("ul[aria-label='New times'] li")[1].innerText.replace(/\n/g, " ")); }, mark: ["gets tight", "css:ul[aria-label='New times'] li@@1"] },
  { id: "plan-n17", opts: { now: at("2026-12-29T08:30:00+05:30"), patch: plan(TODAY, MUSEUM) }, hash: T,
    steps: async (page, h) => { await h.tap("Running late?"); await h.tap("1 hour"); await h.tap(/^Skip it: Skip Charminar/); await h.tap("Update today's plan"); await h.wait(6500); await dayWords(page, h, 1); return `times now: ${(await h.db()).trips.tirth.days[0].stops.map((s) => s.time + " " + s.place).join(", ")} (as first planned); card: ${await page.evaluate(() => document.querySelector('[data-day="1"] .pl-dx em').innerText)}`; }, mark: ['css:[data-day="1"] .pl-dx em@@0', 'css:[data-day="1"] ol .pl-tm@@0', 'css:[data-day="1"] ol .pl-tm@@1'] },
  { id: "plan-n18", opts: { w: 360, h: 780, z: 1.3, patch: plan(SAT, [day("Kerala", [st("09:00", "Thiruvananthapuram Central"), st("11:00", "Museum"), st("13:00", "Lunch")]), ...later]) }, hash: T,
    steps: async (page, h) => { await h.tap("More for Day 1").catch(async () => { await h.tap("Show only Day 1"); await h.tap("More for Day 1"); }); await h.tap("Move several stops"); await h.wait(500); return page.evaluate(() => { const e = document.querySelector("[role=listitem] .line-clamp-2"); return `${e.innerText}: room ${e.clientWidth} px, needs ${e.scrollWidth} px`; }); }, mark: ["css:[role=listitem] .line-clamp-2@@0"] },
];
