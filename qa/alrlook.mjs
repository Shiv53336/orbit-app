// Notifications and joining as a whole: states x phones x text sizes x themes, pictures and measured faults. In the stand-in build. node qa/alrlook.mjs <before|after> <0..3>
import { serve, launch, phone, audit, out, b64 } from "./lib.mjs"; import { phonePart } from "./repro/alrfix.mjs"; import { goa, asked, allIn, approve, agency, newHere, LINK, REAL } from "./repro/jonfix.mjs";
const NOW = Date.parse("2026-12-29T10:30:00+05:30"), H = 3600e3;
const DB = (s) => s["orbit.v1.db"], T = (s, id = "tirth") => DB(s).trips[id], I = (s, id = "tirth") => DB(s).items[id];
const photo = (i, m, day, at) => ({ id: "x" + i, tripId: "tirth", day, stopId: null, uploaderMemberId: m, uploaderUid: "u" + m.slice(1), takenAt: at, gps: null, caption: "", favBy: [], uploadedAt: at, fileName: `IMG_${i}.jpg`, originalBytes: 3e6, storedBytes: 4e5, width: 1200, height: 800, compressed: true, blobKey: "ph/tirth/" + i, thumbKey: "ph/tirth/" + i });
const by = (l) => Object.fromEntries(l.map((x) => [x.id, x]));
/** One of everything that Notifications can say */
const full = (s) => { const t = T(s), i = I(s), x = (k, at, o) => ({ id: k, tripId: "tirth", at, by: "u1", ...o }); t.joinPolicy = "approval"; s["orbit.v1.prefs"].notifSeenAt = NOW - 3 * H;
  t.joinRequests = [{ userId: "ur", name: "Ravi Shah", email: "ravi@example.com", requestedAt: NOW - 20 * 60e3 }];
  const st = t.days[1].stops[2]; t.planLog = [x("p1", NOW - 40 * 60e3, { what: "added", stop: "zz", place: "Marina Beach", day: 6 }), x("p2", NOW - 30 * H, { by: "u2", what: "time", stop: st.id, place: st.place, day: 2, time: "15:30" })];
  t.updates = [{ id: "up", kind: "meeting", text: "Meet at the east gate, by the flower stalls.", by: "u2", at: NOW - 2 * H }]; t.lastShift = { by: "u2", day: 2, minutes: 45, total: 45, stops: 1, at: NOW - 5 * H };
  i.bookings = { u: { id: "u", tripId: "tirth", title: "Tirupati room", tag: "Urgent", category: "Hotels & Stays", stopId: t.days[1].stops.at(-1).id, booked: false, status: "open", docId: null, createdAt: NOW - 26 * H, createdBy: "u1" } };
  i.expenses = by([["Dinner at Madurai", 1200, 1], ["Tolls to Hosur", 640, 30]].map(([title, a, h], k) => ({ id: "e" + k, tripId: "tirth", title, amountPaise: a * 100, currency: "INR", category: "Food", paidBy: "m1", splitAmong: ["m0", "m1", "m2", "m3"], splitMode: "equal", day: 1, createdAt: NOW - h * H, createdBy: "u1" })));
  i.payments = by([{ id: "p9", tripId: "tirth", from: "m2", to: "m0", amountPaise: 64000, currency: "INR", createdAt: NOW - 50 * H, createdBy: "u2" }]);
  i.docs = by(Array.from({ length: 5 }, (_, k) => ({ id: "d" + k, tripId: "tirth", title: "Train ticket " + (k + 1), category: "Tickets & Darshan", stopId: null, day: null, code: "", details: "", file: null, visibility: "shared", createdAt: NOW - 27 * H + k, createdBy: "u1" })));
  i.photos = by([...Array.from({ length: 6 }, (_, k) => photo(k, "m2", 1 + (k % 2), NOW - 28 * H + k)), photo(9, "m2", 2, NOW - H)]); };
const none = (s) => Object.assign(I(s), { photos: {}, bookings: {}, docs: {}, expenses: {}, payments: {} });
const bell = async (h) => h.tap("^Notifications");
const noSignal = async (h, page) => { await page.addInitScript(() => { window.__noSignal = true; }); await page.reload(); await page.waitForTimeout(1300); };
const wait = async (h) => h.tap("^ ?Waiting to join");
const set = (page, src) => page.evaluate((src) => { const db = JSON.parse(localStorage.getItem("orbit.v1.db")); new Function("db", src)(db); localStorage.setItem("orbit.v1.db", JSON.stringify(db)); window.dispatchEvent(new StorageEvent("storage", { key: "orbit.v1.db" })); }, src);
const signedOut = (more) => (s) => { more(s); delete s["orbit.v1.session"]; };
const type = async (page, v) => { await page.locator("[role=dialog] input").last().fill(v); await page.waitForTimeout(300); };
const STATES = [
  ["a-bell", { patch: full, push: "granted" }, bell, 4], ["b-turn-on", { patch: full, push: "prompt" }, bell, 1], ["c-quiet", { patch: none, push: "prompt" }, bell, 1], ["c-quiet-on", { patch: none, push: "granted" }, bell, 1], ["d-off", { patch: none, push: "denied" }, bell, 1],
  ["e-plan-card", { patch: none, push: "prompt", hash: "#trip-tirth" }, null, 1],
  ["j-join", { patch: goa(allIn), hash: LINK }, null, 2], ["j-names", { patch: goa(), hash: LINK }, null, 2], ["j-ask", { patch: goa(approve), hash: LINK }, null, 1], ["j-agency", { patch: goa(agency), hash: LINK }, null, 1], ["j-missing", { hash: "#join-ORB-NOPE22" }, null, 1], ["j-nosignal", { patch: goa(allIn), hash: LINK }, noSignal, 1],
  ["k-profile", { patch: goa((s, t) => { allIn(s, t); newHere(s); }), hash: LINK }, null, 2], ["k-alone", { patch: newHere }, null, 2], ["k-nosignal", { patch: goa((s) => newHere(s)), hash: LINK }, noSignal, 2],
  ["l-waiting", { patch: goa(asked) }, wait, 2], ["l-withdraw", { patch: goa(asked) }, async (h, page) => { await wait(h); await h.tap("Withdraw request"); }, 1],
  ["l-in", { patch: goa(asked) }, async (h, page) => { await wait(h); await page.waitForTimeout(500); await set(page, 'const t=db.trips.goa;t.joinRequests=[];t.memberUserIds.push("ume");t.members.push({id:"g9",name:"Asha Rao",color:"indigo",userId:"ume",role:"member"})'); }, 1],
  ["l-no", { patch: goa(asked) }, async (h, page) => { await wait(h); await page.waitForTimeout(500); await set(page, "db.trips.goa.joinRequests=[]"); }, 1],
  ["m-code", {}, async (h) => h.tap("Join with code"), 1], ["m-code-full", {}, async (h, page) => { await h.tap("Join with code"); await type(page, REAL); }, 1], ["m-code-wrong", {}, async (h, page) => { await h.tap("Join with code"); await type(page, "hello please join my trip"); await h.tap("^ ?Join trip$"); }, 1],
  ["m-sheet", { patch: goa() }, async (h, page) => { await h.tap("Join with code"); await type(page, REAL); await h.tap("^ ?Join trip$"); }, 1],
  ["n-signin", { patch: signedOut(goa(approve)), hash: LINK }, null, 2], ["n-code", { patch: signedOut(() => {}) }, async (h, page) => { await h.tap("invite code"); await type(page, REAL); }, 1],
];
const [tag, part] = process.argv.slice(2), br = await launch(), res = [], S = {};
const q = []; for (const [w, h, z] of [[360, 640, 1], [360, 780, 1.3], [360, 780, 2], [412, 892, 1]]) for (const dark of [false, true]) for (const st of STATES) q.push({ w, h, z, dark, st });
const mine = q.filter((_, i) => i % 4 === +part);
await Promise.all([0, 1, 2, 3].map(async () => { while (mine.length) { const j = mine.shift(), [name, o, go, max] = j.st, id = `${j.w}-${j.z}-${j.dark ? "dark" : "light"}`; let p;
  try { const s = await (S[j.z] ??= serve(j.z)); p = await phone(br, s.url, { world: "tirth", patch: o.patch, w: j.w, h: j.h, z: j.z, dark: j.dark, dpr: 1.25 }); const { page } = p; await page.route(/photon|wikipedia|osrm/, (r) => r.abort()); await p.fresh(o.hash ?? "#orbits"); await page.waitForTimeout(500);
    const h = { wait: (ms) => page.waitForTimeout(ms), tap: async (s) => { const ok = await page.evaluate((s) => { const x = new RegExp(s, "i"); const d = [...document.querySelectorAll("[role=dialog]")].pop() ?? document; const e = [...d.querySelectorAll("button,[role=switch]")].find((e) => x.test((e.getAttribute("aria-label") || "") + " " + e.innerText.replace(/\s+/g, " "))); if (!e) return false; e.scrollIntoView({ block: "center" }); e.click(); return true; }, s); if (!ok) throw new Error("nothing to tap: " + s); await page.waitForTimeout(700); } };
    if (o.push) await phonePart(page, h, { ask: o.push }); if (go) await go(h, page); await page.waitForTimeout(700);
    const issues = []; await page.evaluate(() => { const root = [...document.querySelectorAll("[role=dialog]")].pop() ?? document.body; const l = [root, ...root.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 6 && e.clientHeight > 150); l[0]?.setAttribute("data-qa-s", ""); if (l[0]) l[0].scrollTop = 0; });
    for (let n = 0; n < max; n++) { if (n && !(await page.evaluate(() => { const e = document.querySelector("[data-qa-s]"); if (!e) return false; const b = e.scrollTop; e.scrollTop += e.clientHeight * 0.75; return e.scrollTop > b + 20; }))) break; await page.waitForTimeout(300); issues.push(...(await page.evaluate(audit)).issues.filter((x) => !/covered|tap-blocked/.test(x.k) || !/ by div\.absolute\.inset-0/.test(" " + x.x)).map((x) => ({ s: name, n, ...x }))); b64("P", `${tag}-look-${name}-${id}-${n}`, await page.screenshot({ type: "jpeg", quality: 55 })); }
    res.push({ id: `${name} ${id}`, issues, errs: p.errs }); } catch (e) { res.push({ id: `${name} ${id}`, err: String(e.message).slice(0, 200) }); if (p) b64("P", `${tag}-look-${name}-${id}-ERR`, await p.page.screenshot({ type: "jpeg", quality: 50 }).catch(() => Buffer.from(""))); } await p?.ctx.close().catch(() => {}); } }));
out(`${tag}-alrlook-${part}`, res); for (const r of res) if (r.err) console.log("NO ", r.id, r.err); process.exit(0);
