/**
 * Draws some of Orbit's small square pictures of stops (public/art/p-<kind>.jpg, picked by lib/silhouette.ts): eleven
 * temples of the south, each different (before them every temple there had the same tower), and the sights that
 * used to borrow a wrong one: a clock tower, a stone tower, a skyscraper, a minaret, a lighthouse, a statue, a stadium,
 * a stage, shopping bags, sunrise over the sea and the open road. Two more riverside steps, so the great ones of Varanasi differ. And the map with a pin, at the size of the rest, by day and for the dark theme.
 * Same sky, light and colours as the other pictures. Run: node scripts/draw-stops.mjs [folder] [only these, by name]
 */
import sharp from "sharp";

const S = 480;
const out = process.argv[2] ?? "public/art";
const only = process.argv.slice(3);

/** Numbers that look random and are the same on every run */
function dice(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const r = (n) => Math.round(n * 10) / 10;
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
let ids = 0;
/** A gradient of its own, and the word that fills with it */
const defs = [];
function fill(stops, dir = "0 0 0 1") {
  const id = `g${++ids}`;
  const [x1, y1, x2, y2] = dir.split(" ");
  defs.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</linearGradient>`);
  return `url(#${id})`;
}

const SKY = {
  dawn: [[0, "#5f7396"], [0.35, "#e2ab92"], [0.62, "#fbd3a4"], [1, "#ffe6bd"]],
  day: [[0, "#3f86c4"], [0.45, "#8dbbdc"], [0.8, "#dfeaf0"], [1, "#f4f1e4"]],
  dusk: [[0, "#26407c"], [0.4, "#7f77a8"], [0.66, "#dfa49c"], [1, "#ffd7a3"]],
  gold: [[0, "#4d8fa6"], [0.4, "#a9c3b4"], [0.62, "#fbd9a2"], [1, "#ffe5b8"]],
  night: [[0, "#141d47"], [0.6, "#2d3a72"], [1, "#5c5a8c"]],
};

function page({ seed, sky, sun, body, clouds = 0.5 }) {
  const all = body();
  const glow = `<radialGradient id="glow"><stop offset="0" stop-color="#ffefc4" stop-opacity=".95"/><stop offset=".4" stop-color="#ffdf9f" stop-opacity=".45"/><stop offset="1" stop-color="#ffd48a" stop-opacity="0"/></radialGradient>`;
  const s = fill(SKY[sky]);
  const fade = fill([[0, "#fff"], [0.55, "#fff", 0.8], [1, "#fff", 0]]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>${glow}${defs.join("")}
    <radialGradient id="lamp"><stop offset="0" stop-color="#ffe7a8" stop-opacity=".95"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
    <filter id="cloud" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".0046 .026" numOctaves="4" seed="${seed}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .97  0 0 0 0 .93  1.9 0 0 0 -.84"/></filter>
    <filter id="ripple" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".008 .06" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="18" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation=".9"/></filter>
    <mask id="sky"><rect width="${S}" height="300" fill="${fade}"/></mask></defs>
    <rect width="${S}" height="${S}" fill="${s}"/>
    ${sun ? `<circle cx="${sun[0]}" cy="${sun[1]}" r="150" fill="url(#glow)"/>` : ""}
    <g mask="url(#sky)"><rect width="${S}" height="300" filter="url(#cloud)" opacity="${clouds}"/></g>
    ${sun ? `<circle cx="${sun[0]}" cy="${sun[1]}" r="${sun[2] ?? 30}" fill="#fffbea"/>` : ""}
    ${all}</svg>`;
  defs.length = 0;
  ids = 0;
  return svg;
}

// ---------- what stands around a sight ----------

const COATS = ["#c5462f", "#fdf6e6", "#2f5e86", "#e09a2c", "#7a2d5c", "#fff"];
const person = (x, y, c, k = 1) => `<circle cx="${r(x)}" cy="${r(y - 23 * k)}" r="${r(4.6 * k)}" fill="#26203a"/><path d="M${r(x - 6 * k)} ${r(y)}v${r(-14 * k)}q${r(6 * k)} ${r(-8 * k)} ${r(12 * k)} 0v${r(14 * k)}z" fill="${c}"/>`;
const crowd = (seed, n, y, from = 14, to = 466, k = 1) => { const d = dice(seed); return many(n, (i) => person(from + ((to - from) * (i + 0.2 + d() * 0.6)) / n, y + d() * 12, COATS[Math.floor(d() * COATS.length)], k)); };
const hills = (y, a = "#8f93ad", b = "#7fa08c") => `<path d="M0 ${y}Q70 ${y - 46} 150 ${y - 16}T300 ${y - 30}T480 ${y - 22}V${y + 90}H0z" fill="${a}" opacity=".7"/><path d="M0 ${y + 26}Q90 ${y - 6} 190 ${y + 18}T370 ${y - 2}T480 ${y + 14}V${y + 90}H0z" fill="${b}" opacity=".85"/>`;
const tree = (x, y, k = 1, a = "#4d7f45", b = "#6c9c58") => `<rect x="${r(x - 4 * k)}" y="${r(y - 48 * k)}" width="${r(8 * k)}" height="${r(48 * k)}" fill="#5a4030"/><circle cx="${x}" cy="${r(y - 74 * k)}" r="${r(36 * k)}" fill="${a}"/><circle cx="${r(x + 22 * k)}" cy="${r(y - 58 * k)}" r="${r(22 * k)}" fill="${a}"/><circle cx="${r(x - 8 * k)}" cy="${r(y - 82 * k)}" r="${r(23 * k)}" fill="${b}"/>`;
const palm = (x, y, k = 1, c = "#1f5c4c") => {
  const top = [x + 14 * k, y - 150 * k];
  const leaf = (a, l) => { const e = [top[0] + Math.cos(a) * l * k, top[1] + Math.sin(a) * l * k + 26 * k]; const m = [top[0] + Math.cos(a) * l * 0.55 * k, top[1] + Math.sin(a) * l * 0.9 * k - 12 * k]; return `<path d="M${top.map(r)}Q${m.map(r)} ${e.map(r)}Q${r(m[0])} ${r(m[1] + 16 * k)} ${top.map(r)}z" fill="${c}"/>`; };
  return `<path d="M${x - 5 * k} ${y}Q${r(x - 2 * k)} ${r(y - 80 * k)} ${top.map(r)}l${r(5 * k)} 0Q${r(x + 8 * k)} ${r(y - 76 * k)} ${r(x + 6 * k)} ${y}z" fill="#4a3330"/>${[-3.05, -2.55, -1.95, -1.2, -0.6, -0.1, 0.25, 2.9].map((a, i) => leaf(a, 62 + (i % 3) * 7)).join("")}`;
};
const lawn = (y, a = "#84b05e", b = "#4c7f45") => `<rect y="${y}" width="${S}" height="${S - y}" fill="${fill([[0, a], [1, b]])}"/>`;
const path = (y, w = 60, c = "#ecd6ae") => `<path d="M${240 - w / 2} ${y}H${240 + w / 2}L${240 + w * 1.7} ${S}H${240 - w * 1.7}z" fill="${c}"/>`;
const steps = (y, c = "#d9b48c") => many(Math.ceil((S - y) / 13), (i) => `<rect y="${y + i * 13}" width="${S}" height="13" fill="${c}"/><rect y="${y + i * 13}" width="${S}" height="3" fill="#fff0d2" opacity=".8"/>`);
/** Still water with the land upside down in it */
const water = (y, land, top = "#8a6f86", deep = "#24406b") => {
  const d = dice(31);
  return `<clipPath id="w${y}"><rect y="${y}" width="${S}" height="${S - y}"/></clipPath><g clip-path="url(#w${y})"><rect y="${y}" width="${S}" height="${S - y}" fill="${fill([[0, top], [1, deep]])}"/><g filter="url(#ripple)" opacity=".5"><g transform="translate(0 ${2 * y}) scale(1 -1)">${land}</g></g>${many(26, () => `<rect x="${r(d() * 460)}" y="${r(y + 8 + d() * (S - y - 12))}" width="${r(14 + d() * 44)}" height="2" rx="1" fill="#ffeccb" opacity="${r(0.25 + d() * 0.4)}"/>`)}</g>`;
};
const boat = (x, y, k = 1, c = "#1f2a4d") => `<path d="M${x - 40 * k} ${y}q${40 * k} ${20 * k} ${80 * k} 0l${-10 * k} ${13 * k}h${-60 * k}z" fill="${c}"/>`;
const flag = (x, y, c = "#e2692f", h = 40) => `<path d="M${x} ${y}v${-h}" stroke="#7a4a2c" stroke-width="3"/><path d="M${x + 1} ${y - h}l32 9l-32 10z" fill="${c}"/>`;

// ---------- temples ----------

/** A curved tower of the north, with its flag */
const spireN = (x, base, w, h, f) => `<path d="M${r(x - w / 2)} ${base}V${r(base - h * 0.42)}Q${r(x - w * 0.42)} ${r(base - h * 0.8)} ${r(x - w * 0.1)} ${r(base - h)}h${r(w * 0.2)}Q${r(x + w * 0.42)} ${r(base - h * 0.8)} ${r(x + w / 2)} ${r(base - h * 0.42)}V${base}z" fill="${f}"/>${many(7, (i) => `<path d="M${r(x - w * (0.48 - i * 0.055))} ${r(base - h * (0.42 + i * 0.075))}h${r(w * (0.96 - i * 0.11))}" stroke="#ffe6c8" stroke-width="2.200" opacity=".5"/>`)}<path d="M${r(x - w * 0.16)} ${base}v${r(-h * 0.22)}q${r(w * 0.16)} ${r(-h * 0.1)} ${r(w * 0.32)} 0v${r(h * 0.22)}z" fill="#3d2c44"/><ellipse cx="${x}" cy="${r(base - h - 3)}" rx="${r(w * 0.15)}" ry="5" fill="#e9b949"/>${flag(x, r(base - h - 4), "#e2692f", 26)}`;

const pot = (x, y, k = 1) => `<path d="M${r(x)} ${r(y - 15 * k)}l${r(3 * k)} ${r(6 * k)}q${r(4.5 * k)} ${r(5 * k)} 0 ${r(9 * k)}h${r(-6 * k)}q${r(-4.5 * k)} ${r(-4 * k)} 0 ${r(-9 * k)}z" fill="#e6a62e"/>`;
/**
 * A gate tower: a stone base with a door, `n` storeys each a little narrower, and a barrel roof with gold pots.
 * `look`: the stone's light and shadow, the ledges, and what colours the figures in the storeys have.
 */
function gopuram(cx, base, w, h, n, look, { foot = 74, top = 0.4, door = true, garland = false } = {}) {
  const { a, b, edge = "#fff7e4", niche = "#8c6552", paint = null, roof = null } = look;
  const f = fill([[0, a], [0.55, a], [1, b]], "0 0 1 0");
  const y0 = base - foot;
  const body = h - foot - 40;
  const wide = (t) => w * (1 - (1 - top) * t ** 0.9);
  let s = `<rect x="${r(cx - w * 0.56)}" y="${y0}" width="${r(w * 1.12)}" height="${foot}" fill="${f}"/>${many(6, (i) => (i === 2 || i === 3 ? "" : `<rect x="${r(cx - w * 0.5 + i * w * 0.185)}" y="${y0 + 14}" width="${r(w * 0.07)}" height="${foot - 20}" fill="${b}" opacity=".55"/>`))}`;
  for (let i = 0; i < n; i++) {
    const [y1, y2] = [y0 - (body * i) / n, y0 - (body * (i + 1)) / n];
    const [w1, w2] = [wide(i / n), wide((i + 0.8) / n)];
    s += `<path d="M${r(cx - w1 / 2)} ${r(y1)}L${r(cx - w2 / 2)} ${r(y2)}H${r(cx + w2 / 2)}L${r(cx + w1 / 2)} ${r(y1)}z" fill="${f}"/>`;
    const k = Math.max(4, Math.round(w2 / 17) | 1);
    const hh = (y1 - y2) * 0.58;
    for (let j = 0; j < k; j++) {
      const x = cx - w2 / 2 + (w2 * (j + 0.5)) / k;
      const mid = j === (k - 1) / 2;
      const ww = mid ? 14 : 8;
      const c = mid ? "#4f3540" : paint ? paint[(i * 3 + j) % paint.length] : niche;
      s += `<path d="M${r(x - ww / 2)} ${r(y1 - 2)}v${r(-hh * 0.7)}q${ww / 2} ${r(-hh * 0.5)} ${ww} 0v${r(hh * 0.7)}z" fill="${c}"${mid || paint ? "" : ' opacity=".6"'}/>`;
    }
    s += `<rect x="${r(cx - w1 / 2 - 6)}" y="${r(y1 - 3)}" width="${r(w1 + 12)}" height="5" rx="2" fill="${edge}"/>`;
  }
  const wt = wide(1);
  const yt = y0 - body;
  const cap = roof ? fill([[0, roof[0]], [1, roof[1]]]) : f;
  s += `<rect x="${r(cx - wt / 2 - 6)}" y="${r(yt - 4)}" width="${r(wt + 12)}" height="5" rx="2" fill="${edge}"/><path d="M${r(cx - wt / 2 - 3)} ${r(yt - 4)}q-5 -32 ${r(wt * 0.2)} -34h${r(wt * 0.6 + 6)}q${r(wt * 0.2 + 5)} 2 ${r(wt * 0.2)} 34z" fill="${cap}"/>`;
  const pots = Math.max(3, Math.round(wt / 17));
  s += many(pots, (i) => pot(cx - wt * 0.38 + (wt * 0.76 * i) / (pots - 1), yt - 37, 0.9));
  if (garland) s += `<path d="M${r(cx - w * 0.55)} ${y0 + 3}${many(8, () => `q${r(w * 0.069)} 15 ${r(w * 0.1375)} 0`)}" fill="none" stroke="#e58a2e" stroke-width="5"/>`;
  if (door) s += `<path d="M${cx - 25} ${base}v${-foot * 0.62}q25 -20 50 0v${foot * 0.62}z" fill="${edge}"/><path d="M${cx - 19} ${base}v${-foot * 0.55}q19 -15 38 0v${foot * 0.55}z" fill="#5b3a30"/>`;
  return s;
}
/** The wall on both sides of a tower */
const wall = (y, h, a, b) => `<rect y="${y}" width="${S}" height="${h}" fill="${fill([[0, a], [1, b]])}"/>${many(16, (i) => `<path d="M${i * 32} ${y}q16 -16 32 0z" fill="${a}"/>`)}<rect y="${y}" width="${S}" height="4" fill="#fff4dc" opacity=".8"/>`;
/** A pyramid tower of the Chola kind: many low storeys and a round stone cap */
function vimana(cx, base, w, h, n, [a, b], { foot = 66, cap = ["#cf9f76", "#8e6250"], gold = false } = {}) {
  const f = fill([[0, a], [0.5, a], [1, b]], "0 0 1 0");
  const y0 = base - foot;
  const body = h - foot - 70;
  let s = `<rect x="${r(cx - w / 2 - 10)}" y="${y0}" width="${w + 20}" height="${foot}" fill="${f}"/>${many(9, (i) => `<rect x="${r(cx - w / 2 + 4 + (i * (w - 8)) / 9)}" y="${y0 + 14}" width="${r(w / 20)}" height="${foot - 20}" fill="${b}"/>`)}<rect x="${r(cx - w / 2 - 14)}" y="${y0 - 3}" width="${w + 28}" height="7" rx="2" fill="#ffe9c8"/>`;
  for (let i = 0; i < n; i++) {
    const w1 = w * (1 - (0.7 * i) / n);
    const y1 = y0 - 3 - (body * i) / n;
    const st = body / n;
    s += `<rect x="${r(cx - w1 / 2)}" y="${r(y1 - st)}" width="${r(w1)}" height="${r(st + 1)}" fill="${f}"/>`;
    const k = Math.max(3, Math.round(w1 / 20));
    s += many(k, (j) => `<path d="M${r(cx - w1 / 2 + (w1 * (j + 0.5)) / k - 5)} ${r(y1 - 3)}v${r(-st * 0.42)}q5 -7 10 0v${r(st * 0.42)}z" fill="${b}" opacity=".8"/>`);
    s += `<rect x="${r(cx - w1 / 2 - 4)}" y="${r(y1 - st)}" width="${r(w1 + 8)}" height="3.500" rx="1.500" fill="#ffe9c8" opacity=".9"/>`;
  }
  const yt = y0 - 3 - body;
  const cw = w * 0.34;
  const c = gold ? fill([[0, "#ffe08a"], [0.5, "#eeb438"], [1, "#b9771c"]], "0 0 1 0") : fill([[0, cap[0]], [1, cap[1]]], "0 0 1 0");
  return `${s}<rect x="${r(cx - cw * 0.36)}" y="${r(yt - 14)}" width="${r(cw * 0.72)}" height="15" fill="${b}"/><path d="M${r(cx - cw / 2)} ${r(yt - 13)}Q${r(cx - cw * 0.62)} ${r(yt - 52)} ${cx} ${r(yt - 58)}Q${r(cx + cw * 0.62)} ${r(yt - 52)} ${r(cx + cw / 2)} ${r(yt - 13)}z" fill="${c}"/>${pot(cx, yt - 55, 1.4)}`;
}
/** A pillared stone hall */
function hall(x, y, w, h, n, [a, b], edge = "#ffe9c8") {
  const f = fill([[0, a], [1, b]]);
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#4a3340"/>${many(n + 1, (i) => { const px = x + (i * (w - 16)) / n; return `<rect x="${r(px)}" y="${y}" width="16" height="${h}" fill="${f}"/><rect x="${r(px - 4)}" y="${y + 6}" width="24" height="7" fill="${b}"/><rect x="${r(px - 3)}" y="${y + h * 0.5}" width="22" height="8" fill="${b}" opacity=".7"/>`; })}<rect x="${x - 14}" y="${y - 20}" width="${w + 28}" height="22" fill="${f}"/><rect x="${x - 20}" y="${y - 24}" width="${w + 40}" height="7" rx="3" fill="${edge}"/>`;
}

const PAINT = ["#3f8f8a", "#d2603f", "#e8b23c", "#4a6fa8", "#c4527a", "#6aa05a"];
const CREAM = { a: "#f8e6c4", b: "#cf9f7c" };
const WHITE = { a: "#fffaf0", b: "#cdbfc0", edge: "#fff", niche: "#9d8f9e" };

/* The map with a pin, by day and for the dark theme */
const MAP = { land: ["#f4eedd", "#dfd3ba"], park: "#dfe9df", water: "#a9cbdb", road: "#fffdf7", block: "#d9ccb0", shade: "#5b5140" };
const NIGHT_MAP = { land: ["#25345a", "#1b2747"], park: "#24434c", water: "#345c86", road: "#45588a", block: "#304170", shade: "#0b1220" };
function map(c) {
  const land = fill([[0, c.land[0]], [1, c.land[1]]]), pin = fill([[0, "#f7d982"], [1, "#d09a33"]]);
  const block = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${c.block}" opacity=".85"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>${defs.join("")}</defs><rect width="480" height="480" fill="${land}"/><path d="M322 -10Q300 90 352 180T344 330T400 490H490V-10z" fill="${c.park}"/><path d="M314 -10Q292 90 344 180T332 330T388 490" fill="none" stroke="${c.water}" stroke-width="42"/><g fill="none" stroke="${c.road}" stroke-width="27" stroke-linecap="round" stroke-linejoin="round"><path d="M112 -14Q104 70 122 160T176 300T140 494"/><path d="M-14 148Q90 184 180 166T372 66"/><path d="M-14 346Q90 306 190 326T338 384"/></g>${block(20, 38, 64, 56)}${block(156, 42, 88, 56)}${block(22, 206, 58, 62)}${block(28, 394, 62, 50)}${block(176, 398, 92, 50)}${block(396, 214, 60, 58)}<ellipse cx="236" cy="360" rx="64" ry="14" fill="${c.shade}" opacity=".35"/><path d="M236 356Q146 246 146 196A90 90 0 0 1 326 196Q326 246 236 356z" fill="${pin}"/><path d="M176 168Q190 128 230 121" fill="none" stroke="#fdf0c4" stroke-width="9" stroke-linecap="round"/><circle cx="236" cy="196" r="41" fill="#14213d"/><circle cx="236" cy="196" r="17" fill="#fff"/></svg>`;
  defs.length = 0;
  ids = 0;
  return svg;
}

const DRAW = {
  /* A golden roof in green hills */
  "temple-5": () => page({ seed: 12, sky: "day", sun: [400, 92, 26], body: () => { const l = `${hills(300, "#7d9bb0", "#5f9460")}<path d="M0 330Q110 268 240 318T480 292V420H0z" fill="#4c8252"/>${tree(38, 384, 0.9)}${tree(448, 384, 0.95)}`; return `${l}${wall(350, 50, "#fff3da", "#dcb58e")}${gopuram(112, 400, 104, 210, 5, WHITE, { foot: 52, top: 0.48 })}${vimana(296, 400, 170, 262, 3, ["#ffd873", "#c98a26"], { foot: 60, gold: true })}${lawn(400, "#d9c39a", "#b99570")}${crowd(5, 11, 440)}`; } }),
  /* Every storey painted */
  "temple-6": () => page({ seed: 4, sky: "day", sun: [70, 84, 26], body: () => `${hills(330, "#9bb4c6", "#8fae86")}${palm(52, 400, 1.05)}${palm(420, 400, 1.15)}${wall(346, 60, "#f7e2bd", "#cf9a72")}${gopuram(240, 406, 206, 392, 8, { a: "#8fd0c4", b: "#3f8a8e", edge: "#ffe9b8", paint: ["#d2603f", "#e8b23c", "#c4527a", "#f6efe0", "#4a6fa8"], roof: ["#e8b23c", "#c4653a"] }, { foot: 70, top: 0.4 })}<rect y="406" width="480" height="74" fill="#e2c39a"/>${crowd(8, 12, 446)}` }),
  /* A great stone pyramid on a lawn */
  "temple-7": () => page({ seed: 21, sky: "gold", sun: [396, 150, 28], body: () => `${tree(36, 392, 0.8)}${tree(446, 392, 0.72)}${vimana(240, 396, 206, 372, 11, ["#e2ab78", "#9c6248"], { foot: 74 })}${hall(12, 356, 104, 40, 4, ["#d79d6e", "#8f5a45"])}${hall(364, 356, 104, 40, 4, ["#d79d6e", "#8f5a45"])}${lawn(396)}${path(396, 66)}${crowd(3, 6, 436, 170, 310, 0.9)}` }),
  /* A wide white tower where the land ends at the sea */
  "temple-8": () => page({ seed: 9, sky: "dawn", sun: [404, 196, 30], body: () => { const l = `${gopuram(212, 366, 196, 330, 7, { a: "#fff4dc", b: "#d4a88c", niche: "#b0755c" }, { foot: 64, top: 0.46 })}<rect y="352" width="480" height="16" fill="#e8c69c"/><rect y="350" width="480" height="4" fill="#fff3d6"/>${palm(428, 352, 0.72, "#2c5a58")}`; return `<rect y="318" width="480" height="60" fill="#7fa6ad"/>${l}${water(368, l, "#7aa0a8", "#1e5a74")}${boat(376, 420, 1)}${boat(96, 446, 0.8)}${person(376, 422, "#fff", 0.9)}`; } }),
  /* One gate behind the other */
  "temple-9": () => page({ seed: 33, sky: "dusk", sun: [82, 206, 26], body: () => `${hills(330, "#8b84ab", "#7c8fa0")}<g opacity=".72">${gopuram(404, 366, 92, 168, 5, { a: "#dfe7ea", b: "#9d9cb8" }, { foot: 36, top: 0.45, door: false })}</g><g opacity=".88">${gopuram(318, 384, 126, 240, 6, { a: "#f3dcc0", b: "#b88a86", niche: "#8a5f66" }, { foot: 46, top: 0.44, door: false })}</g>${gopuram(170, 408, 190, 350, 8, { a: "#a9d3c0", b: "#5b8f94", edge: "#fff3d0", niche: "#a24d45", roof: ["#f0c25a", "#c5793c"] }, { foot: 70, top: 0.42 })}<rect y="408" width="480" height="72" fill="#c79a86"/><rect y="408" width="480" height="5" fill="#ffe5c0"/>${crowd(14, 12, 446)}` }),
  /* Lamps along the steps of the tank, at dusk */
  "temple-10": () => page({ seed: 2, sky: "dusk", clouds: 0.35, body: () => { const l = `${palm(40, 356, 0.95, "#24485a")}${palm(424, 356, 1, "#24485a")}${gopuram(240, 356, 252, 318, 7, { a: "#ffe7b0", b: "#c98a5c", niche: "#8b4a3a" }, { foot: 60, top: 0.6 })}${many(15, (i) => `<circle cx="${14 + i * 32}" cy="350" r="13" fill="url(#lamp)"/><circle cx="${14 + i * 32}" cy="350" r="3.200" fill="#fff0bd"/>`)}`; return `${l}${many(3, (i) => `<rect y="${356 + i * 11}" width="480" height="11" fill="${["#c08a78", "#a97470", "#8f6068"][i]}"/><rect y="${356 + i * 11}" width="480" height="2.500" fill="#ffe2b0"/>`)}${water(389, l, "#7a5f7c", "#1c2c5a")}`; } }),
  /* A small white temple by its clear pool, forest behind */
  "temple-11": () => page({ seed: 17, sky: "day", sun: [92, 92, 26], body: () => { const l = `${many(9, (i) => tree(i * 60 - 4, 352 - (i % 2) * 14, 1.05, i % 2 ? "#3c7050" : "#467c50", i % 2 ? "#54875c" : "#5f9560"))}${vimana(300, 360, 132, 252, 5, ["#fffaf0", "#c9bfc6"], { foot: 58, cap: ["#ffffff", "#b9afbd"] })}${hall(92, 306, 140, 54, 5, ["#fff3dd", "#d6b59a"], "#fff")}${flag(300, 112, "#e2692f", 34)}`; return `<path d="M0 300Q120 214 250 262T480 232V360H0z" fill="#6f9a8a"/>${l}<rect y="360" width="480" height="13" fill="#e7cfa6"/><rect y="373" width="480" height="11" fill="#c9a57e"/>${water(384, l, "#7fb0ae", "#23656f")}`; } }),
  /* White tower at the foot of a bare hill, by a river */
  "temple-12": () => page({ seed: 27, sky: "gold", sun: [80, 140, 28], body: () => `<path d="M190 380Q250 250 312 236Q340 184 384 196Q430 200 452 250Q470 262 480 262V380z" fill="#b98a72"/><path d="M384 196Q430 200 452 250Q470 262 480 262V380H346Q400 300 372 252Q366 214 384 196z" fill="#99685c" opacity=".45"/><path d="M0 330Q90 296 200 326V380H0z" fill="#9db48c"/>${gopuram(176, 392, 158, 356, 9, { ...WHITE, roof: ["#f2c668", "#c98a3c"] }, { foot: 62, top: 0.36 })}${wall(362, 32, "#f4d9b2", "#c99572")}${gopuram(176, 392, 158, 356, 9, { ...WHITE, roof: ["#f2c668", "#c98a3c"] }, { foot: 62, top: 0.36 })}<rect y="392" width="480" height="28" fill="#e6cda2"/>${water(420, "", "#8fb5b5", "#3d7a8a")}${crowd(20, 9, 404, 20, 460, 0.85)}` }),
  /* A low shrine on the rocks, waves behind it */
  "temple-13": () => { const d = dice(6); return page({ seed: 41, sky: "gold", sun: [104, 236, 32], body: () => `<rect y="282" width="480" height="120" fill="${fill([[0, "#5fa8ac"], [1, "#1f6f86"]])}"/>${many(24, () => `<rect x="${r(20 + d() * 180)}" y="${r(288 + d() * 70)}" width="${r(8 + d() * 26)}" height="2" rx="1" fill="#ffeab8" opacity=".75"/>`)}<path d="M0 352q40 -12 80 0t80 0t80 0t80 0t80 0t80 0v60H0z" fill="#2b8294"/><path d="M0 352q40 -12 80 0t80 0t80 0t80 0t80 0t80 0" fill="none" stroke="#e9fbf5" stroke-width="4"/>${vimana(330, 372, 118, 214, 3, ["#f0c49a", "#b5705a"], { foot: 56 })}<rect x="196" y="318" width="240" height="66" fill="#f6e3c4"/>${many(12, (i) => `<rect x="${196 + i * 20}" y="318" width="10" height="66" fill="#c5533f"/>`)}<rect x="188" y="311" width="256" height="9" rx="3" fill="#fff4dc"/><path d="M296 384v-38q18 -16 36 0v38z" fill="#4a2f2c"/><path d="M130 480Q150 388 230 384H480V480z" fill="#8d6658"/><path d="M0 480Q60 424 150 436T300 480z" fill="#6f4f50"/><path d="M196 384H480V398H186z" fill="#e8c9a0"/>${crowd(9, 6, 428, 240, 460)}` }); },
  /* A carved pillared hall under a small tower */
  "temple-14": () => page({ seed: 15, sky: "dawn", sun: [404, 128, 28], body: () => `${hills(316, "#a08f9e", "#9c9a78")}${vimana(178, 372, 150, 270, 4, ["#d9a57c", "#8c5a4c"], { foot: 60 })}${hall(92, 282, 340, 94, 7, ["#e4b387", "#99654f"])}${many(9, (i) => `<path d="M${88 + i * 43} 258q8 -20 16 0z" fill="#c78e6a"/>`)}<rect x="72" y="374" width="380" height="16" fill="#e9c398"/><rect x="56" y="388" width="412" height="14" fill="#c08a68"/><rect y="400" width="480" height="80" fill="#c9a06e"/><path d="M0 400h480v5H0z" fill="#efd3a2"/>${tree(28, 404, 0.85)}${crowd(11, 9, 446)}` }),
  /* A village tower in blue and pink among coconut palms */
  "temple-15": () => page({ seed: 8, sky: "gold", sun: [388, 128, 28], body: () => `<path d="M0 340Q120 306 240 330T480 318V410H0z" fill="#7fa678"/>${palm(66, 396, 1.2)}${palm(130, 392, 0.85)}${palm(404, 398, 1.15)}${gopuram(258, 398, 158, 282, 5, { a: "#f6b8ae", b: "#b8697a", edge: "#fff1cf", paint: ["#3e7fa6", "#f3d37a", "#4c9a86", "#fff6e2"], roof: ["#6ab0b8", "#3a6f92"] }, { foot: 62, top: 0.5, garland: true })}${lawn(398, "#dcb98a", "#b88a62")}${crowd(16, 8, 440)}` }),

  /* The great steps in the evening: priests with tall lamps on their platforms, and everyone who came to see it */
  "ghat-2": () => { const d = dice(27); return page({ seed: 21, sky: "dusk", clouds: 0.6, body: () => { const stone = fill([[0, "#e3b48c"], [1, "#8f5f5c"]]); const dim = fill([[0, "#a98a9c"], [1, "#6d5a78"]]);
    const priest = (x, y, k) => `<rect x="${r(x - 25 * k)}" y="${y}" width="${r(50 * k)}" height="${r(11 * k)}" rx="2" fill="#d2603f"/><rect x="${r(x - 25 * k)}" y="${y}" width="${r(50 * k)}" height="${r(3 * k)}" fill="#ffe2a0"/><path d="M${r(x - 10 * k)} ${y}l${r(3 * k)} ${r(-31 * k)}h${r(13 * k)}l${r(4 * k)} ${r(31 * k)}z" fill="#f6dfae"/><path d="M${r(x - 7 * k)} ${r(y - 30 * k)}l${r(12 * k)} ${r(13 * k)}v${r(-14 * k)}z" fill="#c5462f"/><circle cx="${x}" cy="${r(y - 38 * k)}" r="${r(6.5 * k)}" fill="#2a1f38"/><path d="M${r(x + 4 * k)} ${r(y - 27 * k)}L${r(x + 17 * k)} ${r(y - 45 * k)}" stroke="#7a4a35" stroke-width="${r(4 * k)}" stroke-linecap="round"/><circle cx="${r(x + 19 * k)}" cy="${r(y - 62 * k)}" r="${r(34 * k)}" fill="url(#lamp)"/><path d="M${r(x + 13 * k)} ${r(y - 45 * k)}h${r(12 * k)}l${r(-3 * k)} ${r(5 * k)}h${r(-6 * k)}z" fill="#e9b949"/>${many(3, (i) => `<path d="M${r(x + (12 + i * 7) * k)} ${r(y - 47 * k)}q${r(-5 * k)} ${r(-9 * k)} 0 ${r((i === 1 ? -24 : -17) * k)}q${r(5 * k)} ${r(8 * k)} 0 ${r((i === 1 ? 24 : 17) * k)}z" fill="#ffd45e"/>`)}`;
    return `${spireN(60, 262, 74, 150, dim)}${spireN(420, 262, 80, 168, dim)}<rect y="196" width="480" height="80" fill="${dim}" opacity=".9"/>${spireN(150, 268, 88, 196, stone)}${spireN(322, 268, 96, 222, stone)}<rect y="226" width="480" height="62" fill="${stone}"/>${many(15, (i) => `<path d="M${10 + i * 32} 284v-24q9 -13 18 0v24z" fill="${i % 3 ? "#5a4254" : "#ffd98a"}"/>`)}${many(9, (i) => `<rect y="${284 + i * 16}" width="480" height="16" fill="${["#c98f74", "#bd846e", "#b17a69"][i % 3]}"/><rect y="${284 + i * 16}" width="480" height="3" fill="#ffe6c0" opacity=".7"/>`)}${crowd(5, 21, 306, 6, 474, 0.72)}${crowd(6, 17, 328, 10, 470, 0.84)}${priest(92, 372, 1.05)}${priest(226, 376, 1.18)}${priest(368, 372, 1.05)}<rect y="424" width="480" height="56" fill="${fill([[0, "#5a5480"], [1, "#1c2c56"]])}"/>${many(30, () => `<rect x="${r(d() * 460)}" y="${r(430 + d() * 46)}" width="${r(10 + d() * 34)}" height="2.400" rx="1.200" fill="#ffd98a" opacity="${r(0.4 + d() * 0.5)}"/>`)}${many(7, (i) => `<g><circle cx="${34 + i * 68}" cy="${r(446 + d() * 20)}" r="15" fill="url(#lamp)"/></g>`)}`; } }); },
  /* Old temples close by the water, one of them leaning, and a quiet boat */
  "ghat-3": () => page({ seed: 33, sky: "gold", sun: [388, 196, 30], body: () => { const a = fill([[0, "#d9a27c"], [1, "#7c5160"]]); const b = fill([[0, "#c08a76"], [1, "#5e4560"]]); const land = `${spireN(92, 330, 104, 250, a)}${spireN(208, 330, 82, 186, b)}<g transform="rotate(7 300 336)">${spireN(300, 336, 78, 168, a)}</g><rect y="262" width="172" height="70" fill="${b}"/>${many(5, (i) => `<path d="M${12 + i * 33} 330v-34q9 -14 18 0v34z" fill="#3d2c44"/>`)}<path d="M0 330H372l-14 14H0z" fill="#e2b48e"/>`; return `<path d="M0 316Q160 296 300 308T480 300V340H0z" fill="#a78f9e" opacity=".8"/>${land}${water(343, land, "#b98d86", "#2a3f68")}${many(4, (i) => `<path d="M0 ${344 + i * 11}H${352 - i * 46}l-9 11H0z" fill="${i % 2 ? "#b98670" : "#cc997c"}"/><path d="M0 ${344 + i * 11}H${352 - i * 46}" stroke="#ffe9c8" stroke-width="2.500" opacity=".8"/>`)}${crowd(8, 5, 372, 20, 190, 0.9)}${boat(356, 414, 1.25)}${person(338, 416, "#e6a62e", 1.15)}${person(372, 416, "#fdf6e6", 1.15)}<g fill="none" stroke="#3d3a5c" stroke-width="3" stroke-linecap="round"><path d="M392 92q8 -8 14 1q7 -9 15 -1M436 118q6 -6 11 1q5 -7 11 -1"/></g>`; } }),

  clock: () => page({ seed: 5, sky: "dusk", sun: [108, 244, 28], body: () => { const st = fill([[0, "#f3d5a8"], [1, "#c08a70"]], "0 0 1 0"); const x = 262; return `<path d="M0 372h60v-34h40v22h56v-40h44v30h60v32H0z" fill="#6c6390" opacity=".7"/><rect x="296" y="318" width="184" height="96" fill="${st}"/>${many(8, (i) => `<rect x="${308 + i * 22}" y="334" width="11" height="26" rx="5" fill="${i % 3 ? "#6d4b5a" : "#ffd98a"}"/><rect x="${308 + i * 22}" y="372" width="11" height="26" rx="5" fill="${i % 4 ? "#6d4b5a" : "#ffd98a"}"/><path d="M${304 + i * 24} 318l4 -20l4 20z" fill="#d9a77f"/>`)}<rect x="${x - 42}" y="150" width="84" height="270" fill="${st}"/>${[-42, -17, 9, 34].map((d) => `<rect x="${x + d}" y="232" width="8" height="188" fill="#fbe5c0"/>`).join("")}${many(5, (i) => many(2, (j) => `<rect x="${x - 27 + j * 34}" y="${250 + i * 32}" width="16" height="21" rx="6" fill="${(i + j) % 4 ? "#6d4b5a" : "#ffd98a"}"/>`))}<rect x="${x - 52}" y="132" width="104" height="100" fill="#f6dcb0"/><rect x="${x - 55}" y="128" width="110" height="7" fill="#e9c46a"/><rect x="${x - 55}" y="228" width="110" height="8" fill="#e9c46a"/><circle cx="${x}" cy="181" r="40" fill="#e9c46a"/><circle cx="${x}" cy="181" r="35" fill="#fffbea"/>${many(12, (i) => `<rect x="${x - 1.5}" y="150" width="3" height="8" fill="#26345c" transform="rotate(${i * 30} ${x} 181)"/>`)}<path d="M${x} 181l-17 -11M${x} 181l8 -26" stroke="#26345c" stroke-width="4.500" stroke-linecap="round"/><path d="M${x - 52} 128l22 -44h60l22 44z" fill="#4c5a86"/><path d="M${x - 24} 84l24 -62l24 62z" fill="#3f4d7a"/><path d="M${x} 8v20" stroke="#e9c46a" stroke-width="4"/><rect y="412" width="480" height="68" fill="#39466f"/><rect y="412" width="480" height="5" fill="#ffe2b0" opacity=".8"/>${many(12, (i) => `<circle cx="${i * 44}" cy="408" r="${20 + (i % 3) * 4}" fill="${i % 2 ? "#35595a" : "#416a60"}"/>`)}${crowd(6, 9, 454)}`; } }),
  /* An old stone tower */
  keep: () => page({ seed: 14, sky: "day", sun: [94, 96, 26], body: () => { const f = fill([[0, "#efd3a6"], [0.6, "#dcb488"], [1, "#a97a63"]], "0 0 1 0"); return `${hills(342, "#9ab0c0", "#86a878")}${tree(56, 412, 0.95)}${tree(436, 412, 1.05)}<path d="M158 412L170 154H318L330 412z" fill="${f}"/><rect x="154" y="128" width="180" height="32" fill="${f}"/>${many(5, (i) => `<rect x="${154 + i * 39}" y="104" width="24" height="28" fill="${f}"/>`)}<rect x="150" y="156" width="188" height="7" fill="#fff0d0"/><rect x="164" y="262" width="160" height="6" fill="#fff0d0" opacity=".85"/>${[[206, 196], [268, 196], [206, 296], [268, 296]].map(([x, y]) => `<path d="M${x} ${y + 38}v-26q11 -15 22 0v26z" fill="#5a4350"/>`).join("")}<path d="M222 412v-44q22 -24 44 0v44z" fill="#4a3130"/>${many(14, (i) => `<rect x="${172 + ((i * 53) % 138)}" y="${176 + ((i * 37) % 210)}" width="17" height="5" rx="1" fill="#a97a63" opacity=".45"/>`)}${flag(244, 106, "#d2492f", 58)}${lawn(412)}${path(412, 48)}`; } }),
  /* The tallest building of a new city */
  spire: () => page({ seed: 19, sky: "dusk", sun: [96, 262, 28], body: () => { const g = fill([[0, "#dfe9f4"], [0.45, "#8fa8cc"], [1, "#3d517f"]], "0 0 1 0"); const d = dice(9); const x = 252; const tier = (w, y, h, o = 0) => `<path d="M${x - w / 2 + o} ${y + h}V${y + 10}l${w * 0.18} -10h${w * 0.64}l${w * 0.18} 10V${y + h}z" fill="${g}"/>${many(Math.floor(h / 13), (i) => `<rect x="${r(x - w / 2 + o + 3)}" y="${y + 15 + i * 13}" width="${r(w - 6)}" height="3" fill="#2f416e" opacity=".5"/>`)}`; return `<g fill="#5e5c8c" opacity=".75">${[[0, 70, 86], [66, 44, 132], [108, 60, 96], [322, 52, 120], [372, 40, 170], [410, 70, 110]].map(([a, w, h]) => `<rect x="${a}" y="${420 - h}" width="${w}" height="${h}"/>`).join("")}</g>${many(46, () => `<rect x="${r(4 + d() * 470)}" y="${r(330 + d() * 78)}" width="5" height="7" fill="#ffd98a" opacity=".8"/>`)}<path d="M${x} 14V96" stroke="#dfe9f4" stroke-width="5"/>${tier(24, 84, 340)}${tier(44, 148, 276, -8)}${tier(52, 196, 226, 12)}${tier(76, 246, 176, -6)}${tier(112, 300, 122, 4)}<rect y="418" width="480" height="62" fill="#26345c"/>${many(20, (i) => `<rect x="${10 + i * 24}" y="${428 + (i % 4) * 11}" width="${10 + (i % 3) * 8}" height="2.500" rx="1" fill="#ffd98a" opacity=".6"/>`)}`; } }),
  /* A fluted red stone minaret */
  minar: () => page({ seed: 23, sky: "gold", sun: [378, 156, 28], body: () => { const f = fill([[0, "#e79a6c"], [0.5, "#cf6f4c"], [1, "#8b3f38"]], "0 0 1 0"); const x = 232; const lvl = [[0, 414, 92], [1, 296, 74], [2, 206, 58], [3, 136, 44], [4, 84, 33], [5, 40, 24]]; let s = ""; for (let i = 0; i < 5; i++) { const [, y1, w1] = lvl[i], [, y2, w2] = lvl[i + 1]; s += `<path d="M${x - w1 / 2} ${y1}L${x - w2 / 2 - 2} ${y2}H${x + w2 / 2 + 2}L${x + w1 / 2} ${y1}z" fill="${i > 2 ? fill([[0, "#ffe9cc"], [1, "#c98d72"]], "0 0 1 0") : f}"/>${many(6, (j) => `<path d="M${r(x - w1 / 2 + (w1 * (j + 1)) / 7)} ${y1}L${r(x - w2 / 2 + (w2 * (j + 1)) / 7)} ${y2}" stroke="#7a332f" stroke-width="1.600" opacity=".5"/>`)}<rect x="${x - w1 / 2}" y="${r((y1 + y2) / 2)}" width="${w1}" height="5" fill="#ffd9ae" opacity=".55"/><path d="M${x - w2 / 2 - 10} ${y2}h${w2 + 20}l-6 11h${-w2 - 8}z" fill="#ffe2ba"/>`; } return `<path d="M0 366Q120 340 240 356T480 344V420H0z" fill="#93ab7e"/>${tree(420, 414, 1)}${tree(38, 414, 0.8)}<path d="M296 414v-84h26v28q26 -34 52 0v-28h26v84h-26v-34q-26 -38 -52 0v34z" fill="#c07a58"/>${s}<path d="M${x - 12} 40q12 -20 24 0z" fill="#fff0d4"/><path d="M${x - 13} 414v-34q13 -14 26 0v34z" fill="#4d2a2c"/>${lawn(414, "#a7bd76", "#5d8a4c")}${path(414, 50)}${crowd(4, 6, 450, 120, 360)}`; } }),
  lighthouse: () => { const d = dice(12); return page({ seed: 30, sky: "dusk", sun: [96, 262, 30], body: () => { const f = fill([[0, "#fffaf0"], [0.55, "#f1e2d3"], [1, "#b89a9c"]], "0 0 1 0"); const red = fill([[0, "#e0614a"], [1, "#96302f"]], "0 0 1 0"); const w = (y) => 46 + ((y - 130) / 250) * 40; const band = (a, b, c) => `<path d="M${r(300 - w(a) / 2)} ${a}H${r(300 + w(a) / 2)}L${r(300 + w(b) / 2)} ${b}H${r(300 - w(b) / 2)}z" fill="${c}"/>`; return `<rect y="306" width="480" height="174" fill="${fill([[0, "#c08f95"], [0.25, "#5f7fa0"], [1, "#1f3f6a"]])}"/>${many(34, () => `<rect x="${r(30 + d() * 140)}" y="${r(312 + d() * 110)}" width="${r(8 + d() * 24)}" height="2" rx="1" fill="#ffe6b4" opacity=".7"/>`)}<path d="M300 96L0 18V120z" fill="#fff2bd" opacity=".38"/><path d="M300 96L480 40V150z" fill="#fff2bd" opacity=".25"/><path d="M150 480Q176 372 262 366H360Q440 372 480 420V480z" fill="#5a4b5e"/><path d="M190 480Q220 392 300 388T480 450V480z" fill="#6f7f5c"/>${band(130, 180, red)}${band(180, 230, f)}${band(230, 280, red)}${band(280, 330, f)}${band(330, 382, red)}<rect x="268" y="120" width="64" height="11" rx="2" fill="#26345c"/><rect x="280" y="78" width="40" height="42" fill="#ffe59a"/><path d="M290 78v42M300 78v42M310 78v42" stroke="#26345c" stroke-width="2.500"/><path d="M274 80q26 -40 52 0z" fill="#a83730"/><circle cx="300" cy="99" r="34" fill="url(#lamp)"/><path d="M291 382v-24q9 -10 18 0v24z" fill="#40263a"/><rect x="295" y="248" width="10" height="17" rx="5" fill="#40263a"/><rect x="296" y="198" width="9" height="16" rx="4" fill="#40263a"/><rect x="360" y="352" width="60" height="38" fill="#f3e3cf"/><path d="M354 354l36 -24l36 24z" fill="#a83730"/><rect x="382" y="366" width="14" height="24" fill="#5a4b5e"/>${boat(78, 372, 0.7)}`; } }); },
  /* A standing figure on a plinth */
  statue: () => page({ seed: 11, sky: "day", sun: [388, 96, 26], body: () => { const f = fill([[0, "#e6b983"], [0.55, "#bf8757"], [1, "#7a5238"]], "0 0 1 0"); return `${hills(352, "#9db6c6", "#8fb083")}${tree(54, 414, 0.9)}${tree(432, 414, 0.95)}<path d="M176 414l10 -92h108l10 92z" fill="${fill([[0, "#f3d9b0"], [1, "#c69a78"]])}"/><rect x="178" y="312" width="124" height="13" rx="2" fill="#fff0d0"/><rect x="166" y="402" width="148" height="12" fill="#e2bd92"/><rect x="214" y="346" width="52" height="28" rx="3" fill="#a97a5c"/><path d="M204 312Q198 230 214 178Q222 154 240 154T266 178Q282 230 276 312z" fill="${f}"/><path d="M214 178Q190 214 208 236Q222 248 246 238l-4 -14Q226 230 220 220Q216 204 230 190zM266 178Q290 214 272 236Q258 248 234 238l4 -14Q254 230 260 220Q264 204 250 190z" fill="${f}" stroke="#7a5238" stroke-width="2" stroke-opacity=".45"/><path d="M226 312Q222 240 234 196M246 312Q250 250 244 200M260 312Q264 252 254 206" stroke="#7a5238" stroke-width="3" fill="none" opacity=".6"/><circle cx="240" cy="134" r="20" fill="${f}"/><path d="M220 130q2 -22 20 -23t20 23q-20 -10 -40 0z" fill="#7a5238"/>${lawn(414)}${path(414, 90)}${crowd(13, 8, 448, 90, 390)}`; } }),
  /* Plain grass: cricket, tennis and baseball have this picture too */
  stadium: () => page({ seed: 16, sky: "dusk", clouds: 0.3, body: () => { const d = dice(3); const lights = (x, y) => `<path d="M${x} ${y}V300" stroke="#26345c" stroke-width="7"/><circle cx="${x}" cy="${y}" r="58" fill="url(#lamp)" opacity=".8"/><rect x="${x - 27}" y="${y - 17}" width="54" height="32" rx="4" fill="#26345c"/>${many(8, (i) => `<circle cx="${x - 19 + (i % 4) * 13}" cy="${y - 8 + (i > 3 ? 14 : 0)}" r="4.600" fill="#fffbe0"/>`)}`; return `${lights(58, 92)}${lights(422, 92)}<ellipse cx="240" cy="300" rx="262" ry="118" fill="${fill([[0, "#e7e6f0"], [1, "#8d8cb0"]])}"/><ellipse cx="240" cy="296" rx="236" ry="98" fill="#43507f"/>${many(420, () => { const a = d() * Math.PI * 2; const k = 0.74 + d() * 0.24; return `<circle cx="${r(240 + Math.cos(a) * 236 * k)}" cy="${r(296 + Math.sin(a) * 98 * k)}" r="2.700" fill="${["#d2603f", "#e8b23c", "#fff6e2", "#6fa3c8", "#c4527a"][Math.floor(d() * 5)]}"/>`; })}<ellipse cx="240" cy="300" rx="172" ry="66" fill="#e8dcc0"/><ellipse cx="240" cy="300" rx="164" ry="61" fill="${fill([[0, "#5d9a4e"], [1, "#86bd62"]])}"/>${many(4, (i) => `<path d="M${116 + i * 72} 262h36v78h-36z" fill="#fff" opacity=".1"/>`)}<path d="M-22 310Q-10 420 240 424T502 310V480H-22z" fill="${fill([[0, "#c9c7dd"], [1, "#6e6d96"]])}"/>${many(15, (i) => `<rect x="${10 + i * 32}" y="${r(404 + 20 * Math.sin((Math.PI * i) / 14))}" width="15" height="42" rx="7" fill="${i % 3 ? "#3b4673" : "#ffd98a"}"/>`)}<rect y="462" width="480" height="18" fill="#26345c"/>`; } }),
  /* Red curtains and a lit stage */
  theatre: () => page({ seed: 1, sky: "night", clouds: 0, body: () => { const red = fill([[0, "#a32638"], [0.5, "#d2414a"], [1, "#7e1b30"]], "0 0 1 0"); const d = dice(18); return `<rect width="480" height="480" fill="#2a1630"/><path d="M240 40L110 378H370z" fill="#ffe9b0" opacity=".32"/><path d="M170 30L70 378H250z" fill="#ffe9b0" opacity=".16"/><path d="M310 30L230 378H410z" fill="#ffe9b0" opacity=".16"/><rect y="352" width="480" height="60" fill="${fill([[0, "#d99a5a"], [1, "#8a5236"]])}"/><ellipse cx="240" cy="378" rx="104" ry="17" fill="#fff0c0" opacity=".7"/>${person(222, 384, "#26345c", 2.5)}${person(268, 384, "#e6a62e", 2.4)}${many(5, (i) => `<path d="M${i * 24 - 6} 20h26q${14 - i * 5} 190 ${-22 + i * -4} 342h-24q22 -170 -2 -342z" fill="${red}"/><path d="M${486 - i * 24} 20h-26q${-14 + i * 5} 190 ${22 + i * 4} 342h24q-22 -170 2 -342z" fill="${red}"/>`)}${many(8, (i) => `<path d="M${i * 60} 0h60v46q-30 44 -60 0z" fill="${red}"/><path d="M${i * 60} 46q30 44 60 0" fill="none" stroke="#e9c46a" stroke-width="6"/>`)}<path d="M4 236q34 20 62 -2M476 236q-34 20 -62 -2" stroke="#e9c46a" stroke-width="7" fill="none"/><rect y="408" width="480" height="72" fill="#1a1028"/><rect y="406" width="480" height="5" fill="#e9c46a"/>${many(2, (j) => many(11, (i) => `<circle cx="${r(20 + i * 45 + j * 22 + d() * 6)}" cy="${434 + j * 26}" r="13" fill="${j ? "#0f0a1c" : "#33203f"}"/><path d="M${r(i * 45 + j * 22)} 480q22 -52 46 0z" fill="${j ? "#0f0a1c" : "#33203f"}"/>`))}`; } }),
  /* Two shopping bags, the same as an expense of that type has: a market or a mall anywhere */
  shop: () => {
    const ground = fill([[0, "#4f3a78"], [0.45, "#9a5a7c"], [1, "#e8906f"]]);
    const red = fill([[0, "#d4553a"], [1, "#bb3a26"]]), teal = fill([[0, "#2b8580"], [1, "#1d6670"]]);
    const loop = (x, y, w, h, c, k = 9) => `<path d="M${x} ${y}V${y - h * 0.45}Q${x} ${y - h} ${x + w / 2} ${y - h}T${x + w} ${y - h * 0.45}V${y}" fill="none" stroke="${c}" stroke-width="${k}" stroke-linecap="round"/>`;
    const eye = (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="#fdf0d8"/>`;
    const star = Array.from({ length: 10 }, (_, i) => { const a = (Math.PI * i) / 5 - Math.PI / 2; const k = i % 2 ? 11 : 26; return `${r(166 + Math.cos(a) * k)} ${r(302 + Math.sin(a) * k)}`; }).join("L");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>${defs.join("")}<filter id="soft" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="9"/></filter><radialGradient id="warm"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".34"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></radialGradient></defs>
      <rect width="480" height="480" fill="${ground}"/><circle cx="220" cy="250" r="230" fill="url(#warm)"/><ellipse cx="246" cy="420" rx="176" ry="15" fill="#4a2036" opacity=".55" filter="url(#soft)"/>
      ${loop(286, 184, 66, 74, "#17565e")}<path d="M266 176H388L394 412H266z" fill="${teal}"/><path d="M362 176h26l6 236h-28z" fill="#124e58" opacity=".6"/>${loop(290, 194, 66, 74, "#fdf0d8")}${eye(290, 196)}${eye(356, 196)}
      ${loop(122, 158, 86, 88, "#8f2a1e")}<path d="M100 150H288L294 424H96z" fill="${red}"/><path d="M258 150h30l6 274h-34z" fill="#8f2a1e" opacity=".6"/>${loop(116, 168, 90, 92, "#fdf0d8")}${eye(116, 170)}${eye(206, 170)}
      <circle cx="166" cy="302" r="43" fill="#fffaf0"/><path d="M${star}z" fill="#dba53a"/></svg>`;
    defs.length = 0;
    ids = 0;
    return svg;
  },
  /* The sun comes up out of the sea */
  sea: () => { const d = dice(44); return page({ seed: 36, sky: "dawn", sun: [240, 246, 46], clouds: 0.6, body: () => `<rect y="262" width="480" height="218" fill="${fill([[0, "#f3b48a"], [0.18, "#c98d92"], [0.5, "#5e7ca0"], [1, "#24507c"]])}"/>${many(70, () => { const y = 268 + d() ** 1.3 * 150; const w = 10 + d() * 40; return `<rect x="${r(240 + (d() - 0.5) * (70 + (y - 262) * 1.1) - w / 2)}" y="${r(y)}" width="${r(w)}" height="2.600" rx="1.300" fill="#fff0c2" opacity="${r(0.45 + d() * 0.5)}"/>`; })}<path d="M0 262L74 246Q100 240 118 262z" fill="#7b6f8e" opacity=".8"/>${boat(116, 312, 0.95)}<path d="M112 312V262l34 40z" fill="#fff2da"/><path d="M108 312V270l-22 34z" fill="#e8c8a4"/>${boat(376, 344, 1.15)}${person(360, 348, "#c5462f", 1)}${person(392, 348, "#e6a62e", 1)}<path d="M0 420q60 -16 120 0t120 0t120 0t120 0V480H0z" fill="#e8c9a0"/><path d="M0 420q60 -16 120 0t120 0t120 0t120 0" fill="none" stroke="#fffaf0" stroke-width="7"/><path d="M0 446q80 -12 160 0t160 0t160 0v34H0z" fill="#d6ae84"/>${person(176, 470, "#26345c", 1.5)}${person(204, 472, "#c5462f", 1.4)}<g fill="none" stroke="#3d3a5c" stroke-width="3" stroke-linecap="round"><path d="M330 150q8 -8 14 1q7 -9 15 -1M372 126q6 -6 11 1q5 -7 11 -1"/></g>` }); },
  "own-stop": () => map(MAP),
  "own-stop-dark": () => map(NIGHT_MAP),
};

for (const [name, draw] of Object.entries(DRAW)) {
  if (only.length && !only.includes(name)) continue;
  const file = name.startsWith("own-stop") ? `${name}.jpg` : `p-${name}.jpg`;
  const info = await sharp(Buffer.from(draw())).jpeg({ quality: 82, progressive: true, mozjpeg: true }).toFile(`${out}/${file}`);
  console.log(file, info.size);
}
// The open road is a part of the big scene of one: the car, the bends and the sun
if (!only.length || only.includes("road")) console.log("p-road.jpg", (await sharp("public/art/road.jpg").extract({ left: 360, top: 333, width: 840, height: 840 }).resize(S, S).jpeg({ quality: 82, progressive: true, mozjpeg: true }).toFile(`${out}/p-road.jpg`)).size);
