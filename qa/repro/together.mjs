// The running app has no second phone, so where a bug needs two people the other phone's change is written into the
// stored trip (or the state both phones end up with is seeded, exactly as lib/merge.ts gives it; run/v2-together-a.mjs, -c.mjs).
const T = (s) => s["orbit.v1.db"].trips.tirth, I = (s) => s["orbit.v1.db"].items.tirth;
/** What another phone's change looks like here: the stored trips change and every screen hears of it */
const other = (page, f) => page.evaluate((src) => { const db = JSON.parse(localStorage.getItem("orbit.v1.db")); new Function("db", src)(db); localStorage.setItem("orbit.v1.db", JSON.stringify(db)); window.dispatchEvent(new StorageEvent("storage", { key: "orbit.v1.db" })); }, f);
export default [
  { id: "together-n2", opts: { world: "tirth" }, hash: "#trip-tirth-photos", steps: async (page, h) => {
    // A full phone: every file write is refused, as Android does with no space left
    await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); }; window.qaSaid = ""; new MutationObserver(() => { if (/out of storage/i.test(document.body.innerText)) window.qaSaid = "warned"; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    const jpg = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 640; c.height = 480; const g = c.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(0, 0, 640, 480); return c.toDataURL("image/jpeg").split(",")[1]; });
    await h.tap("Add photos");
    await page.locator("input[type=file]").last().setInputFiles({ name: "beach.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpg, "base64") });
    await h.wait(4000);
    const said = await page.evaluate(() => window.qaSaid || "no warning was shown");
    const db = await h.db(); const p = Object.values(db.items.tirth.photos).find((x) => x.fileName === "beach.jpg");
    // Orbit is closed and opened again
    await page.reload(); await h.wait(1800);
    const kept = p && await page.evaluate((k) => new Promise((r) => { const o = indexedDB.open("orbit-blobs"); o.onsuccess = () => { const q = o.result.transaction("blobs").objectStore("blobs").get(k); q.onsuccess = () => r(!!q.result); q.onerror = () => r(false); }; o.onerror = () => r(false); }), p.blobKey);
    await h.see("css:[aria-label='Photos that need a day']").catch(() => {});
    return `${said}; the photo is listed: ${!!p}; its file is on the phone after a restart: ${kept}`;
  }, mark: "css:[aria-label='Photos that need a day']@@0" },
  { id: "together-n3", opts: { world: "tirth", patch: (s) => { const t = T(s); t.ownerId = "u1"; t.members = t.members.filter((m) => m.userId !== "ume").map((m) => (m.userId === "u1" ? { ...m, role: "owner" } : m)); } }, hash: "#orbits", steps: async (page, h) => {
    const home = (await h.text()).includes("Tirth Yatra");
    await h.go("#trip-tirth"); await h.wait(600);
    return `on Home: ${home}; opened: ${(await h.text()).replace(/\s+/g, " ").slice(0, 200)}`;
  }, mark: "This trip isn't available@@0" },
  { id: "together-n4", opts: { world: "tirth", patch: (s) => { const t = T(s); t.members = t.members.slice(0, 3); const i = I(s), e = Object.values(i.expenses)[0]; i.payments = {}; i.expenses = { e1: { ...e, id: "e1", title: "Dinner", amountPaise: 90000, category: "Food", currency: "INR", paidBy: "m3", splitAmong: ["m0", "m1", "m2"], splitMode: "equal", exactShares: null, shareUnits: null, receipt: null, stopId: null, day: 1 } }; } }, hash: "#trip-tirth-expenses", steps: async (page, h) => {
    await h.tap("Balances"); await h.see("Everything is settled");
    return (await h.text()).replace(/\s+/g, " ").slice(0, 900);
  }, mark: "Everything is settled" },
  { id: "together-n5", opts: { world: "tirth", patch: (s) => { T(s).startDate = "2027-01-20"; T(s).days[0].stops.forEach((x) => (x.done = false)); } }, hash: "#trip-tirth", steps: async (page, h) => {
    const was = (await h.db()).trips.tirth, first = was.days[0].stops[0].place;
    await h.tap("Trip info for"); await h.tap(/^Dates/);
    await h.tap(/January 19, 2027/); await h.tap(/January 28, 2027/); await h.tap("Save dates"); await h.wait(500);
    const now = (await h.db()).trips.tirth, day = now.days.findIndex((d) => d.stops.some((x) => x.place === first));
    await h.go("#orbits"); await h.go("#trip-tirth"); await h.see("css:[data-day='1']");
    return `"${first}" was on 20 January; the trip now starts ${now.startDate} and it is on day ${day + 1}; the last day has ${now.days.at(-1).stops.length} stops`;
  }, mark: "css:[data-day='1']@@0" },
  { id: "together-n6", opts: { world: "agency" }, hash: "#trip-varan-manage", steps: async (page, h, ph) => {
    await ph.ctx.setOffline(true); await h.wait(300);
    await h.tap("Send an update"); await h.type("#up-text", "Bus leaves at 8 AM"); await h.tap(/^Send to \d+ traveller/);
    return `online: ${await page.evaluate(() => navigator.onLine)}; note: ${(await h.text()).match(/Sent to [^\n]*/)?.[0] ?? "none"}`;
  }, mark: "Sent to" },
  { id: "together-n7", opts: { world: "tirth" }, hash: "#trip-tirth", steps: async (page, h, ph) => {
    await ph.ctx.setOffline(true); await h.wait(300);
    await h.tap("Running late?"); await h.tap("Update today's plan");
    return `online: ${await page.evaluate(() => navigator.onLine)}; note: ${(await h.text()).match(/Plan updated for[^\n]*/)?.[0] ?? "none"}`;
  }, mark: "Plan updated for" },
  { id: "together-n14", opts: { world: "tirth" }, hash: "#trip-tirth-todo", steps: async (page, h) => {
    await h.tap("Srirangam / Trichy hotel"); await h.tap("Edit booking");
    await other(page, `const b = db.items.tirth.bookings.b3; b.status = "booked"; b.booked = true;`); // a friend marks it booked
    const friend = (await h.db()).items.tirth.bookings.b3.status;
    await h.type("#bk-title", "Trichy hotel, 2 rooms"); await h.tap("Save"); await h.wait(300);
    const b = (await h.db()).items.tirth.bookings.b3; await h.see("Trichy hotel, 2 rooms");
    return `friend set it to ${friend}; after saving only the name it is ${b.status}, booked: ${b.booked}`;
  }, mark: "css:button[aria-label^='Trichy hotel, 2 rooms: ']@@0" },
  { id: "together-n17", opts: { world: "tirth", patch: (s) => { const t = T(s); t.startDate = "2027-01-20"; t.days = [{ title: "Old town", stops: [{ id: "x", time: "11:00", place: "Fort", note: "was 9:00", coords: null }, { id: "z", time: "11:00", place: "Lunch", note: "was 1:00 PM", coords: null }, { id: "y", time: "13:00", place: "Museum", note: "was 11:00", coords: null }] }]; Object.assign(I(s), { photos: {}, expenses: {}, docs: {}, bookings: {} }); } }, hash: "#trip-tirth", steps: async (page, h) => {
    if (!(await h.text()).includes("Museum")) await page.evaluate(() => document.querySelector("[data-day='1'] button")?.click());
    await h.wait(600); await h.see("Fort");
    return "one phone swapped Fort (9:00) and Museum (11:00), the other swapped Museum and Lunch (1:00 PM); this is what lib/merge.ts saves";
  }, mark: ["Fort", "Lunch"] },
  { id: "together-n20", opts: { world: "tirth", patch: (s) => { const until = Date.parse("2026-12-30T00:00:00+05:30"); s["orbit.v1.location.ume"] = { tirth: { group: { agreed: { v: 1, at: until - 864e5 }, on: { date: "2026-12-29", until, kind: "leader" } } } }; } }, hash: "#trip-tirth", steps: async (page, h) => {
    // Location refused for good, as after "Don't allow" in the phone's settings
    await page.evaluate(() => { const no = async () => ({ state: "denied" }); navigator.permissions.query = no; });
    await h.wait(500); const before = (await h.text()).includes("Location sharing is paused");
    await h.tap(/^Allow$/); await h.tap(/^Allow$/); await h.wait(600);
    const t = await h.text();
    return `paused before: ${before}; after two taps on Allow still paused: ${t.includes("Location sharing is paused")}; says Settings: ${/settings/i.test(t)}`;
  }, mark: ["Location sharing is paused", "Allow@@0"] },
];
