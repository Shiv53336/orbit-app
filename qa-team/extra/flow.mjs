// Whole trips from start to end, one after the other as a person would. Made-up people and places only.
const S = 'input[aria-label="Search for a place"]', DB = "orbit.v1.db";
/** Every step gets a picture and its words. A step that can't be done is written down and the walk goes on */
const walk = (steps) => async (h) => { const log = []; let n = 0; for (const [name, ...acts] of steps) { n++; const r = { n, name }; log.push(r); try { for (const a of acts) { if (typeof a === "number") await h.wait(a); else if (typeof a === "function") r.said = (await a(h)) ?? r.said; else if (Array.isArray(a)) await h.type(a[0], a[1]); else if (a.startsWith("?")) await h.tap(a.slice(1), 0, true).catch((e) => { r.skipped = a; }); else if (a.startsWith("~")) await h.tap(a.slice(1), 0, true); else await h.tap(a); } } catch (e) { r.fail = String(e.message).slice(0, 700); }
  await h.wait(500); const id = String(n).padStart(2, "0") + "-" + name.replace(/\W+/g, "-"); await h.shot(id); r.text = await h.eval(() => { const d = [...document.querySelectorAll("[role=dialog]")].pop(); return (d ?? document.body).innerText.replace(/\n+/g, " | ").slice(0, 1500); }); r.db = undefined; h.data("log", log); }
  h.data("errs", h.errs ?? []); };
const db = async (h) => { const v = await h.eval(() => localStorage.getItem("orbit.v1.db")); return v ? Object.values(JSON.parse(v).trips).map((t) => ({ name: t.name, start: t.startDate, dest: t.destinations?.map((d) => [d.name, d.coords]), days: t.days.map((d) => [d.title, d.stops.map((s) => [s.time, s.place, s.coords ? 1 : 0])]) })) : null; };
const down = (px) => async (h) => { await h.scroll(px); await h.wait(300); };
const pick = (n) => async (h) => h.eval((n) => { const c = [...document.querySelectorAll(".nt-cards button, .nt-cards [role=checkbox], .nt-cards label")]; c.slice(0, n).forEach((e) => e.click()); return c.length + " offered: " + c.slice(0, 8).map((e) => e.innerText.replace(/\n+/g, ", ")).join(" | "); }, n);
const tickWho = (re) => async (h) => h.eval((re) => { const b = [...document.querySelectorAll("[role=checkbox]")].filter((e) => new RegExp(re).test(e.getAttribute("aria-label") || e.textContent)); b.slice(0, 2).forEach((e) => e.click()); return b.length; }, re);
const FOR = 'input[placeholder="What was it for?"]';
const started = (days) => (s) => { const d = new Date(Date.parse("2026-12-29T00:00:00Z") - days * 864e5).toISOString().slice(0, 10); Object.values(s[DB].trips)[0].startDate = d; };
const newTrip = [
  ["home"], ["type-jaipur", "Bali", "Start this trip", 1300, "Remove Bali", [S, "Jaipur"], 3000], ["add-jaipur", "~Add$", 900], ["type-pushkar", [S, "Pushkar"], 3000], ["add-pushkar", "~Add$", 900],
  ["dates", "Next: dates", 1500], ["pick-dates", "December 2026", 900, "~^(Today, )?Tuesday, December 29, 2026", 500, "~^Thursday, December 31, 2026", 700], ["sights", "Next: sights", 7000], ["tick-sights", pick(4), 900], ["create", "Create trip", 6000, db], ["plan", "Open the plan", 3500], ["plan-2", "?^Not now", 700, "?^Skip", 700, down(500)],
  ["tick-a-stop", "~^Mark .* done$", 1300], ["add-stop", "~^Add a stop", 900], ["add-stop-typed", ['[role=dialog] input, input', "Chai at the ghat"], 2500], ["add-stop-saved", "?^(Use|Add) .*Chai", 1500], ["plan-3", "?^(Back|Close)$", 1300],
  ["todo", "~^To-do", 900], ["todo-add", "~first one|^Add a booking|^Add to", 700], ["expenses", "?^(Close|Back)$", 700, "~^Expenses", 900], ["expense-sheet", "~^Add expense|first expense|^Add an expense", 900], ["expense-typed", ["#ex-amount", "450"], [FOR, "Entry tickets"], 500], ["expense-saved", "~^Add .?450", 1300],
  ["photos", "?^Close$", 700, "~^Photos", 1200], ["vault", "~^Vault", 1200], ["info", "~^Plan$", 900, "Trip menu", 800], ["invite", "Invite", 1200], ["home-again", "?^Close the invite", 900, "?^(Close|Back)$", 900, "?^(Close|Back)$", 900, "Back to Home", 1800, db],
];
const day = [
  ["home", 600], ["open-plan", "Open today's plan", 1800], ["tick-lake", "Mark Pushkar Lake done", 1300], ["undo", "Undo", 1300], ["tick-two", "Mark Leave Jaipur done", 900, "Mark Ajmer, tea stop done", 1500], ["late", "Running late?", 700, "30 min", 700], ["late-moved", "?^(Move|Shift|Push|Apply|Yes)", 1300], ["stop", "?^(Close|Cancel|Not now)$", 600, "~Pushkar Lake.*steps", 1200], ["map", "?^(Close|Back)$", 900, "Map", 5000], ["notes", "Notes", 1200], ["todo", "~^To-do", 1200], ["book", "?^Mark booked", 1500], ["photos", "~^Photos", 1200],
  ["expenses", "~^Expenses", 1200], ["add", "Add expense", 900], ["typed", ["#ex-amount", "800"], [FOR, "Dinner"], 400], ["saved", "~^Add ₹800", 1300], ["balances", "Balances", 900], ["received", "~^Mark received", 1300], ["received-2", "?^(Yes|Mark|Confirm|Record).*(received|paid)?", 1300], ["paid", "?^Mark paid", 1300], ["paid-2", "?^(Yes|Mark|Confirm|Record)", 1300], ["settle", "?^(Close|Cancel)$", 700, "~^Settle up|^See receipt", 5000], ["vault", "~^Close$", 1000, "~^Vault", 1300], ["home-after", "Back to Home", 1800],
];
const paidUp = async (h) => { let k = 0; for (; k < 8; k++) { try { await h.tap("^Mark (received|paid)", 0, true); await h.wait(900); await h.tap("^(Yes|Mark as|Confirm|Record|Mark received|Mark paid)", 0, true).catch(() => {}); await h.wait(900); } catch { break; } } return k + " times"; };
const agency = [
  ["home", 700], ["new", "New client trip", 700, "Start from blank", 700], ["typed", ["textarea", "Hampi weekend"], 2500], ["dates", "Next: dates", 1500, "~^Thursday, December 31, 2026", 700], ["who", "Next: travellers", 1600, ["textarea", "Ravi Rao, Sita Rao, Kiran Shah"], 700], ["made", "Create trip", 6000, db], ["trip", "Open trip", 3500], ["plan", "~^(See|View|Open).*(plan|traveller)|^Plan$", 2500], ["home-2", "?^Back", 1300, "?^Back to Home", 1300],
];
const client = [
  ["plan", 1500], ["plan-2", down(500)], ["expenses", "~^Expenses", 1200], ["tea", "Add expense", 900, ["#ex-amount", "900"], [FOR, "Tea"], 400], ["tea-who", tickWho("Rahul Patil|Anjali Iyer"), 500], ["tea-saved", "~^Add ₹900", 1500], ["balances", "Balances", 1000], ["bill", "~^Settle up|^See receipt", 5000], ["paid-up", "~^Close$", 900, paidUp], ["paid-up-2", down(400)], ["todo", "~^To-do", 1200], ["photos", "~^Photos", 1200], ["vault", "~^Vault", 1200], ["home", "Back to Home", 1800],
];
const end = [
  ["home", 800], ["home-2", down(350)], ["settle-up", "~^Settle up", 1800], ["bill", "?^Printing", 2500], ["balances", "?^Close$", 900, "?^Balances", 1000], ["paid-up", paidUp, 900], ["home-after", "Back to Home", 1800, down(300)], ["video", "?^Make the trip video", 4500], ["home-video", "?^(Close|Back)", 1500, "?^(Close|Back)", 1200], ["past-trip", "~^Kyoto in winter", 2200], ["past-photos", "~^Photos", 1200], ["past-home", "?^Back to Home", 1500],
];
export const EXTRA = [
  { id: "flow-new", world: "fresh", hash: "#orbits", go: walk(newTrip) },
  { id: "flow-new-dark", world: "fresh", hash: "#orbits", dark: true, w: 412, h: 892, go: walk(newTrip) },
  { id: "flow-day", world: "desert", hash: "#orbits", go: walk(day) },
  { id: "flow-day-320", world: "desert", hash: "#orbits", w: 320, h: 600, z: 1.3, go: walk(day) },
  { id: "flow-agency", world: "agency", hash: "#orbits", go: walk(agency) },
  { id: "flow-client", world: "client", hash: "#trip-varan", go: walk(client) },
  { id: "flow-end", world: "past", hash: "#orbits", go: walk(end) },
  // The last day of a trip, the day after it, and the same for a trip with an agency
  { id: "flow-lastday", world: "desert", hash: "#orbits", seed: started(4), go: walk([["home", 800], ["plan", "~^Open (today's plan|Desert week)", 2000], ["plan-2", down(600)], ["expenses", "~^Expenses", 1200]]) },
  { id: "flow-dayafter", world: "desert", hash: "#orbits", seed: started(5), go: walk([["home", 800], ["home-2", down(400)], ["settle", "~^Settle up", 4500], ["trip", "?^Close$", 900, "?^Plan$", 1500]]) },
  { id: "flow-client-after", world: "client", hash: "#orbits", seed: started(3), go: walk([["home", 800], ["home-2", down(400)], ["settle", "?^Settle up", 4500], ["trip", "?^Close$", 900, "?^Plan$", 1500]]) },
];
