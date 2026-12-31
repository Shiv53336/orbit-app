// Product Designer: what the ready-made pictures don't show
const DB = "orbit.v1.db", trip = (s, id) => s[DB].trips[id];
const times = (id, day, t, more) => (s) => { const d = trip(s, id).days[day].stops; t.forEach((x, i) => d[i] && (d[i].time = x)); more?.(trip(s, id), d, s); };
const meet = (t) => { t.meetingPoints = [{ id: "mp1", day: 2, name: "Ghat gate 2", coords: { lat: 26.4875, lng: 74.5561 }, leavesAt: "11:05", by: "ume", at: Date.parse("2026-12-29T08:00:00+05:30") }]; };
// Home, Plan and Notifications of one moment, with the address behind every button
const three = (id) => async (h) => {
  await h.shot("home"); h.data("home", { links: await h.links(), items: await h.items() });
  await h.tap("Open today's plan"); await h.wait(900); await h.shot("plan"); h.data("plan", { links: await h.links(), items: await h.items() });
  await h.tap("Back to Home"); await h.wait(700); await h.tap("Notifications"); await h.wait(600); await h.shot("notif"); h.data("notif", { links: await h.links(), items: await h.items() });
};
const lunch = async (h) => {
  await h.tap("Add expense"); await h.type("#ex-amount", "800"); await h.type('input[placeholder="What was it for?"]', "Lunch for my family");
  await h.shot("1"); h.data("sheet", await h.items()); await h.scroll(420); await h.shot("2"); h.data("sheet2", await h.items());
};
export const EXTRA = [
  { id: "product-nav-now", world: "desert", hash: "#orbits", go: three() },
  { id: "product-nav-last", world: "desert", hash: "#orbits", seed: times("desert", 1, ["05:30", "06:15", "07:30", "08:30", "10:00"]), go: three() },
  { id: "product-nav-nopin", world: "desert", hash: "#orbits", seed: times("desert", 1, [], (t, d) => { d[2].coords = null; }), go: three() },
  { id: "product-nav-meet", world: "desert", hash: "#orbits", seed: times("desert", 1, [], (t) => meet(t)), go: three() },
  { id: "product-ticket-big", world: "desert", hash: "#orbits", z: 1.3, go: async (h) => { await h.shot("home"); h.data("home", await h.items()); await h.tap("Open today's plan"); await h.wait(900); await h.shot("plan"); h.data("plan", await h.items()); } },
  { id: "product-ticket-huge", world: "desert", hash: "#orbits", z: 2, go: async (h) => { await h.shot("home"); await h.scroll(420); await h.shot("home2"); await h.tap("Open today's plan"); await h.wait(900); await h.shot("plan"); h.data("plan", await h.items()); } },
  { id: "product-lunch", world: "client", hash: "#trip-varan-expenses", go: async (h) => {
    await lunch(h); await h.tap("^Add ₹800", 0, true); await h.wait(900); await h.shot("3"); h.data("list", await h.items());
    await h.tap("Balances"); await h.wait(600); await h.shot("4"); h.data("balances", await h.items()); await h.scroll(420); await h.shot("5"); h.data("balances2", await h.items()); } },
  { id: "product-lunch-three", world: "client", hash: "#trip-varan-expenses", go: async (h) => {
    await h.tap("Add expense"); await h.type("#ex-amount", "900"); await h.type('input[placeholder="What was it for?"]', "Tea for three");
    // the names in the list of who shares it, not the ones under Paid by
    await h.eval(() => { const b = [...document.querySelectorAll("[role=checkbox]")]; b.filter((e) => /Rahul Patil|Anjali Iyer/.test(e.getAttribute("aria-label") || e.textContent)).slice(0, 2).forEach((e) => e.click()); });
    await h.wait(500); await h.shot("1"); h.data("sheet", await h.items()); await h.tap("^Add ₹900", 0, true); await h.wait(900); await h.shot("2"); h.data("list", await h.items()); } },
  { id: "product-ended", world: "past", hash: "#orbits", go: async (h) => {
    await h.shot("1"); h.data("open", await h.items()); await h.tap("Make the trip video"); await h.wait(2500); await h.shot("2"); await h.eval(() => history.back()); await h.wait(1200); await h.shot("3"); h.data("after", await h.items()); } },
  { id: "product-ended-settled", world: "past", hash: "#orbits", seed: (s) => { const i = s[DB].items.kyoto; i.expenses = {}; i.payments = {}; }, go: async (h) => { await h.shot(); h.data("words", await h.items()); } },
  { id: "product-ended-small", world: "past", hash: "#orbits", w: 320, h: 600, z: 1.3, go: async (h) => { await h.shot("1"); await h.scroll(300); await h.shot("2"); } },
  { id: "product-new", world: "first", settle: 5500, go: async (h) => {
    await h.shot("1"); await h.tap("Get started"); await h.wait(1500); await h.shot("2"); await h.tap("Continue with Google"); await h.wait(500); await h.shot("3");
    await h.type("[role=dialog] input", "Nina"); await h.eval(() => 0); await h.tap("^Continue$", 0, true); await h.wait(900); await h.shot("4");
    await h.tap("Continue to Orbit"); await h.wait(1500); await h.shot("5"); await h.tap("Bali"); await h.tap("Start this trip"); for (let i = 0; i < 3; i++) await h.wait(400); await h.shot("6");
    await h.tap("Next: dates"); for (let i = 0; i < 4; i++) await h.wait(400); await h.shot("7"); await h.tap("Next: sights"); for (let i = 0; i < 3; i++) await h.wait(400); await h.shot("8");
    await h.tap("Create trip"); for (let i = 0; i < 4; i++) await h.wait(400); await h.shot("9"); await h.tap("Open the plan"); await h.wait(1500); await h.shot("10"); h.data("plan", await h.items()); } },
  { id: "product-agency", world: "agency", hash: "#orbits", go: async (h) => { 
    await h.shot("1"); await h.tap("New client trip"); await h.wait(600); await h.shot("2"); await h.tap("Start from blank"); await h.type("textarea", "Hampi weekend"); await h.shot("3");
    await h.tap("Next: dates"); await h.wait(500); await h.shot("4"); await h.tap("Next: travellers"); await h.wait(400); await h.shot("5");
    await h.tap("Thursday, December 31, 2026"); await h.tap("Next: travellers"); await h.wait(400); await h.wait(400); await h.shot("6");
    await h.tap("Create trip"); for (let i = 0; i < 5; i++) await h.wait(500); await h.shot("7"); h.data("made", await h.items());
    await h.tap("Open trip"); for (let i = 0; i < 4; i++) await h.wait(500); await h.shot("8"); h.data("manage", await h.items()); } },
];
