// Picks made-up photos in the Add photos sheet, as the phone's own picker would hand them over. __ARG__ = how many:kind
const [k, kind] = "__ARG__".split(":"); const bytes = "__B64__"; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tap = (re) => { const x = new RegExp(re, "i"); const e = [...document.querySelectorAll("button")].find((b) => x.test((b.getAttribute("aria-label") || b.innerText || "").trim())); e?.click(); return !!e; };
tap("^Add photos"); await wait(900); const input = [...document.querySelectorAll("input[type=file]")].pop(); if (!input) return "no input";
const raw = bytes ? Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)) : null; const arts = ["river", "coast", "palace", "forest", "snow"]; const dt = new DataTransfer();
for (let i = 0; i < +k; i++) { const b = raw && kind === "heic" ? raw : new Uint8Array([...new Uint8Array(await (await fetch(`/art/${arts[i % 5]}.jpg`)).arrayBuffer()), ...Array(i + 1).fill(0)]); dt.items.add(new File([b], kind === "heic" ? `20261228_09120${i}.heic` : kind === "same" ? "IMG-20261228-WA0001.jpg" : `made-up-${i}.jpg`, { type: kind === "heic" ? "image/heic" : "image/jpeg" })); }
input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true })); await wait(1500); return document.querySelector("[aria-label='Adding photos'] b")?.innerText ?? "no card";
