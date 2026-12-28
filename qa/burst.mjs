// What the free place search answers to three questions at once, as the app asks them.
import { DAYS } from "./tirth.mjs";
const qs = DAYS.flatMap((d) => d[3].map((s) => s[3])).filter(Boolean).slice(0, 14); let i = 0; const t0 = Date.now();
await Promise.all([0, 1, 2].map(async () => { while (i < qs.length) { const q = qs[i++]; const r = await fetch("https://photon.komoot.io/api/?" + new URLSearchParams({ q, limit: 6, lang: "en" })).catch((e) => ({ status: String(e.cause ?? e) , headers: new Headers()})); console.log("burst", Date.now() - t0, r.status, r.headers.get("retry-after"), r.headers.get("access-control-allow-origin"), q.slice(0, 40)); } }));
