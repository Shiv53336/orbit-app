// Day 1 of the owner's plan in the released app, as an import leaves it (no pins yet), with the real map search and road service.
import { serve, launch, phone, out, b64 } from "./lib.mjs"; import { DAYS, TRUE } from "./tirth.mjs";
const srv = await serve(1), br = await launch();
const ph = await phone(br, srv.url, { world: "nopins", patch: (s) => { const t = s["orbit.v1.db"].trips.tirth; t.startDate = "2027-01-23"; t.days = t.days.slice(0, 1); t.days[0].stops.forEach((x) => { x.done = false; }); t.destinations = []; } });
const { page } = ph; const calls = []; page.on("response", (r) => { if (/photon|osrm/.test(r.url())) calls.push([r.status(), decodeURIComponent(r.url()).slice(0, 170)]); });
await ph.fresh("#trip-tirth"); const T = DAYS[0][3];
const km = (a, b) => { const R = Math.PI / 180, x = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("orbit.v1.db")).trips.tirth.days[0].stops);
let s, still = 0, last = ""; for (let i = 0; i < 24 && still < 4; i++) { await page.waitForTimeout(5000); s = await read(); const k = s.filter((x) => x.coords).length + "/" + s.filter((x) => x.road).length; still = k === last && !k.startsWith("0/") ? still + 1 : 0; last = k; console.log("pins/roads", k, "answers", calls.length); }
const rows = s.map((x, i) => ({ time: x.time, place: x.place, at: x.coords && [+x.coords.lat.toFixed(4), +x.coords.lng.toFixed(4)], off: x.coords && TRUE[T[i][4]] ? Math.round(km([x.coords.lat, x.coords.lng], TRUE[T[i][4]]) * 10) / 10 : null, road: x.road ? `${x.road.km} km ${x.road.minutes} min` : null }));
rows.forEach((r) => console.log("ROW", JSON.stringify(r)));
const pic = async (n) => b64("P", `day1-${n}`, await page.screenshot({ type: "jpeg", quality: 70 })); await pic("top");
const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ")); console.log("TEXT", text.slice(0, 2500));
const warn = await page.evaluate(() => [...document.querySelectorAll(".pl-wrn")].map((e) => e.innerText.replace(/\s+/g, " "))); console.log("WARN", JSON.stringify(warn));
for (let i = 1; i <= 3; i++) { await page.mouse.move(200, 600); await page.mouse.wheel(0, 620); await page.waitForTimeout(700); await pic("s" + i); }
out("day1live", { rows, warn, calls, text, errs: ph.errs }); process.exit(0);
