/**
 * Draws five of Orbit's big scenes (public/art/<scene>.jpg, picked by lib/silhouette.ts): a city with an iron tower,
 * one with a clock tower, one of canals and one under a castle (before them every European city had the same old
 * town), and the temple ruins, which were a smaller file than the rest and looked soft on a phone. Then two for the
 * world outside India, each with its small picture for a stop: a lake with no houseboat, and stone steps in a forest.
 * Same size, sky, sun, water and colours as the other scenes. Run: node scripts/draw-covers.mjs [folder] [only these, by name]
 * All scenes are saved 1290 px wide: at 860 a phone of today had to stretch them, and their edges went soft. The ones
 * that were drawn elsewhere are brought up to that size here, with their edges made crisp again.
 * Last, a small copy of every scene for the tiles a cover is picked from, c-<scene>.jpg. Only those: node scripts/draw-covers.mjs public/art tiles
 */
import sharp from "sharp";

const W = 860;
const H = 800;
const out = process.argv[2] ?? "public/art";
const only = process.argv.slice(3);

/** Numbers that look random and are the same on every run */
function dice(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const r = (n) => Math.round(n * 10) / 10;

const grad = (id, stops, dir = "0 0 0 1") => {
  const [x1, y1, x2, y2] = dir.split(" ");
  return `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</linearGradient>`;
};

const DEFS = `
  <radialGradient id="glow"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".95"/><stop offset=".35" stop-color="#ffdc98" stop-opacity=".55"/><stop offset="1" stop-color="#ffd48a" stop-opacity="0"/></radialGradient>
  <radialGradient id="lamp"><stop offset="0" stop-color="#ffe7a8" stop-opacity=".9"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
  <filter id="cloud" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".0032 .021" numOctaves="4" seed="SEED"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .95  0 0 0 0 .9  1.9 0 0 0 -.86"/></filter>
  <filter id="ripple" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".006 .05" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="1.1"/></filter>
  ${grad("fade", [[0, "#fff", 1], [0.62, "#fff", 0.7], [1, "#fff", 0]])}
  <mask id="sky"><rect width="${W}" height="430" fill="url(#fade)"/></mask>
  ${grad("deep", [[0, "#1b2c55", 0], [0.45, "#17284f", 0.45], [1, "#0f1c3c", 0.96]])}
  ${grad("stone", [[0, "#f3d5a8"], [1, "#c98d72"]])}
  ${grad("stoneDim", [[0, "#dba982"], [1, "#a5685f"]])}
  ${grad("hill", [[0, "#8f86a6"], [1, "#b99aa0"]])}`;

function birds(list) {
  return list.map(([x, y, s]) => `<path d="M${x - 10 * s} ${y - 3 * s}q${5 * s} ${-4 * s} ${10 * s} ${3 * s}q${5 * s} ${-7 * s} ${10 * s} ${-3 * s}" fill="none" stroke="#26345c" stroke-width="${1.8 * s}" stroke-linecap="round"/>`).join("");
}

/** The whole picture: a sky, a sun, what stands on the bank, and all of it once more in the water */
function scene({ seed, sky, sun, water = 545, back = "", land, front = "", boats = "", lights = [], more = "", still = "#d79c86" }) {
  const roll = dice(seed);
  const [sx, sy] = sun;
  const glints = Array.from({ length: 46 }, () => {
    const y = water + 10 + roll() ** 1.4 * 190;
    const spread = 18 + (y - water) * 0.5;
    const w = 8 + roll() * 30;
    return `<rect x="${r(sx + (roll() - 0.5) * 2 * spread - w / 2)}" y="${r(y)}" width="${r(w)}" height="${r(1.2 + roll() * 1.2)}" rx="1" fill="#ffe6b4" opacity="${r(0.35 + roll() * 0.5)}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${DEFS.replace("SEED", String(seed))}${grad("skyfill", sky)}${more}
    <clipPath id="under"><rect y="${water}" width="${W}" height="${H - water}"/></clipPath>
    <g id="land">${back}${land}</g></defs>
  <rect width="${W}" height="${H}" fill="url(#skyfill)"/>
  <circle cx="${sx}" cy="${sy}" r="250" fill="url(#glow)"/>
  <g mask="url(#sky)"><rect width="${W}" height="430" filter="url(#cloud)" opacity=".62"/></g>
  <circle cx="${sx}" cy="${sy}" r="39" fill="#fffbea"/>
  <use xlink:href="#land"/>
  <g clip-path="url(#under)">
    <rect y="${water}" width="${W}" height="${H - water}" fill="${still}"/>
    <g filter="url(#ripple)"><g transform="translate(0 ${water * 2}) scale(1 -1)" opacity=".62"><rect y="${water - 260}" width="${W}" height="260" fill="#8b86a8" opacity=".5"/><use xlink:href="#land"/></g></g>
    ${glints}
    <rect y="${water}" width="${W}" height="${H - water}" fill="url(#deep)"/>
    ${lights.map(([x, w = 5]) => Array.from({ length: 9 }, (_, i) => `<rect x="${r(x - w + roll() * 4)}" y="${water + 8 + i * 13}" width="${r(w * 2 - roll() * 4)}" height="2.4" rx="1.2" fill="#ffd98a" opacity="${r(0.6 - i * 0.06)}"/>`).join("")).join("")}
  </g>
  ${boats}${front}
</svg>`;
}

const person = (x, y, c, s = 1) => `<circle cx="${x}" cy="${y - 21 * s}" r="${3.6 * s}" fill="#26203a"/><path d="M${x - 4.6 * s} ${y}v${-13 * s}q${4.6 * s} ${-7 * s} ${9.2 * s} 0v${13 * s}z" fill="${c}"/>`;
const PEOPLE = ["#26345c", "#e0a83c", "#3d7a80", "#a8413a", "#fff2da", "#7c4d6b"];
const crowd = (roll, n, y, from = 20, to = W - 20) =>
  Array.from({ length: n }, () => {
    const x = r(from + roll() * (to - from));
    return person(x, typeof y === "function" ? r(y(x)) : y, PEOPLE[Math.floor(roll() * PEOPLE.length)], 0.92);
  }).join("");
const lampPost = (x, y) => `<circle cx="${x}" cy="${y - 38}" r="15" fill="url(#lamp)"/><rect x="${x - 1.4}" y="${y - 36}" width="2.8" height="36" fill="#26345c"/><circle cx="${x}" cy="${y - 38}" r="4" fill="#fff0c4"/>`;

/** A row of windows, a few of them lit */
function windows(roll, x, y, w, h, { cols, rows, ww = 8, wh = 12, lit = 0.3, dark = "#7a4d55", top = false }) {
  let s = "";
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const cx = x + (w * (i + 0.5)) / cols;
      const cy = y + (h * (j + 0.5)) / rows;
      s += `<rect x="${r(cx - ww / 2)}" y="${r(cy - wh / 2)}" width="${ww}" height="${wh}" rx="${top ? ww / 2 : 1.5}" fill="${roll() < lit ? "#ffd98a" : dark}"/>`;
    }
  return s;
}

/** An arched stone bridge over the whole width */
function bridge(top, foot, spans, { fill = "url(#stone)", under = "#4d4a6b", edge = "#ffeccb", rise = 14 } = {}) {
  const w = W / spans;
  const arches = Array.from({ length: spans }, (_, i) => {
    const x = i * w;
    return `<path d="M${r(x + 14)} ${foot}q${r(w / 2 - 14)} ${r(-(foot - top) * 1.32)} ${r(w - 28)} 0z" fill="${under}" stroke="${edge}" stroke-width="3"/>`;
  }).join("");
  return `<path d="M0 ${top + rise}Q${W / 2} ${top - rise} ${W} ${top + rise}V${foot}H0z" fill="${fill}"/>${arches}<path d="M0 ${top + rise}Q${W / 2} ${top - rise} ${W} ${top + rise}" fill="none" stroke="${edge}" stroke-width="6"/>`;
}
/** Where such a bridge's road is at x */
const road = (top, rise = 14) => (x) => top + rise - 2 * rise * 2 * (x / W) * (1 - x / W);

// ---------- A city with an iron tower ----------
function tower() {
  const roll = dice(41);
  const block = (x, w, h, base = 500) => {
    const y = base - h;
    const roof = 30;
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#stone)"/><rect x="${x + w * 0.78}" y="${y}" width="${r(w * 0.22)}" height="${h}" fill="#a5685f" opacity=".28"/>
      <path d="M${x - 3} ${y}l8 ${-roof}h${w - 10}l8 ${roof}z" fill="#54618c"/><rect x="${x - 4}" y="${y - 3}" width="${w + 8}" height="6" fill="#ffeccb"/>
      ${windows(roll, x + 6, y - roof + 4, w - 12, roof - 6, { cols: Math.round(w / 26), rows: 1, ww: 8, wh: 12, lit: 0.5, dark: "#2d3b66" })}
      ${windows(roll, x + 6, y + 6, w - 12, h - 26, { cols: Math.round(w / 21), rows: Math.max(2, Math.round((h - 20) / 25)), wh: 14 })}
      <rect x="${x + w * 0.2}" y="${y - roof - 12}" width="7" height="14" fill="#a5594f"/><rect x="${x + w * 0.7}" y="${y - roof - 9}" width="7" height="11" fill="#a5594f"/>`;
  };
  const cx = 330;
  // The legs curve in: half as wide at each height
  const half = (y) => 5 + 98 * ((y - 120) / 380) ** 2.15;
  const side = (s, k = 1) => Array.from({ length: 39 }, (_, i) => 120 + i * 10).map((y) => `${r(cx + s * half(y) * k)} ${y}`);
  const iron = "#5b4a63";
  let lattice = "";
  for (let y = 134; y < 372; ) {
    const step = 9 + half(y) * 0.62;
    const [a, b] = [half(y), half(y + step)];
    lattice += `<path d="M${r(cx - a)} ${r(y)}L${r(cx + b)} ${r(y + step)}M${r(cx + a)} ${r(y)}L${r(cx - b)} ${r(y + step)}M${r(cx - a)} ${r(y)}H${r(cx + a)}"/>`;
    y += step;
  }
  for (const s of [-1, 1])
    for (let y = 384; y < 496; y += 19) {
      const [a, b, c, d] = [half(y), half(y) * 0.56, half(y + 19), half(y + 19) * 0.56];
      lattice += `<path d="M${r(cx + s * a)} ${y}L${r(cx + s * d)} ${y + 19}M${r(cx + s * b)} ${y}L${r(cx + s * c)} ${y + 19}"/>`;
    }
  const legs = [-1, 1]
    .map((s) => {
      const outer = Array.from({ length: 13 }, (_, i) => 380 + i * 10).map((y) => `${r(cx + s * half(y))} ${y}`);
      const inner = Array.from({ length: 13 }, (_, i) => 500 - i * 10).map((y) => `${r(cx + s * half(y) * 0.56)} ${y}`);
      return `<path d="M${outer.join("L")}L${inner.join("L")}z" fill="${iron}" fill-opacity=".5" stroke="${iron}" stroke-width="4"/>`;
    })
    .join("");
  const body = side(-1).slice(0, 26).concat(side(1).slice(0, 26).reverse());
  const deck = (y, w, h) => `<rect x="${cx - w / 2}" y="${y}" width="${w}" height="${h}" rx="2" fill="${iron}"/><rect x="${cx - w / 2}" y="${y}" width="${w}" height="3" fill="#ffd98a"/>`;
  const trees = Array.from({ length: 21 }, (_, i) => `<circle cx="${i * 43 + 6}" cy="${r(486 + roll() * 7)}" r="${r(20 + roll() * 9)}" fill="${i % 2 ? "#3f6a63" : "#4d7a6a"}"/>`).join("");
  const land = `
    <path d="M0 440Q160 396 330 418T640 400T860 424V520H0z" fill="url(#hill)" opacity=".75"/>
    <g opacity=".62">${[[10, 70, 62], [92, 58, 78], [440, 62, 70], [760, 76, 74]].map(([x, w, h]) => block(x, w, h, 482)).join("")}</g>
    <g><path d="M${cx} 62V122" stroke="${iron}" stroke-width="5"/><path d="M${cx} 54V70" stroke="#ffd98a" stroke-width="3"/>
      <path d="M${body.join("L")}z" fill="${iron}" fill-opacity=".5" stroke="${iron}" stroke-width="4"/>
      ${legs}<path d="M${r(cx - half(470) * 0.56)} 470Q${cx} 372 ${r(cx + half(470) * 0.56)} 470" fill="none" stroke="${iron}" stroke-width="7"/>
      <g fill="none" stroke="${iron}" stroke-width="2.6">${lattice}</g>
      ${deck(118, 22, 9)}${deck(258, 50, 11)}${deck(370, 104, 14)}</g>
    ${block(-20, 118, 104)}${block(500, 104, 112)}${block(612, 128, 134)}${block(748, 124, 108)}
    ${trees}
    ${bridge(500, 545, 6)}
    ${[70, 210, 470, 610, 770].map((x) => lampPost(x, r(road(500)(x)) - 1)).join("")}${crowd(roll, 15, road(500))}`;
  return scene({ seed: 23, sky: [[0, "#2c3f7e"], [0.2, "#7a78a8"], [0.36, "#eeb39c"], [0.52, "#ffd9a0"], [1, "#ffd9a0"]], sun: [470, 330], land, lights: [[70], [210], [610], [770]], boats: `<g transform="translate(560 612)"><path d="M0 0h150l-16 20H12z" fill="#26345c"/><path d="M16 -15h112v15H16z" fill="#fff2da"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${22 + i * 13}" y="-12" width="9" height="8" fill="#ffd98a"/>`).join("")}</g>`, front: birds([[180, 176, 1], [206, 160, 0.7], [610, 150, 1], [640, 166, 0.7]]) });
}

// ---------- A city with a clock tower ----------
function clock() {
  const roll = dice(77);
  const gold = "#e9c46a";
  const hall = (x, w, y, base = 505) => {
    const n = Math.round(w / 30);
    let s = `<rect x="${x}" y="${y}" width="${w}" height="${base - y}" fill="url(#stone)"/><path d="M${x} ${y}l12 -26h${w - 24}l12 26z" fill="#4c5a86"/>`;
    for (let i = 0; i <= n; i++) {
      const px = r(x + (w * i) / n);
      s += `<rect x="${px - 3}" y="${y - 12}" width="6" height="${base - y + 12}" fill="#f8dfb6"/><path d="M${px - 5} ${y - 12}l5 -20l5 20z" fill="#d9a77f"/>`;
      if (i < n) s += windows(roll, px + 4, y + 8, w / n - 8, base - y - 18, { cols: 1, rows: 3, ww: 13, wh: 23, lit: 0.42, top: true });
    }
    return s;
  };
  const cx = 612;
  const t = `
    <rect x="${cx - 36}" y="196" width="72" height="312" fill="url(#stone)"/><rect x="${cx + 14}" y="196" width="22" height="312" fill="#a5685f" opacity=".28"/>
    ${[-36, -14, 9, 31].map((d) => `<rect x="${cx + d}" y="270" width="5" height="238" fill="#fbe5c0"/>`).join("")}
    ${windows(roll, cx - 30, 286, 60, 200, { cols: 2, rows: 6, ww: 9, wh: 22, lit: 0.2, top: true })}
    <rect x="${cx - 44}" y="180" width="88" height="88" fill="#f6dcb0"/><rect x="${cx - 44}" y="176" width="88" height="6" fill="${gold}"/><rect x="${cx - 46}" y="264" width="92" height="7" fill="${gold}"/>
    <circle cx="${cx}" cy="224" r="34" fill="${gold}"/><circle cx="${cx}" cy="224" r="29.500" fill="#fffbea"/>
    ${Array.from({ length: 12 }, (_, i) => `<rect x="${cx - 1.2}" y="197.500" width="2.4" height="6" fill="#26345c" transform="rotate(${i * 30} ${cx} 224)"/>`).join("")}
    <path d="M${cx} 224L${cx - 13} 214M${cx} 224L${cx + 6} 203" stroke="#26345c" stroke-width="3.6" stroke-linecap="round"/><circle cx="${cx}" cy="224" r="3.2" fill="#26345c"/>
    <path d="M${cx - 44} 176L${cx - 26} 138H${cx + 26}L${cx + 44} 176z" fill="#4c5a86"/><rect x="${cx - 24}" y="112" width="48" height="28" fill="#f3d5a8"/>${windows(roll, cx - 22, 112, 44, 28, { cols: 4, rows: 1, ww: 6, wh: 18, lit: 1, top: true })}
    <path d="M${cx - 28} 112L${cx} 46L${cx + 28} 112z" fill="#3f4d7a"/><path d="M${cx} 24V50" stroke="${gold}" stroke-width="3.500"/><circle cx="${cx}" cy="36" r="4" fill="${gold}"/>
    ${[-44, 44].map((d) => `<path d="M${cx + d - 5} 178l5 -26l5 26z" fill="#d9a77f"/>`).join("")}`;
  const bus = (x, y) => `<g transform="translate(${x} ${y})"><rect y="-46" width="84" height="43" rx="6" fill="#c0392f"/><rect y="-25" width="84" height="3" fill="#ffeccb"/>${[-41, -20].map((dy) => Array.from({ length: 5 }, (_, i) => `<rect x="${5 + i * 15.500}" y="${dy}" width="12" height="11" rx="1.500" fill="${dy < -30 && i % 2 ? "#ffd98a" : "#26345c"}"/>`).join("")).join("")}<circle cx="18" cy="-2" r="6.500" fill="#1c2440"/><circle cx="66" cy="-2" r="6.500" fill="#1c2440"/><circle cx="18" cy="-2" r="2.500" fill="#cfd6e6"/><circle cx="66" cy="-2" r="2.500" fill="#cfd6e6"/></g>`;
  const wheel = `<g opacity=".72" fill="none" stroke="#6d6a92"><circle cx="118" cy="352" r="92" stroke-width="5"/><circle cx="118" cy="352" r="82" stroke-width="1.6"/>${Array.from({ length: 12 }, (_, i) => `<path d="M118 352V262" stroke-width="1.6" transform="rotate(${i * 30} 118 352)"/>`).join("")}<path d="M118 352L76 500M118 352L160 500" stroke-width="5"/></g>${Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8; return `<circle cx="${r(118 + 97 * Math.cos(a))}" cy="${r(352 + 97 * Math.sin(a))}" r="5.500" fill="#fff2da" opacity=".85"/>`; }).join("")}`;
  const land = `
    <path d="M0 452Q200 424 420 440T860 430V520H0z" fill="url(#hill)" opacity=".7"/>
    ${wheel}
    ${hall(236, 330, 402)}${hall(650, 230, 416)}
    <rect x="286" y="306" width="46" height="200" fill="url(#stone)"/>${windows(roll, 290, 318, 38, 90, { cols: 2, rows: 3, ww: 9, wh: 20, lit: 0.3, top: true })}<path d="M282 306l27 -58l27 58z" fill="#4c5a86"/><path d="M309 230V252" stroke="${gold}" stroke-width="3"/>
    ${[286, 332].map((x) => `<path d="M${x - 4} 306l4 -22l4 22z" fill="#d9a77f"/>`).join("")}
    ${t}
    ${bridge(500, 545, 5, { fill: "url(#stoneDim)" })}
    ${bus(236, r(road(500)(270)) + 2)}
    ${[60, 190, 420, 540, 720, 820].map((x) => lampPost(x, r(road(500)(x)) - 1)).join("")}${crowd(roll, 13, road(500), 340, 840)}`;
  return scene({ seed: 58, sky: [[0, "#33497c"], [0.24, "#8a93b0"], [0.4, "#e9bfa4"], [0.54, "#ffdca8"], [1, "#ffdca8"]], sun: [440, 318], land, lights: [[60], [190], [540], [720]], boats: `<g transform="translate(150 622)"><path d="M0 0h122l-12 17H10z" fill="#26345c"/><path d="M20 -13h70v13H20z" fill="#fff2da"/>${Array.from({ length: 5 }, (_, i) => `<rect x="${26 + i * 13}" y="-10" width="8" height="7" fill="#ffd98a"/>`).join("")}</g>`, front: birds([[330, 150, 1], [360, 136, 0.7], [736, 120, 0.9]]) });
}

// ---------- A city of canals ----------
function canal() {
  const roll = dice(19);
  const COLORS = ["#b5533f", "#e2b183", "#7d4650", "#cf7a4e", "#f0d3a3", "#54618c", "#a24a40", "#d99a6b", "#5f7f86", "#c56a52"];
  const house = (x, w, h, c, gable, base = 512) => {
    const y = base - h;
    const tops = {
      step: () => { const n = 4, dw = w / 2 / (n + 0.6), dh = 13; let d = `M${x} ${y}`; for (let i = 0; i < n; i++) d += `v${-dh}h${r(dw)}`; d += `v${-dh}H${r(x + w - n * dw)}`; for (let i = 0; i < n; i++) d += `v${dh}h${r(dw)}`; return `${d}v${dh}z`; },
      bell: () => `M${x} ${y}q${r(w * 0.2)} -6 ${r(w * 0.24)} -34q${r(w * 0.04)} -22 ${r(w * 0.26)} -22t${r(w * 0.26)} 22q${r(w * 0.04)} 28 ${r(w * 0.24)} 34z`,
      point: () => `M${x} ${y}L${r(x + w / 2)} ${r(y - w * 0.72)}L${x + w} ${y}z`,
    };
    const cols = w > 70 ? 3 : 2;
    const rows = Math.round((h - 44) / 40);
    let s = `<path d="${tops[gable]()}" fill="${c}" stroke="#ffeccb" stroke-width="3.500" stroke-linejoin="round"/><rect x="${x}" y="${y - 2}" width="${w}" height="${h + 2}" fill="${c}"/><rect x="${r(x + w * 0.8)}" y="${y - 2}" width="${r(w * 0.2)}" height="${h + 2}" fill="#2b1f3a" opacity=".16"/><rect x="${x}" y="${y - 3}" width="${w}" height="3.500" fill="#ffeccb"/>`;
    s += `<circle cx="${r(x + w / 2)}" cy="${y - 20}" r="6.500" fill="${roll() < 0.6 ? "#ffd98a" : "#3b3556"}" stroke="#ffeccb" stroke-width="2"/>`;
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const [px, py] = [r(x + (w * (i + 0.5)) / cols - 7.5), r(y + 12 + j * 40)];
        s += `<rect x="${px}" y="${py}" width="15" height="25" fill="${roll() < 0.34 ? "#ffd98a" : "#3b3556"}" stroke="#ffeccb" stroke-width="2.200"/><path d="M${px + 7.5} ${py}v25M${px} ${py + 10}h15" stroke="#ffeccb" stroke-width="1.300"/>`;
      }
    return `${s}<rect x="${r(x + w / 2 - 9)}" y="${base - 34}" width="18" height="34" rx="8" fill="#2f2c4c" stroke="#ffeccb" stroke-width="2"/>`;
  };
  let row = "";
  const kinds = ["step", "bell", "point", "bell", "step", "point"];
  for (let x = -14, i = 0; x < W; i++) {
    const w = 60 + Math.round(roll() * 26);
    row += house(x, w, 160 + Math.round(roll() * 56), COLORS[i % COLORS.length], kinds[i % kinds.length]);
    x += w;
  }
  const spire = `<g opacity=".9"><rect x="214" y="170" width="52" height="250" fill="url(#stoneDim)"/><rect x="206" y="166" width="68" height="8" fill="#ffeccb"/><rect x="222" y="124" width="36" height="44" fill="url(#stone)"/>${windows(roll, 222, 126, 36, 40, { cols: 2, rows: 1, ww: 9, wh: 26, lit: 1, top: true })}<path d="M216 126Q240 104 236 62h8Q240 104 264 126z" fill="#3f7a78"/><path d="M240 34V64" stroke="#e9c46a" stroke-width="3.500"/><circle cx="240" cy="198" r="15" fill="#fffbea" stroke="#e9c46a" stroke-width="3"/><path d="M240 198v-10M240 198l7 4" stroke="#26345c" stroke-width="2.600" stroke-linecap="round"/></g>`;
  const tree = (x) => `<rect x="${x - 3}" y="466" width="6" height="58" fill="#5b3f45"/><circle cx="${x}" cy="452" r="25" fill="#4d7a6a"/><circle cx="${x + 15}" cy="463" r="17" fill="#3f6a63"/><circle cx="${x - 15}" cy="464" r="16" fill="#5a8a74"/>`;
  const bike = (x) => `<g fill="none" stroke="#1f2747" stroke-width="2.200" transform="translate(${x} 524)"><circle cx="0" cy="-8" r="8"/><circle cx="25" cy="-8" r="8"/><path d="M0 -8l8 -12h12l5 12M8 -20l5 12h-13M20 -20l-2 -6h6M6 -22h6"/></g>`;
  const land = `${spire}${row}
    <rect y="512" width="${W}" height="14" fill="#d9a77f"/><rect y="524" width="${W}" height="24" fill="#8a5a5c"/><rect y="522" width="${W}" height="4" fill="#ffeccb"/>
    ${[96, 356, 560, 806].map(tree).join("")}${[210, 470, 690].map((x) => lampPost(x, 523)).join("")}${[150, 610, 740].map(bike).join("")}${crowd(roll, 11, 523)}`;
  const boat = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0h168q-6 26 -26 26H26Q8 26 0 0z" fill="${c}"/><rect x="0" y="-2" width="168" height="5" rx="2" fill="#ffeccb"/><path d="M38 -22h86l10 22H32z" fill="#7d4650"/>${[48, 70, 92].map((dx) => `<rect x="${dx}" y="-16" width="15" height="11" rx="2" fill="#ffd98a"/>`).join("")}</g>`;
  return scene({ seed: 12, water: 548, sky: [[0, "#2f4a80"], [0.22, "#6f8fb4"], [0.38, "#f0c4a2"], [0.55, "#ffdba2"], [1, "#ffdba2"]], sun: [664, 236], land, lights: [[210], [470], [690]], boats: boat(500, 612, 1, "#26345c") + boat(120, 582, 0.62, "#3f7a78"), front: birds([[380, 148, 1], [410, 164, 0.7], [96, 130, 0.9]]) });
}

// ---------- A town under a castle ----------
function castle() {
  const roll = dice(63);
  const wall = (x, y, w, h, fill = "url(#stone)") => {
    let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
    for (let i = x; i < x + w - 4; i += 14) s += `<rect x="${i}" y="${y - 8}" width="8" height="9" fill="#f3d5a8"/>`;
    return s;
  };
  const keep = (x, y, w, h, cone, c = "#a8413a") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#stone)"/><rect x="${r(x + w * 0.66)}" y="${y}" width="${r(w * 0.34)}" height="${h}" fill="#a5685f" opacity=".32"/><rect x="${x - 5}" y="${y - 5}" width="${w + 10}" height="8" fill="#ffeccb"/><path d="M${x - 7} ${y - 4}L${x + w / 2} ${y - cone}L${x + w + 7} ${y - 4}z" fill="${c}"/><path d="M${x + w / 2} ${y - cone}l${w / 2 + 7} ${cone - 4}h${-w / 2 - 7}z" fill="#2b1f3a" opacity=".18"/><path d="M${x + w / 2} ${y - cone - 22}V${y - cone + 2}" stroke="#e9c46a" stroke-width="3"/><path d="M${x + w / 2 + 1} ${y - cone - 22}l17 6l-17 6z" fill="#e9c46a"/>${windows(roll, x, y + 10, w, Math.min(h - 12, 74), { cols: w > 44 ? 2 : 1, rows: 2, ww: 8, wh: 20, lit: 0.45, top: true })}`;
  const roofs = ["#b5533f", "#9c4338", "#c56a52", "#8a3b38"];
  const home = (x, w, h, base) => `<rect x="${x}" y="${base - h}" width="${w}" height="${h}" fill="${roll() < 0.5 ? "url(#stone)" : "#e2b183"}"/><path d="M${x - 5} ${base - h}l12 -24h${w - 14}l12 24z" fill="${roofs[Math.floor(roll() * 4)]}"/>${windows(roll, x + 3, base - h + 3, w - 6, h - 6, { cols: Math.max(2, Math.round(w / 21)), rows: Math.max(1, Math.round(h / 28)), lit: 0.38 })}`;
  const street = (base, from, to, low, high) => {
    let s = "";
    for (let x = from; x < to; ) {
      const w = 44 + Math.round(roll() * 34);
      s += home(x, w, low + Math.round(roll() * (high - low)), base);
      x += w + 1;
    }
    return s;
  };
  const pines = Array.from({ length: 34 }, () => {
    const x = 170 + roll() * 560;
    const y = 372 + Math.abs(x - 440) * 0.16 + roll() * 46;
    const s = 0.7 + roll() * 0.6;
    return `<path d="M${r(x)} ${r(y - 40 * s)}l${r(13 * s)} ${r(40 * s)}h${r(-26 * s)}z" fill="${roll() < 0.5 ? "#3f6a63" : "#35595a"}"/>`;
  }).join("");
  const land = `
    <path d="M0 414Q120 352 260 392T560 380T860 372V520H0z" fill="url(#hill)" opacity=".7"/>
    <path d="M60 520Q190 400 270 330Q300 306 350 302H556Q610 306 640 340Q720 410 830 520z" fill="#5d7f72"/><path d="M270 330Q300 306 350 302H556Q610 306 640 340L618 366L566 340L520 372L470 336L410 370L352 338L306 372z" fill="#8c7a86"/>
    ${wall(300, 262, 300, 62, "url(#stoneDim)")}
    <rect x="372" y="196" width="150" height="112" fill="url(#stone)"/>${windows(roll, 378, 206, 138, 88, { cols: 6, rows: 3, ww: 9, wh: 17, lit: 0.4, top: true })}<path d="M364 198l18 -36h130l18 36z" fill="#9c4338"/>
    ${keep(288, 218, 40, 104, 62)}${keep(572, 212, 42, 112, 66)}${keep(344, 150, 34, 160, 56, "#54618c")}${keep(516, 142, 36, 168, 60, "#54618c")}${keep(424, 108, 48, 92, 60)}
    <path d="M428 326v-26q20 -26 40 0v26z" fill="#3b2f48" stroke="#ffeccb" stroke-width="3"/>
    ${pines}
    ${street(470, -10, 250, 40, 66)}${street(474, 640, 870, 40, 66)}${street(506, -24, 880, 46, 82)}
    <g><rect x="700" y="318" width="40" height="190" fill="url(#stone)"/><rect x="727" y="318" width="13" height="190" fill="#a5685f" opacity=".3"/><rect x="695" y="314" width="50" height="7" fill="#ffeccb"/><path d="M696 314L720 232L744 314z" fill="#3f7a78"/><path d="M720 214V236" stroke="#e9c46a" stroke-width="3"/><circle cx="720" cy="346" r="11" fill="#fffbea"/><path d="M720 346v-7M720 346l5 3" stroke="#26345c" stroke-width="2.200"/>${windows(roll, 702, 366, 36, 40, { cols: 1, rows: 1, ww: 12, wh: 26, lit: 1, top: true })}</g>
    ${bridge(504, 548, 8, { fill: "url(#stoneDim)", rise: 10 })}
    ${[54, 161, 376, 484, 699, 806].map((x) => { const y = road(504, 10)(x); return `<rect x="${x - 6}" y="${r(y - 9)}" width="12" height="9" fill="#d9a77f"/><path d="M${x - 5} ${r(y - 9)}q-1 -14 5 -20q6 6 5 20z" fill="#54506e"/><circle cx="${x}" cy="${r(y - 31)}" r="3.600" fill="#54506e"/>`; }).join("")}
    ${[108, 268, 430, 592, 752].map((x) => lampPost(x, r(road(504, 10)(x)) - 1)).join("")}${crowd(roll, 14, road(504, 10))}`;
  return scene({ seed: 91, water: 548, sky: [[0, "#33407c"], [0.2, "#8878a6"], [0.36, "#ecaa98"], [0.52, "#ffd39c"], [1, "#ffd39c"]], sun: [168, 268], land, lights: [[108], [268], [430], [592], [752]], front: birds([[640, 120, 1], [668, 106, 0.7], [276, 118, 0.9]]) });
}

// ---------- A temple tower among boulders ----------
function ruins() {
  const roll = dice(29);
  // One boulder: a flat foot, a round back, light on the side of the sun
  const rock = (x, y, w, h, far = false) => {
    const id = far ? "rockFar" : "rock";
    return `<path d="M${r(x - w / 2)} ${r(y)}C${r(x - w / 2)} ${r(y - h * 0.86)} ${r(x - w * 0.26)} ${r(y - h)} ${x} ${r(y - h)}S${r(x + w / 2)} ${r(y - h * 0.62)} ${r(x + w / 2)} ${r(y)}z" fill="url(#${id})"/><path d="M${r(x - w * 0.46)} ${r(y - h * 0.5)}C${r(x - w * 0.4)} ${r(y - h * 0.82)} ${r(x - w * 0.22)} ${r(y - h * 0.985)} ${r(x + w * 0.04)} ${r(y - h * 0.99)}" fill="none" stroke="#ffe2b8" stroke-opacity="${far ? 0.4 : 0.8}" stroke-width="${far ? 3 : 5}" stroke-linecap="round"/>`;
  };
  const cx = 556;
  const foot = 468;
  const tiers = 9;
  const half = (t) => 104 - 70 * t ** 0.86;
  let t = "";
  for (let i = 0; i < tiers; i++) {
    const [y1, y2] = [foot - (i * 288) / tiers, foot - ((i + 1) * 288) / tiers];
    const [a, b] = [half(i / tiers), half((i + 1) / tiers)];
    t += `<path d="M${r(cx - a)} ${r(y1)}L${r(cx - b)} ${r(y2)}H${r(cx + b)}L${r(cx + a)} ${r(y1)}z" fill="url(#tier)"/><path d="M${r(cx + a * 0.5)} ${r(y1)}L${r(cx + b * 0.5)} ${r(y2)}H${r(cx + b)}L${r(cx + a)} ${r(y1)}z" fill="#5b2f33" opacity=".2"/>`;
    const n = Math.max(4, 8 - Math.floor(i / 2));
    for (let k = 0; k < n; k++) {
      const wx = cx + ((k + 0.5) / n - 0.5) * 2 * b * 0.94;
      if (i || Math.abs(wx - cx) > 24) t += `<path d="M${r(wx - 4)} ${r(y1 - 5)}v-9q4 -7 8 0v9z" fill="#6b3a35"/>`;
    }
    t += `<rect x="${r(cx - b - 5)}" y="${r(y2 - 3)}" width="${r(b * 2 + 10)}" height="6" rx="2" fill="#f3cf9c"/><rect x="${r(cx - b - 2)}" y="${r(y2 + 3)}" width="${r(b * 2 + 4)}" height="3" fill="#7d4437" opacity=".45"/>`;
  }
  const top = foot - 288;
  t += `<path d="M${cx - 33} ${top - 3}q4 -24 20 -28h26q16 4 20 28z" fill="#b8714c"/>${[-24, -12, 0, 12, 24].map((d) => `<path d="M${cx + d - 3.500} ${top - 24}q3.500 -16 3.500 -25q0 9 3.500 25z" fill="#e9c46a"/>`).join("")}<path d="M${cx - 22} ${foot}v-30q22 -30 44 0v30z" fill="#3b2430" stroke="#f3cf9c" stroke-width="3"/>`;
  // Broken pillars of a hall beside it
  const hall = `<rect x="198" y="396" width="172" height="11" fill="#c98d64"/><rect x="192" y="389" width="184" height="8" fill="#f3cf9c"/>${[204, 234, 264, 294, 324, 354].map((x, i) => `<rect x="${x}" y="${i === 5 ? 430 : 406}" width="11" height="${i === 5 ? 46 : 70}" fill="url(#tier)"/><rect x="${x - 3}" y="${i === 5 ? 428 : 406}" width="17" height="6" fill="#f3cf9c"/>`).join("")}<path d="M340 388l34 0l0 20l-18 0z" fill="#efc495"/>`;
  const farRocks = [[40, 432, 150, 58], [150, 436, 130, 76], [262, 430, 190, 92], [404, 436, 150, 70], [702, 432, 170, 86], [820, 438, 170, 66], [760, 440, 90, 44]].map(([x, y, w, h]) => rock(x, y, w, h, true)).join("");
  const palm = (x, y, s) => `<path d="M${x} ${y}q${4 * s} ${-34 * s} ${10 * s} ${-60 * s}" stroke="#5b3a3a" stroke-width="${4 * s}" fill="none"/>${[-70, -35, 0, 35, 70, 105, 145].map((a) => `<path d="M0 0q${15 * s} ${-13 * s} ${30 * s} ${3 * s}q${-15 * s} ${-4 * s} ${-30 * s} ${-3 * s}z" fill="#3f6a63" transform="translate(${r(x + 10 * s)} ${r(y - 60 * s)}) rotate(${a - 90})"/>`).join("")}`;
  const near = [[-6, 556, 190, 92], [128, 548, 150, 78], [232, 560, 190, 96], [668, 552, 170, 82], [806, 560, 190, 104], [742, 588, 130, 62]].map(([x, y, w, h]) => rock(x, y, w, h)).join("");
  const front = [[92, 700, 330, 150], [330, 690, 270, 116], [596, 706, 300, 128], [820, 700, 270, 150], [-30, 840, 330, 190], [226, 850, 400, 196], [520, 850, 330, 172], [772, 850, 380, 206]].map(([x, y, w, h]) => rock(x, y, w, h)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${DEFS.replace("SEED", "35")}
    ${grad("skyfill", [[0, "#3c5c8c"], [0.26, "#7f98a8"], [0.42, "#dcc79c"], [0.56, "#f3d3a0"], [1, "#f3d3a0"]])}
    ${grad("rock", [[0, "#dd9a66"], [0.55, "#bd7450"], [1, "#7c4a44"]], "0.2 0 0.7 1")}
    ${grad("rockFar", [[0, "#dfae86"], [1, "#c39178"]])}
    ${grad("tier", [[0, "#dba069"], [1, "#b9774c"]])}
    ${grad("grass", [[0, "#8a9b5e"], [1, "#55704f"]])}
    ${grad("night", [[0, "#1b2340", 0], [0.5, "#1b2340", 0.35], [1, "#121a34", 0.9]])}</defs>
  <rect width="${W}" height="${H}" fill="url(#skyfill)"/>
  <circle cx="212" cy="238" r="270" fill="url(#glow)"/>
  <g mask="url(#sky)"><rect width="${W}" height="430" filter="url(#cloud)" opacity=".5"/></g>
  <circle cx="212" cy="238" r="39" fill="#fffbea"/>
  <path d="M0 420Q190 366 420 392T860 372V520H0z" fill="#c9a08e" opacity=".75"/>
  ${farRocks}
  <path d="M0 428Q300 414 ${W} 430V800H0z" fill="url(#grass)"/>
  ${palm(424, 470, 0.9)}${palm(448, 474, 0.7)}${hall}${t}
  <path d="M${cx - 20} ${foot}h40l90 222h-220z" fill="#e6bf8d" opacity=".85"/>
  ${crowd(roll, 5, (x) => 478 + (x % 7), cx - 60, cx + 60)}
  ${near}${front}
  <rect y="520" width="${W}" height="280" fill="url(#night)"/>
  ${birds([[330, 150, 1], [358, 134, 0.7], [712, 128, 0.9]])}
</svg>`;
}

/** Hills one behind the other: points along a ridge, joined by soft curves */
function ridge(points, foot, fill, more = "") {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${points[0].map(r).join(" ")}`;
  for (let i = 1; i < points.length - 1; i++) d += `Q${points[i].map(r).join(" ")} ${mid(points[i], points[i + 1]).map(r).join(" ")}`;
  return `<path d="${d}L${points.at(-1).map(r).join(" ")}V${foot}H${r(points[0][0])}z" fill="${fill}"${more}/>`;
}
/** The same ridge, with small rises between the points so it looks like land and not like a wave */
function land(roll, points, foot, fill, rough = 9, more = "") {
  const out = [];
  points.forEach((p, i) => {
    out.push(p);
    const q = points[i + 1];
    if (q) for (const t of [0.33, 0.66]) out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + (roll() - 0.5) * 2 * rough]);
  });
  return ridge(out, foot, fill, more);
}
/** A fir: three skirts on a short trunk */
const fir = (x, y, h, fill) => {
  const w = h * 0.36;
  return `<path d="M${r(x)} ${r(y - h)}L${r(x + w * 0.34)} ${r(y - h * 0.6)}H${r(x + w * 0.18)}L${r(x + w * 0.46)} ${r(y - h * 0.33)}H${r(x + w * 0.24)}L${r(x + w * 0.58)} ${r(y - h * 0.06)}H${r(x + w * 0.08)}V${r(y)}H${r(x - w * 0.08)}V${r(y - h * 0.06)}H${r(x - w * 0.58)}L${r(x - w * 0.24)} ${r(y - h * 0.33)}H${r(x - w * 0.46)}L${r(x - w * 0.18)} ${r(y - h * 0.6)}H${r(x - w * 0.34)}z" fill="${fill}"/>`;
};

// ---------- A quiet lake under mountains, anywhere in the world: no boat, no flowers ----------
function lake2() {
  const roll = dice(83);
  const shore = 490;
  const firs = (from, to, step, h, fill, y = shore) => {
    let s = "";
    for (let x = from; x < to; x += step * (0.6 + roll() * 0.8)) s += fir(x, y + 1, h * (0.62 + roll() * 0.6), fill);
    return s;
  };
  const mountains = `
    ${land(roll, [[-20, 340], [52, 322], [112, 276], [160, 252], [214, 290], [282, 340], [356, 362], [440, 326], [500, 270], [552, 226], [596, 262], [652, 300], [716, 276], [776, 306], [880, 346]], shore, "url(#far)", 9)}
    ${land(roll, [[-20, 372], [60, 392], [150, 410], [262, 424], [360, 402], [470, 432], [600, 398], [706, 344], [790, 372], [880, 340]], shore, "url(#middle)", 7)}
    <rect y="410" width="${W}" height="80" fill="url(#mist)"/>
    ${land(roll, [[-20, 392], [52, 372], [128, 408], [214, 452], [310, 484], [372, 492]], shore, "url(#near)", 6)}
    ${land(roll, [[520, 492], [612, 472], [700, 452], [790, 424], [880, 400]], shore, "url(#near)", 5)}
    ${firs(-6, 236, 15, 58, "#2f6a68")}${firs(236, 330, 13, 34, "#3c7674")}${firs(566, 690, 13, 34, "#3c7674")}${firs(690, 870, 15, 60, "#2f6a68")}
    ${firs(-8, 118, 21, 92, "#1f4f56")}${firs(764, 872, 21, 96, "#1f4f56")}
    <rect y="${shore - 3}" width="${W}" height="3" fill="#fff0cf" opacity=".8"/>`;
  const stone = (x, y, w, h) => `<path d="M${r(x - w / 2)} ${y}Q${r(x - w * 0.46)} ${r(y - h * 0.8)} ${r(x - w * 0.08)} ${r(y - h)}T${r(x + w / 2)} ${y}z" fill="url(#pebble)"/><path d="M${r(x - w * 0.36)} ${r(y - h * 0.62)}Q${r(x - w * 0.22)} ${r(y - h * 0.98)} ${r(x + w * 0.04)} ${r(y - h * 0.97)}" fill="none" stroke="#ffe2b8" stroke-opacity=".5" stroke-width="2.500" stroke-linecap="round"/><rect x="${r(x - w * 0.56)}" y="${y - 1}" width="${r(w * 1.12)}" height="2" rx="1" fill="#ffe6b4" opacity=".35"/>`;
  const reed = (x, y, h) => `<path d="M${x} ${y}q${r(3 + roll() * 5)} ${r(-h * 0.6)} ${r(1 + roll() * 9)} ${-h}" fill="none" stroke="#16364a" stroke-width="3" stroke-linecap="round"/>`;
  const bank = `<path d="M-10 806V716Q70 700 150 726T320 784L352 806z" fill="#12263f"/><path d="M870 806V742Q800 734 744 758T640 806z" fill="#12263f"/>${Array.from({ length: 13 }, (_, i) => reed(6 + i * 13 + roll() * 6, 736 + i * 2, 44 + roll() * 58)).join("")}${Array.from({ length: 8 }, (_, i) => reed(772 + i * 12 + roll() * 6, 768 - i * 2, 40 + roll() * 50)).join("")}`;
  return scene({
    seed: 83,
    sky: [[0, "#25477f"], [0.18, "#5b86b2"], [0.3, "#b3c0c4"], [0.4, "#f6cfa6"], [0.5, "#fdbf8c"], [1, "#fdbf8c"]],
    sun: [398, 322],
    water: shore,
    still: "#93a6bd",
    land: mountains,
    front: `<rect y="${shore}" width="${W}" height="${H - shore}" fill="#2c62a0" opacity=".17"/>${stone(300, 752, 92, 24)}${stone(366, 768, 54, 15)}${bank}${birds([[236, 150, 1], [268, 136, 0.7], [610, 166, 0.9], [640, 154, 0.65]])}`,
    more: `${grad("far", [[0, "#9193b0"], [1, "#d3bcb4"]])}${grad("middle", [[0, "#6d7fa0"], [1, "#9aa0b0"]])}${grad("near", [[0, "#467a8c"], [1, "#6d99a0"]])}${grad("mist", [[0, "#ffe3c0", 0], [0.8, "#ffe3c0", 0.4], [1, "#ffe3c0", 0.55]])}${grad("pebble", [[0, "#5f7193"], [1, "#1b2f54"]])}`,
  });
}

// ---------- Old stone steps in a forest: as true for the Maya cities as for those of the Khmer ----------
function ruins2() {
  const roll = dice(57);
  const cx = 470;
  const foot = 520;
  // A tree of the forest: a round crown made of a few leafy heaps, light on the side of the sun
  const crown = (x, y, k, dark, light, trunk = 0) => {
    const heaps = [[0, 2, 36], [-30, 14, 25], [30, 13, 26], [-17, -18, 26], [17, -20, 25], [-42, 26, 15], [44, 26, 15]];
    const sunny = [[-14, -20, 19], [-30, 6, 15], [4, -26, 15], [-8, -4, 14]];
    const all = (list, fill) => list.map(([dx, dy, q]) => `<circle cx="${r(x + dx * k)}" cy="${r(y + dy * k)}" r="${r(q * k)}" fill="${fill}"/>`).join("");
    return `${trunk ? `<path d="M${r(x - 6 * k)} ${r(y + trunk)}Q${r(x - 1 * k)} ${r(y + trunk * 0.5)} ${r(x - 3 * k)} ${r(y)}h${r(7 * k)}Q${r(x + 3 * k)} ${r(y + trunk * 0.5)} ${r(x + 8 * k)} ${r(y + trunk)}z" fill="#4b3b3e"/>` : ""}${all(heaps, dark)}${all(sunny, light)}`;
  };
  const forest = (y, k, dark, light, step, from = -10, to = W + 10) => {
    let s = "";
    for (let x = from; x < to; x += step * (0.75 + roll() * 0.5)) s += crown(x, y + roll() * 22 - 11, k * (0.8 + roll() * 0.45), dark, light);
    return s;
  };
  // Six broad steps, each a little narrower, with a stair up the middle and a small stone room on top
  const tiers = 6;
  const rise = 38;
  const half = (i) => 186 - i * 23;
  let steps = "";
  for (let i = 0; i < tiers; i++) {
    const [y, a] = [foot - i * rise, half(i)];
    steps += `<path d="M${cx - a} ${y}L${cx - a + 8} ${y - rise}H${cx + a - 8}L${cx + a} ${y}z" fill="url(#block)"/><path d="M${cx + a * 0.42} ${y}V${y - rise}H${cx + a - 8}L${cx + a} ${y}z" fill="#4a3340" opacity=".2"/>`;
    for (let k = 0; k < 9 - i; k++) steps += `<rect x="${r(cx - a + 14 + roll() * (2 * a - 50))}" y="${r(y - rise + 13 + roll() * 15)}" width="${r(12 + roll() * 12)}" height="3" rx="1.500" fill="#6b4a4a" opacity=".32"/>`;
    steps += `<rect x="${cx - a + 3}" y="${y - rise - 2}" width="${2 * a - 6}" height="7" rx="2" fill="#f3d3a2"/><rect x="${cx - a + 9}" y="${y - rise + 5}" width="${2 * a - 18}" height="3" fill="#5b3a40" opacity=".35"/>`;
  }
  const top = foot - tiers * rise;
  const flights = Array.from({ length: 27 }, (_, i) => { const y = foot + 6 - (i * (tiers * rise + 6)) / 27; const w = 41 - i * 0.62; return `<rect x="${r(cx - w)}" y="${r(y - 8.700)}" width="${r(2 * w)}" height="8.900" fill="${i % 2 ? "#d79f70" : "#cd9267"}"/><rect x="${r(cx - w)}" y="${r(y - 8.700)}" width="${r(2 * w)}" height="2.400" fill="#ffe2b4" opacity=".85"/>`; }).join("");
  const rail = (s) => `<path d="M${cx + s * 41} ${foot + 6}L${cx + s * 24} ${top - 2}h${s * 9}L${cx + s * 54} ${foot + 6}z" fill="${s < 0 ? "#edc08d" : "#a9714f"}"/>`;
  const room = `<rect x="${cx - 50}" y="${top - 46}" width="100" height="46" fill="url(#block)"/><rect x="${cx + 18}" y="${top - 46}" width="32" height="46" fill="#4a3340" opacity=".2"/><rect x="${cx - 57}" y="${top - 53}" width="114" height="8" rx="2" fill="#f3d3a2"/><path d="M${cx - 42} ${top - 53}l7 -17h70l7 17z" fill="url(#block)"/><rect x="${cx - 38}" y="${top - 74}" width="76" height="6" rx="2" fill="#f3d3a2"/><path d="M${cx - 26} ${top - 74}l6 -15h40l6 15z" fill="#c78b60"/><rect x="${cx - 22}" y="${top - 92}" width="44" height="5" rx="2" fill="#f3d3a2"/>${[-34, 0, 34].map((d) => `<rect x="${cx + d - (d ? 7 : 10)}" y="${top - (d ? 31 : 35)}" width="${d ? 14 : 20}" height="${d ? 31 : 35}" fill="#3b2430"/><rect x="${cx + d - (d ? 9 : 13)}" y="${top - (d ? 35 : 39)}" width="${d ? 18 : 26}" height="5" rx="1" fill="#f3d3a2"/>`).join("")}`;
  // The forest is taking the stones back
  const green = [[0, -146, 52], [1, 122, 44], [2, -104, 38], [3, 84, 32], [4, -66, 26]].map(([i, dx, w]) => {
    const [x, y] = [cx + dx - w / 2, foot - (i + 1) * rise + 2];
    return `<path d="M${x} ${y}q${r(w * 0.06)} -9 ${r(w * 0.3)} -8q${r(w * 0.2)} -7 ${r(w * 0.4)} -1q${r(w * 0.24)} 0 ${r(w * 0.3)} 9z" fill="#6b945a"/>${Array.from({ length: Math.round(w / 6) }, (_, k) => `<path d="M${r(x + 3 + k * 6)} ${y - 1}v${r(2 + roll() ** 2 * 17)}" stroke="#6b945a" stroke-width="5" stroke-linecap="round"/>`).join("")}`;
  }).join("");
  const block = (x, y, w, h, tilt = 0) => `<g transform="rotate(${tilt} ${x} ${y})"><rect x="${x}" y="${y - h}" width="${w}" height="${h}" rx="2" fill="url(#block)"/><rect x="${x}" y="${y - h}" width="${w}" height="4" rx="2" fill="#f3d3a2"/></g>`;
  const leaf = (x, y, l, a, c) => `<path d="M0 0Q${r(l * 0.45)} ${r(-l * 0.2)} ${r(l)} 0Q${r(l * 0.45)} ${r(l * 0.13)} 0 0z" fill="${c}" transform="translate(${x} ${y}) rotate(${a})"/>`;
  const fern = (x, y, l, from, to, c) => Array.from({ length: 8 }, (_, i) => leaf(x, y, l * (0.72 + roll() * 0.4), from + ((to - from) * i) / 7, c)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${DEFS.replace("SEED", "52")}
    ${grad("skyfill", [[0, "#2f5f74"], [0.24, "#7fa89a"], [0.42, "#e2d0a0"], [0.56, "#f8dba6"], [1, "#f8dba6"]])}
    ${grad("block", [[0, "#dfa878"], [1, "#b67a55"]])}
    ${grad("grass", [[0, "#93a862"], [1, "#4d7352"]])}
    ${grad("mist", [[0, "#ffe9c0", 0], [0.6, "#ffe9c0", 0.5], [1, "#ffe9c0", 0]])}
    ${grad("night", [[0, "#12303a", 0], [0.5, "#12303a", 0.35], [1, "#0d2230", 0.92]])}</defs>
  <rect width="${W}" height="${H}" fill="url(#skyfill)"/>
  <circle cx="226" cy="246" r="270" fill="url(#glow)"/>
  <g mask="url(#sky)"><rect width="${W}" height="430" filter="url(#cloud)" opacity=".5"/></g>
  <circle cx="226" cy="246" r="39" fill="#fffbea"/>
  ${land(roll, [[-20, 392], [110, 356], [236, 384], [390, 360], [560, 340], [700, 372], [880, 338]], 560, "#a3b69c", 8, ' opacity=".8"')}
  ${forest(420, 0.8, "#86aa8e", "#8fb193", 40)}
  <rect y="380" width="${W}" height="110" fill="url(#mist)"/>
  ${forest(462, 1.05, "#5b8f76", "#659a7d", 50)}
  <path d="M0 500Q240 482 ${W} 496V800H0z" fill="url(#grass)"/>
  ${crown(212, 420, 1.35, "#3f7664", "#4b8470", 104)}${crown(748, 408, 1.5, "#3f7664", "#4b8470", 116)}
  ${steps}${rail(-1)}${flights}${rail(1)}${room}${green}
  <path d="M${cx - 50} ${foot + 5}h100C${cx + 66} 600 ${cx + 60} 640 ${cx + 34} 690S${cx + 30} 770 ${cx + 40} 806H${cx - 200}C${cx - 176} 730 ${cx - 120} 690 ${cx - 84} 640S${cx - 54} 570 ${cx - 50} ${foot + 5}z" fill="#e6c48f" opacity=".9"/>
  ${block(206, 548, 46, 26, -4)}${block(250, 556, 30, 18, 6)}${block(698, 556, 52, 28, 5)}${block(676, 566, 26, 16, -8)}
  ${person(cx - 14, 566, PEOPLE[3], 1)}${person(cx + 12, 570, PEOPLE[4], 1)}${person(cx + 48, 618, PEOPLE[1], 1.1)}${person(cx - 6, top + 66, PEOPLE[0], 0.72)}
  ${crown(74, 470, 2.1, "#2d6156", "#386f61", 130)}${crown(824, 476, 1.95, "#2d6156", "#386f61", 124)}${crown(-6, 560, 1.8, "#24514c", "#2d5f56", 80)}${crown(880, 572, 1.8, "#24514c", "#2d5f56", 80)}
  <rect y="540" width="${W}" height="260" fill="url(#night)"/>
  ${fern(40, 812, 190, -112, -14, "#16404a")}${fern(196, 822, 130, -140, -34, "#1b4a50")}${fern(824, 812, 200, -168, -66, "#16404a")}${fern(676, 824, 126, -150, -40, "#1b4a50")}
  ${birds([[352, 168, 1], [382, 154, 0.7], [690, 148, 0.9]])}
</svg>`;
}

const DRAWN = { tower, clock, canal, castle, ruins, "lake-2": lake2, "ruins-2": ruins2 };
/** The same picture for a stop: the part of it that says what it is, by its left edge, top and side */
const SMALL = { "lake-2": [110, 158, 470], "ruins-2": [268, 146, 436] };

for (const [name, draw] of Object.entries(DRAWN)) {
  if (only.length && !only.includes(name)) continue;
  const file = `${out}/${name}.jpg`;
  // Drawn at twice the size and brought down, so thin lines stay clean
  const big = await sharp(Buffer.from(draw()), { density: 144 }).png().toBuffer();
  const { size } = await sharp(big).resize(W * 1.5, H * 1.5).jpeg({ quality: 82, mozjpeg: true }).toFile(file);
  console.log(file, `${Math.round(size / 1024)} KB`);
  if (!SMALL[name]) continue;
  const [left, top, side] = SMALL[name].map((n) => n * 2);
  const stop = await sharp(big).extract({ left, top, width: side, height: side }).resize(480, 480).jpeg({ quality: 82, mozjpeg: true }).toFile(`${out}/p-${name}.jpg`);
  console.log(`p-${name}.jpg`, `${Math.round(stop.size / 1024)} KB`);
}

const SCENES = ["canal", "castle", "city", "clock", "coast", "columns", "desert", "forest", "hills", "island", "lake", "mosque", "oldtown", "pagoda", "palace", "river", "road", "ruins", "snow", "temple", "tower"];
for (const name of SCENES) {
  const file = `${out}/${name}.jpg`;
  const was = await sharp(file).toBuffer();
  if ((await sharp(was).metadata()).width !== W) continue; // it has the size already
  const { size } = await sharp(was).resize(W * 1.5, H * 1.5, { kernel: "lanczos3" }).sharpen({ sigma: 1.3, m1: 0, m2: 2.6 }).jpeg({ quality: 80, mozjpeg: true }).toFile(file);
  console.log(file, `${Math.round(size / 1024)} KB, enlarged`);
}

for (const name of [...SCENES, "lake-2", "ruins-2"]) {
  const { size } = await sharp(`${out}/${name}.jpg`).resize(480).jpeg({ quality: 80, mozjpeg: true }).toFile(`${out}/c-${name}.jpg`);
  console.log(`c-${name}.jpg`, `${Math.round(size / 1024)} KB`);
}
