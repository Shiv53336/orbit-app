/**
 * The welcome's painted world (components/login/LittleWorld.tsx): a small planet that turns under four friends
 * out walking. Everything here only draws: no React, no clock of its own, so it can be tested and drawn frame by frame.
 *
 * The pictures are in public/welcome. The friends are painted in pieces (one sheet, friends.webp) and jointed here,
 * so every step is as smooth as the screen can draw and a foot that is down stays put on the ground.
 */
import type { HomePlace } from "./intro";

export type WorldArt = "world" | "far" | "near" | "clouds" | "friends" | "palm" | "oak" | "blossom" | "sails" | "balloon-1" | "balloon-2" | "balloon-3";
export const WORLD_ART: WorldArt[] = ["world", "friends", "near", "far", "clouds", "palm", "oak", "blossom", "sails", "balloon-1", "balloon-2", "balloon-3"];

/** How far the world is turned (degrees) when it opens with this place coming under the friends' feet */
const OPENS_AT: Record<HomePlace, number> = { palace: -62, tower: -236, pyramids: -286, pagoda: -322 };
export const opensAt = (place: HomePlace) => OPENS_AT[place];

/** Degrees a second at a stroll, and when hurrying on to the next question */
export const STROLL = 7;
export const HURRY = 58;

/** The friends' sizes, back to front of the line, and where in their step each one starts */
export const FRIEND_SIZE = [1.02, 1.02, 0.7, 1.1];
export const FIRST_STEP = [0.3, 0.05, 0.55, 0.78];
/** Where each friend stands, in degrees from the top of the world */
const FRIEND_AT = [-16.4, -5.6, 4.6, 15];
/** One figure unit, as a part of the world's radius; and so the world's radius in figure units */
const UNIT = 0.00185;
const STRIDE = 66;

/** Longer steps rather than quicker ones when the world is spun fast */
export const strideFor = (speed: number) => 1 + 0.9 * Math.max(0, Math.min(1, (Math.abs(speed) / STROLL - 1) / 5));

/** The steps after the world has turned by `degrees`: as much ground as went by, so no foot slides */
export function walkOn(steps: readonly number[], degrees: number, stride: number): number[] {
  const ground = (Math.abs(degrees) * Math.PI) / 180 / UNIT;
  return steps.map((s, i) => (s + ground / (STRIDE * FRIEND_SIZE[i] * stride)) % 1);
}

type Joint = "thighN" | "thighF" | "shinN" | "shinF" | "shoeN" | "shoeF" | "armN" | "armF" | "foreN" | "foreF" | "body" | "hair";
/** Where a painted piece goes: x, y (the ground is 0, up is negative) and its turn in radians */
type Place = [x: number, y: number, turn: number];

const LAYERS: Joint[] = ["armF", "foreF", "thighF", "shinF", "shoeF", "thighN", "shinN", "shoeN", "body", "hair", "armN", "foreN"];
/** Each piece on the sheet: left, width, height, and the joint it turns about */
const PIECE: Record<string, [left: number, w: number, h: number, jx: number, jy: number]> = {
  body: [0, 104, 124, 58, 112],
  hair: [104, 40, 60, 28, 10],
  thighF: [144, 24, 44, 12, 10],
  shinF: [168, 24, 44, 12, 10],
  thighN: [192, 24, 44, 12, 10],
  shinN: [216, 24, 44, 12, 10],
  shoe: [240, 26, 20, 8, 10],
  armF: [266, 20, 36, 10, 9],
  foreF: [286, 20, 36, 10, 9],
  armN: [306, 20, 36, 10, 9],
  foreN: [326, 20, 36, 10, 9],
};
/** Pixels to a unit on the sheet, and the height of one friend's row */
const SHEET = { k: 2.6, row: 126 };

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const clamp = (u: number) => Math.max(0, Math.min(1, u));

/**
 * One friend mid-step. `size` of the friend, `p` how far through the step (0 to 1: the near foot lands at 0),
 * `stride` the ground one whole step covers. A foot is down for six tenths of the step and moves back exactly
 * as fast as the ground does; the knee is worked out from the hip and the ankle.
 */
export function pose(size: number, p: number, stride: number): Record<Joint, Place> {
  const out = {} as Record<Joint, Place>;
  const S = size;
  const thigh = 24 * S;
  const shin = 24 * S;
  const reach = stride * 0.3;
  const hip = -(45.4 * S - 0.95 * S * Math.cos(TAU * 2 * (p - 0.05)));
  const smooth = (u: number) => u * u * (3 - 2 * u);

  /** The ankle and the shoe's tilt (toe up is less than 0) */
  const ankle = (q: number): Place => {
    let x: number;
    let y = 0;
    let tilt: number;
    if (q < 0.6) {
      x = reach - (2 * reach * q) / 0.6;
      tilt = q < 0.1 ? -0.3 * (1 - smooth(q / 0.1)) : q < 0.34 ? 0 : 0.72 * Math.pow((q - 0.34) / 0.26, 1.8);
    } else {
      // Swinging forward: leaves and meets the ground at the ground's own speed, so nothing jerks
      const u = (q - 0.6) / 0.4;
      const m = ((-2 * reach) / 0.6) * 0.4;
      x = (2 * u ** 3 - 3 * u * u + 1) * -reach + (u ** 3 - 2 * u * u + u) * m + (-2 * u ** 3 + 3 * u * u) * reach + (u ** 3 - u * u) * m;
      tilt = 0.72 - 1.02 * smooth(clamp(u * 1.05));
      y = -S * 4.2 * Math.sin(Math.PI * u) ** 2;
    }
    const toe = 8.5 * S;
    let ax = x;
    let ay = y - 3.2 * S;
    if (tilt > 0) {
      ax += toe - toe * Math.cos(tilt);
      ay -= toe * Math.sin(tilt);
    } else ay -= 2 * S * Math.sin(-tilt);
    return [ax, ay, tilt];
  };

  for (const [side, q] of [["N", p], ["F", p + 0.5]] as const) {
    const [fx, fy, tilt] = ankle(q - Math.floor(q));
    const dy = fy - hip;
    const d = Math.min(Math.hypot(fx, dy), (thigh + shin) * 0.9985);
    const t = Math.atan2(fx, dy) + Math.acos((thigh * thigh + d * d - shin * shin) / (2 * thigh * d));
    const kx = Math.sin(t) * thigh;
    const ky = hip + Math.cos(t) * thigh;
    const s = Math.atan2(fx - kx, fy - ky);
    out[`thigh${side}`] = [0, hip, -t];
    out[`shin${side}`] = [kx, ky, -s];
    out[`shoe${side}`] = [kx + Math.sin(s) * shin, ky + Math.cos(s) * shin, tilt];
  }

  const lean = 0.035 + 0.012 * Math.sin(TAU * 2 * p);
  const swing = Math.min(0.62, (0.4 * stride) / (STRIDE * S));
  // Each arm goes with the other side's leg
  for (const [side, q, x, y] of [["N", p + 0.52, -1, -34], ["F", p + 0.02, 3, -32]] as const) {
    const s = swing * Math.cos(TAU * q) + 0.04;
    const bend = 0.42 + 0.22 * Math.cos(TAU * (q - 0.06));
    const sx = x * S + 34 * S * lean;
    const sy = hip + y * S;
    out[`arm${side}`] = [sx, sy, -s];
    out[`fore${side}`] = [sx + Math.sin(s) * 17 * S, sy + Math.cos(s) * 17 * S, -(s + bend)];
  }
  out.body = [0, hip, lean];
  out.hair = [2 * S + 57 * S * lean, hip - 57 * S, 0.1 * Math.sin(TAU * 2 * (p - 0.18)) + 0.05];
  return out;
}

/** Trees and the windmill's sails: which, where round the world, how large, and how slowly they sway (seconds) */
const GROVE: [art: WorldArt, at: number, size: number, sway: number][] = [
  ["palm", 106, 0.72, 3.9],
  ["palm", 132, 0.8, 4.6],
  ["oak", 89.5, 0.72, 4.4],
  ["oak", 38, 0.62, 5],
  ["oak", 235, 0.7, 4.2],
  ["oak", 250.5, 0.78, 4.8],
  ["sails", 222, 0.92, 0],
  ["palm", 297, 0.7, 4.1],
  ["palm", 304, 0.86, 4.7],
  ["blossom", 319.5, 0.8, 4.3],
  ["blossom", 337, 0.66, 4.9],
  ["blossom", 346, 0.52, 4],
  ["oak", 84, 0.5, 3.8],
];
/** Across and up from the top of the world, drift, and width: all in the world's radius */
const BALLOONS = [
  [-0.74, -0.93, 0.006, 0.36],
  [0.58, -0.9, 0.004, 0.26],
  [-0.04, -0.72, 0.003, 0.21],
];
const BIRDS = [
  [0, 0, 1],
  [-0.13, 0.05, 0.9],
  [-0.12, -0.05, 0.92],
  [-0.27, 0.09, 0.8],
  [-0.25, -0.1, 0.84],
];

/** The world picture's side, in the world's radius */
const PICTURE = 4.0323;

/** A CSS timing curve as a function */
export function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const at = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const t = (lo + hi) / 2;
      if (at(t, x1, x2) < x) lo = t;
      else hi = t;
    }
    return at((lo + hi) / 2, y1, y2);
  };
}
const ease = bezier(0.25, 0.1, 0.25, 1);
const slide = bezier(0.3, 0.7, 0.2, 1);
const inOut = bezier(0.42, 0, 0.58, 1);
const there = (t: number, from: number, long: number, curve = ease) => curve((t - from) / long);
const swayAt = (t: number, period: number) => {
  const f = (t / period) % 2;
  return inOut(f < 1 ? f : 2 - f);
};

export interface WorldView {
  /** The canvas, in CSS pixels */
  w: number;
  h: number;
  /** The world's radius, and where its top stands */
  r: number;
  x: number;
  ground: number;
  /** A laptop: the words stand beside the world, so its foot stays in view */
  wide: boolean;
}
export interface WorldMoment extends WorldView {
  /** How far the world has turned (degrees), and where it stood when it opened */
  turn: number;
  start: number;
  /** A running clock, for what moves by itself (seconds) */
  t: number;
  /** Seconds since day broke, and since the friends set out; 0 is not yet */
  day: number;
  out: number;
  steps: readonly number[];
  stride: number;
  /** 1 walking on, -1 walking back */
  facing: 1 | -1;
}

/**
 * Where the world stands. `panel`: the height the question's panel covers at the bottom of a phone, 0 on the
 * welcome itself and on a laptop. The four friends always stay in sight above the panel.
 */
export function worldView(w: number, h: number, wide: boolean, panel = 0): WorldView {
  if (wide) return { w, h, r: Math.min(0.25 * w, 0.46 * h), x: 0.72 * w, ground: 0.46 * h, wide };
  const r = Math.min(0.8 * w, 0.37 * h);
  if (!panel) return { w, h, r, x: w / 2, ground: 0.57 * h, wide };
  const free = Math.max(120, h - panel);
  const small = Math.min(r, free * 0.8);
  return { w, h, r: small, x: w / 2, ground: free - small * 0.2, wide };
}

type Art = Partial<Record<WorldArt, CanvasImageSource | null>>;
type Ctx = CanvasRenderingContext2D;

function wash(c: Ctx, stops: [number, string][], ...at: number[]): CanvasGradient {
  const g = at.length === 4 ? c.createLinearGradient(at[0], at[1], at[2], at[3]) : c.createRadialGradient(at[0], at[1], at[2], at[3], at[4], at[5]);
  for (const [s, k] of stops) g.addColorStop(s, k);
  return g;
}

function friend(c: Ctx, sheet: CanvasImageSource, row: number, p: number, stride: number) {
  const S = FRIEND_SIZE[row];
  const at = pose(S, p, STRIDE * S * stride);
  for (const shoe of [at.shoeN, at.shoeF]) {
    const up = Math.max(0, -shoe[1] - 3 * S);
    c.fillStyle = `rgba(58,44,26,${Math.max(0, 0.26 - up * 0.022)})`;
    c.beginPath();
    c.ellipse(shoe[0] + 3 * S, 1, Math.max(0, 11 - up * 0.25) * S, 2.6 * S, 0, 0, TAU);
    c.fill();
  }
  for (const l of LAYERS) {
    if (l === "hair" && row !== 1) continue; // only she has long hair
    const [left, w, h, jx, jy] = PIECE[l.startsWith("shoe") ? "shoe" : l];
    const [x, y, turn] = at[l];
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.drawImage(sheet, left * SHEET.k, row * SHEET.row * SHEET.k, w * SHEET.k, h * SHEET.k, -jx, -jy, w, h);
    c.restore();
  }
}

/** The whole picture, once. A picture still on its way is left out and turns up in a later frame. */
export function paintWorld(c: Ctx, art: Art, m: WorldMoment) {
  const { w: W, h: H, r, x: X, ground, wide, turn, t, day, out } = m;
  c.globalAlpha = 1;
  c.imageSmoothingQuality = "high";
  const [s1, s2] = wide ? [0.64, 0.9] : [0.58, 0.72];
  c.fillStyle = wash(c, [[0, "#cfe0e6"], [0.34, "#e9e6da"], [s1, "#f8ead2"], [s2, "#fbf4e6"]], 0, 0, 0, H);
  c.fillRect(0, 0, W, H);
  if (day <= 0) return;
  const shown = there(day, 0.1, 1);

  // The sun, and the clouds that pass it
  c.save();
  c.globalAlpha = shown;
  c.translate(X + r * 0.34, ground - r * 0.8);
  c.fillStyle = wash(c, [[0, "rgba(255,236,186,.95)"], [0.18, "rgba(255,228,168,.55)"], [0.5, "rgba(255,226,170,.2)"], [1, "rgba(255,226,170,0)"]], 0, 0, 0, 0, 0, r * 0.95);
  c.fillRect(-r, -r, 2 * r, 2 * r);
  c.fillStyle = "#fff6d8";
  c.beginPath();
  c.arc(0, 0, r * 0.115, 0, TAU);
  c.fill();
  c.restore();
  if (art.clouds) {
    c.globalAlpha = shown * 0.8;
    const h = r * 0.34;
    const w = (h * 2200) / 240;
    const y = wide ? 0.09 * H : ground - 0.37 * H * (r / Math.min(0.8 * W, 0.37 * H));
    for (let x = -(((t * w) / 160) % w); x < W; x += w) c.drawImage(art.clouds, x, y, w, h);
  }

  // The world: misty places far off, the world itself, its trees, and the light on it
  c.save();
  c.translate(X, ground + r);
  c.globalAlpha = shown;
  c.fillStyle = wash(c, [[0.66, "rgba(255,240,206,.95)"], [0.8, "rgba(255,240,206,.35)"], [1, "rgba(255,240,206,0)"]], 0, 0, 0, 0, 0, r * 1.5);
  c.beginPath();
  c.arc(0, 0, r * 1.5, 0, TAU);
  c.fill();
  const disc = (name: WorldArt, degrees: number, scale: number) => {
    const img = art[name];
    if (!img) return;
    const s = r * PICTURE * scale;
    c.save();
    c.rotate(degrees * RAD);
    c.drawImage(img, -s / 2, -s / 2, s, s);
    c.restore();
  };
  disc("far", turn * 0.55 - 9, 1.035);
  disc("world", turn, 1);
  const edge = Math.min(100, 62 + (W / r - 1.3) * 14); // further round than this is out of sight
  for (const [name, at, size, sway] of GROVE) {
    const img = art[name];
    const from = ((((at + turn + 180) % 360) + 360) % 360) - 180;
    if (!img || Math.abs(from) > edge) continue;
    // Width, height and foot of each picture, 372 to the world's radius
    const [w, h, fx, fy] = name === "palm" ? [150, 200, 72, 190] : name === "sails" ? [130, 130, 65, 139] : [130, 150, 65, 142];
    const k = (r / 372) * size;
    c.save();
    c.rotate(from * RAD);
    c.translate(0, -r + r * 0.003);
    c.scale(k, k);
    if (name === "sails") {
      c.translate(0, -74);
      c.rotate((t / 11) * TAU);
      c.translate(0, 74);
    } else c.rotate((-1.7 + 4 * swayAt(t, sway)) * RAD);
    c.drawImage(img, -fx, -fy, w, h);
    c.restore();
  }
  c.fillStyle = wash(c, [[0, "rgba(255,240,200,.28)"], [0.34, "rgba(255,240,200,0)"], [0.52, "rgba(20,33,61,0)"], [1, "rgba(20,33,61,.2)"]], -r * 0.32, -r * 0.84, 0, -r * 0.32, -r * 0.84, r * 1.955);
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();

  // The four friends, then the flowers in front of them
  const sheet = art.friends;
  if (out > 0 && sheet) {
    const from = -46 * (1 - there(out, 0, 1.3, slide));
    c.globalAlpha = there(out, 0, 0.6);
    FRIEND_AT.forEach((at, i) => {
      c.save();
      c.rotate(at * RAD);
      c.translate(from, -r);
      c.scale(r * UNIT * m.facing, r * UNIT);
      friend(c, sheet, i, m.steps[i], m.stride);
      c.restore();
    });
    c.globalAlpha = shown;
  }
  disc("near", turn * 1.16, 1.012);
  c.restore();

  if (out > 0) {
    c.globalAlpha = there(out, 0.4, 1.4);
    BALLOONS.forEach(([ax, ay, drift, size], i) => {
      const img = art[`balloon-${i + 1}` as WorldArt];
      if (!img) return;
      const span = r * 3.4;
      const gone = (((ax * r - (turn - m.start) * drift * r) % span) + span) % span;
      const w = r * size;
      const h = w * 1.32;
      c.save();
      c.translate(X + (gone > span / 2 ? gone - span : gone), ground + ay * r + Math.sin(t * 0.7 + i * 2) * r * 0.022 + h / 2);
      c.rotate(Math.sin(t * 0.5 + i) * 2 * RAD);
      c.drawImage(img, -w / 2, -h / 2, w, h);
      c.restore();
    });
    BIRDS.forEach(([bx, by, size], i) => {
      const span = r * 3.6;
      const x = ((t * r * 0.1 + bx * r + span) % span) - span * 0.45;
      const k = (size * r) / 300;
      c.save();
      c.translate(X + x + r * 0.05, ground - r * (0.7 + by) + Math.sin(t * 1.3 + i) * r * 0.012 + r * 0.033);
      c.scale(k, k);
      c.fillStyle = "#39465c";
      c.beginPath();
      c.ellipse(0, 0.5, 6, 1.9, 0, 0, TAU);
      c.fill();
      c.scale(1, 1 - 1.75 * swayAt(t + i * 0.13, 0.42));
      c.fillStyle = "#46536b";
      c.beginPath();
      for (const side of [1, -1]) {
        c.moveTo(0, 0.4);
        c.bezierCurveTo(-3 * side, -3, -7 * side, -5, -14 * side, -5.5);
        c.bezierCurveTo(-9 * side, -2.5, -6 * side, -0.5, -3 * side, 1.2);
      }
      c.fill();
      c.restore();
    });
  }

  // The page's own paper comes up over the foot of the world, for the buttons to stand on
  const y = wide ? 0.66 * H : ground + r * 0.16;
  const q = H - y;
  if (q > 0) {
    const [half, full] = wide ? [0.2 * H, 0.3 * H] : [Math.min(0.15 * H, 135), Math.min(0.2 * H, 175)];
    c.globalAlpha = there(day, 0.1, 0.8);
    c.fillStyle = wash(c, [[0, "rgba(251,244,230,0)"], [Math.min(0.98, half / q), "rgba(251,244,230,.86)"], [Math.min(1, full / q), "#fbf4e6"]], 0, y, 0, H);
    c.fillRect(0, y, W, q + 1);
  }
  c.globalAlpha = 1;
}
