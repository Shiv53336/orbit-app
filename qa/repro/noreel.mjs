// The trip video is out: every place that led to it, looked at once
import { plan } from "./mapfix.mjs";
const P = (ok, m) => `${ok ? "PASS" : "FAIL"} ${m}`;
const BAD = /\bvideo\b|\breel\b/i;
const st = (id, time, place, c) => ({ id, time, place, note: "", coords: { lat: c[0], lng: c[1] }, done: false });
const over = plan([{ title: "Delhi to Agra", stay: "Agra", stops: [st("v1", "09:00", "Delhi", [28.6, 77.2]), st("v2", "18:00", "Agra", [27.17, 78.04])] }]);
const said = async (h) => (await h.text()).split("\n").filter((l) => BAD.test(l)).join(" | ") || "nothing";
const quiet = (page) => page.context().route(/photon|route\/v1/, (r) => r.abort());
const seen = async (h) => { const s = await said(h); return P(s === "nothing", `video or reel on the screen: ${s}`); };
export default [
  { id: "VID-photos", hash: "#trip-tirth-photos", steps: async (page, h) => { await quiet(page); await h.wait(900); return seen(h); } },
  { id: "VID-nophotos", hash: "#trip-tirth-photos", opts: { patch: (s) => (s["orbit.v1.db"].items.tirth.photos = {}) }, steps: async (page, h) => { await quiet(page); await h.wait(900); return seen(h); } },
  { id: "VID-menu", hash: "#trip-tirth", steps: async (page, h) => { await h.tap("Trip menu"); await h.wait(700); return seen(h); } },
  { id: "VID-past-plan", opts: { world: "past" }, hash: "#orbits", steps: async (page, h) => { const db = await h.db(); const id = Object.keys(db.trips)[0]; await h.go("#trip-" + id); await h.wait(1200); return seen(h); } },
  { id: "VID-past-photos", opts: { world: "past" }, hash: "#orbits", steps: async (page, h) => { const db = await h.db(); const id = Object.keys(db.trips)[0]; await h.go("#trip-" + id + "-photos"); await h.wait(1200); return seen(h); } },
  { id: "VID-over-plan", opts: { patch: over }, hash: "#trip-tirth", steps: async (page, h) => { await quiet(page); await h.wait(1000); return seen(h); } },
  { id: "VID-journey", opts: { patch: over }, hash: "#trip-tirth", steps: async (page, h) => { await quiet(page); await h.tap("Map"); await h.wait(1500); const a = await said(h); await h.tap(/Our journey, in one picture/); await h.wait(2500); return P(a === "nothing" && (await said(h)) === "nothing", `on the Map: ${a}; under the picture: ${await said(h)}`); } },
  { id: "VID-paywall", hash: "#profile", steps: async (page, h) => { await h.wait(700); await h.tap(/Pro|plan|Upgrade/i).catch(() => {}); await h.wait(1200); return seen(h); } },
  { id: "VID-home", hash: "#orbits", steps: async (page, h) => { await h.wait(700); return seen(h); } },
];
