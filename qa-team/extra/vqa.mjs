// Visual QA: only what the standard sizes don't show
const T = "#trip-desert", E = `${T}-expenses`;
const long = (s) => { const n = "Venkatanarasimharaju"; if (s["orbit.v1.session"]) s["orbit.v1.session"].name = `${n} Rao`; for (const u of s["orbit.v1.users"] ?? []) if (u.id === "ume") u.name = `${n} Rao`; };
const data = async (h, n) => { await h.shot(n); h.data(n + "-items", await h.items()); };
// boxes of things that aren't words: frames, buttons, bubbles
const boxes = (h, sel) => h.eval((q) => [...document.querySelectorAll(q)].map((e) => { const r = e.getBoundingClientRect(); return { c: String(e.className?.baseVal ?? e.className).slice(0, 60), l: e.getAttribute("aria-label"), b: [r.left, r.top, r.width, r.height].map(Math.round) }; }).filter((x) => x.b[2] > 0), sel);
const overs = [["trip-info", T, async (h) => h.tap("Trip info for")], ["invite", T, async (h) => { await h.tap("Trip menu"); await h.tap("Invite"); }], ["new", "#orbits", async (h) => h.tap("New trip")], ["upgrade", "#orbits", async (h) => { await h.tap("Your profile"); await h.tap("Are you a travel agency"); }]];
export const EXTRA = [
  { id: "vqa-tips-land640", world: "desert", hash: T, w: 640, h: 360, tips: true, settle: 3000, go: (h) => data(h, "1") },
  { id: "vqa-tips-land-add", world: "desert", hash: T, w: 780, h: 360, tips: "add", settle: 3000, go: (h) => data(h, "1") },
  { id: "vqa-tips-empty320", world: "empty", hash: "#trip-empty", w: 320, h: 600, tips: true, settle: 3000, go: (h) => data(h, "1") },
  ...[[320, 600, 1], [360, 640, 1], [360, 740, 1], [320, 600, 1.3]].map(([w, H, z]) => ({ id: `vqa-map-${w}x${H}${z > 1 ? "-big" : ""}`, world: "desert", hash: T, w, h: H, z, settle: 3500, go: async (h) => { await h.tap("Map"); await h.wait(6000); await data(h, "1"); h.data("tools", await boxes(h, ".om-tool,.maplibregl-marker,button[aria-label^='Map data']")); if (z === 1 && H < 700) { const at = (await h.items()).filter?.((x) => x.t === "1" && x.b[1] > 190 && x.b[1] < 380).pop(); if (at) { await h.page.touchscreen.tap(at.b[0] - 12, at.b[1] + 24); await h.wait(1500); await data(h, "chosen"); h.data("tools-chosen", await boxes(h, ".om-tool")); await h.tap("Close").catch(() => {}); } await h.wait(1200); await data(h, "2"); h.data("tools2", await boxes(h, ".om-tool")); } } })),
  { id: "vqa-home-long", world: "fresh", hash: "#orbits", z: 2, seed: long, go: (h) => data(h, "1") },
  { id: "vqa-home-640", world: "fresh", hash: "#orbits", w: 360, h: 640, go: (h) => data(h, "1") },
  { id: "vqa-login-land", world: "first", w: 768, h: 1024, settle: 5500, go: async (h) => { await h.tap("Get started"); await h.wait(1800); await data(h, "1"); } },
  { id: "vqa-expense-640", world: "desert", hash: E, w: 640, h: 360, go: async (h) => { await h.tap("Add expense"); await data(h, "1"); await h.scroll(400); await h.wait(500); await data(h, "2"); } },
  ...overs.map(([n, hash, open], i) => ({ id: `vqa-over-${n}`, world: "desert", hash, w: i % 2 ? 780 : 900, h: i % 2 ? 360 : 420, go: async (h) => { await open(h); await h.wait(900); await data(h, "1"); h.data("sheets", await boxes(h, "[role=dialog],[aria-modal=true]")); } })),
  { id: "vqa-settle-320", world: "desert", hash: E, w: 320, h: 600, go: async (h) => { await h.tap("Settle up"); await h.wait(1500); await data(h, "1"); await h.tap("Printing, tap to skip").catch(() => {}); await h.wait(900); await h.tap("Mark received"); await h.wait(1500); await data(h, "2"); } },
  { id: "vqa-settle-print", world: "desert", hash: E, w: 780, h: 360, film: true, go: async (h) => { await h.press("Settle up"); await h.wait(7000); await h.press("Print again"); await h.wait(7000); h.data("end", await h.items()); } },
  { id: "vqa-vault-big", world: "desert", hash: `${T}-vault`, w: 320, h: 600, z: 1.3, go: async (h) => { await h.tap("Mehrangarh Fort ticket"); await data(h, "1"); } },
  { id: "vqa-names-big", world: "names", hash: "#trip-names-expenses", w: 320, h: 600, z: 1.3, go: (h) => data(h, "1") },
  ...[[360, 780], [320, 600]].map(([w, H]) => ({ id: `vqa-loc-${w}`, world: "client", hash: "#trip-varan", w, h: H, z: 2, go: async (h) => { await h.eval(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Turn on")?.scrollIntoView({ block: "center" })); await h.wait(700); await data(h, "1"); } })),
  { id: "vqa-agency-now", world: "agency", hash: "#orbits", w: 320, h: 600, z: 2, go: async (h) => { await data(h, "1"); await h.scroll(230); await h.wait(600); await data(h, "2"); } },
];
