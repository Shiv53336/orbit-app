/**
 * The welcome's painted world (components/login/LittleWorld.tsx): a small planet that turns under four friends
 * out walking. It opens at night: the ring of the Orbit mark grows into the world's edge, the mark's moon sets, and its gold
 * heart sinks and comes up again as the sun. Everything here only draws: no React, no clock of its own, so it can be tested and drawn frame by frame.
 *
 * The pictures are in public/welcome. The friends are painted in pieces (one sheet, friends.webp) and jointed here,
 * so every step is as smooth as the screen can draw and a foot that is down stays put on the ground.
 */
import type { HomePlace } from "./intro";
import { SPLASH_RING, TURN_MS } from "./splashTurn";

export type WorldArt = "world" | "far" | "near" | "friends" | "palm" | "oak" | "blossom" | "sails" | "balloon-1" | "balloon-2" | "balloon-3" | "night" | "lights" | "dawn-clouds";
export const WORLD_ART: WorldArt[] = ["world", "night", "friends", "lights", "near", "far", "dawn-clouds", "palm", "oak", "blossom", "sails", "balloon-1", "balloon-2", "balloon-3"];
/** What the night opens with: the mark waits for these */
export const FIRST_ART: WorldArt[] = ["world", "night", "friends", "near"];

/** Only the night is drawn with these: they go once it is morning, and a picture that starts as the day never has them */
export const NIGHT_ART: WorldArt[] = ["night", "lights"];

/** How far the world is turned (degrees) when it opens with this place coming under the friends' feet */
const OPENS_AT: Record<HomePlace, number> = { palace: -62, tower: -236, pyramids: -286, pagoda: -322 };
export const opensAt = (place: HomePlace) => OPENS_AT[place];

/**
 * The opening, in seconds from its first moment. The mark's lap ends at LAP and waits at HOLD for the pictures; the ring
 * grows, DAWN is when the sun starts up (a tap goes straight there), it is light enough for dark icons at LIGHT, and the
 * words and buttons come in at WORDS. FULL_DAY is any time after it is all over.
 */
export const HOLD = 1.2;
/** The mark's lap has all but come to rest: from here it turns on if the pictures are not in */
export const LAPPED = 1;
export const DAWN = 2.1;
export const LIGHT = 2.7;
export const WORDS = 3.05;
/** Nothing of the night is drawn from here on */
export const MORNING = 4;
export const FULL_DAY = 99;

/** Where the opening is after `passed` more seconds: the mark waits at HOLD until the pictures are in, and a tap goes to DAWN and on from there. */
export function openingAfter(opening: number, passed: number, ready: boolean, skip: boolean): number {
  if (opening >= FULL_DAY) return opening;
  const next = ready || skip ? opening + passed : Math.min(HOLD, opening + passed);
  return skip ? Math.max(DAWN, next) : next;
}

/**
 * The mark while the pictures are still on their way: after its lap it turns on, and once they are in it comes to rest a
 * whole number of turns further, so the opening goes on from exactly the place it always does. `to`: where it will rest.
 */
export interface MarkTurn {
  turn: number;
  speed: number;
  to: number | null;
}
export const MARK_AT_REST: MarkTurn = { turn: 0, speed: 0, to: null };
/** As fast as its lap, in degrees a second */
const MARK_SPEED = 260;
/** The opening goes on once the mark has no more than this left to turn: its ring is still closing by then */
export const MARK_NEARLY = 90;

export function turnMark(m: MarkTurn, dt: number, waiting: boolean): MarkTurn {
  if (!waiting && !m.turn) return MARK_AT_REST;
  let to = m.to;
  if (waiting) to = null;
  else if (to === null) {
    to = Math.ceil(m.turn / 360) * 360;
    if (to - m.turn < m.speed / 4) to += 360; // too near to slow down for
  }
  const faster = m.speed + (MARK_SPEED - m.speed) * Math.min(1, dt * 6);
  const speed = to === null ? faster : Math.min(faster, 4 * (to - m.turn) + 20);
  const turn = m.turn + speed * dt;
  return to !== null && turn >= to - 0.2 ? MARK_AT_REST : { turn, speed, to };
}
/** What the mark still has to turn before it rests */
export const markLeft = (m: MarkTurn): number => (m.to === null ? 0 : m.to - m.turn);

/** Degrees a second at a stroll, and when hurrying on as sign-in comes in */
export const STROLL = 7;
export const HURRY = 58;

/** The friends' sizes, back to front of the line, and where in their step each one starts */
export const FRIEND_SIZE = [1.02, 1.02, 0.7, 1.1];
export const FIRST_STEP = [0.3, 0.05, 0.55, 0.78];
/** Where each friend stands, in degrees from the top of the world */
const FRIEND_AT = [-20.5, -7.2, 5.4, 18.6];
/** One figure unit, as a part of the world's radius */
export const UNIT = 0.00185 * 1.26;
const STRIDE = 66;

/** Longer steps rather than quicker ones when the world is spun fast */
export const strideFor = (speed: number) => 1 + 0.9 * Math.max(0, Math.min(1, (Math.abs(speed) / STROLL - 1) / 5));

/** The steps after the world has turned by `degrees`: as much ground as went by, so no foot slides */
export function walkOn(steps: readonly number[], degrees: number, stride: number): number[] {
  const ground = (Math.abs(degrees) * Math.PI) / 180 / UNIT;
  return steps.map((s, i) => (s + ground / (STRIDE * FRIEND_SIZE[i] * stride)) % 1);
}

/** With nobody touching it the world comes to rest after this many seconds, and takes this long to slow down and to set off again */
export const REST_AFTER = 30;
const SLOWS_IN = 3;
const SETS_OFF_IN = 0.8;
/** How fast everything moves, from 1 at a stroll to 0 at rest, `dt` seconds on */
export const paceAfter = (pace: number, dt: number, resting: boolean): number => (resting ? Math.max(0, pace - dt / SLOWS_IN) : Math.min(1, pace + dt / SETS_OFF_IN));

/** On a slow phone the picture gets a little softer before it gets jerky */
export const SHARPEST = 2;
export const SOFTEST = 1.25;
/** How sharp the picture is, in canvas pixels to a CSS pixel, and how much of the last while its frames came late (0 to 1) */
export interface Sharpness {
  sharp: number;
  late: number;
}
/** After a frame that took `gap` ms. A very late one counts for more, or the slowest phones would be the last to be helped, and they go all the way at once. */
export function sharpnessAfter({ sharp, late }: Sharpness, gap: number): Sharpness {
  const kept = 0.95 ** Math.max(1, gap / 50);
  const now = late * kept + (gap > 24 ? 1 - kept : 0);
  if (now <= 0.6 || sharp <= SOFTEST) return { sharp, late: now };
  return { sharp: gap > 100 ? SOFTEST : Math.max(SOFTEST, sharp - 0.25), late: 0 };
}

type Joint = "thighN" | "thighF" | "shinN" | "shinF" | "shoeN" | "shoeF" | "armN" | "armF" | "foreN" | "foreF" | "body" | "hair";
/** Where a painted piece goes: x, y (the ground is 0, up is negative) and its turn in radians */
type Place = [x: number, y: number, turn: number];

const LAYERS: Joint[] = ["armF", "foreF", "thighF", "shinF", "shoeF", "thighN", "shinN", "shoeN", "body", "hair", "armN", "foreN"];
/** Each piece on the sheet: left, width, height, and the joint it turns about */
const PIECE: Record<string, [left: number, w: number, h: number, jx: number, jy: number]> = {
  body: [0, 104, 134, 58, 112],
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
/** Pixels to a unit on the sheet, the height of one friend's row in units, and the sheet's own size in pixels */
const SHEET = { k: 3.6, row: 136, w: 1245, h: 1958 };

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
/** Across and up from the top of the world, and width: all in the world's radius */
const BALLOONS = [
  [-0.9, -0.78, 0.33],
  [0.8, -0.8, 0.21],
  [-0.2, -0.72, 0.19],
];
/** How fast they pass, in the world's radius for each degree it turns */
const BALLOON_DRIFT = 0.0045;
const BIRDS = [
  [0, 0, 1],
  [-0.13, 0.05, 0.9],
  [-0.12, -0.05, 0.92],
  [-0.27, 0.09, 0.8],
  [-0.25, -0.1, 0.84],
];

/** The world picture's side, in the world's radius */
const PICTURE = 4.0323;

/** The big round pictures: their side in their own pixels, and the part of them that is painted (left, top, width, height). The rest is empty */
const ROUND: Partial<Record<WorldArt, { side: number; cut: [number, number, number, number] }>> = {
  world: { side: 2800, cut: [398, 322, 1986, 2068] },
  near: { side: 2300, cut: [598, 598, 1104, 1104] },
  far: { side: 2000, cut: [282, 316, 1398, 1386] },
  lights: { side: 1500, cut: [232, 292, 970, 992] },
};
/** The friends' pieces turn all the time, so they are kept this much sharper than they are drawn */
const TO_TURN = 1.3;

/** What to unpack of a picture (left, top, width, height in its own pixels), and how large */
export interface ArtFit {
  cut: [number, number, number, number];
  w: number;
  h: number;
}
/**
 * How a picture is unpacked for a screen of `w` by `h` that is drawn `sharp`: whole they take 110 MB. The round ones without
 * their empty edges, and neither they nor the friends larger than they are drawn, on the phone turned on its side too.
 * Undefined: as it is.
 */
export function artFit(name: WorldArt, w: number, h: number, sharp: number): ArtFit | undefined {
  const r = Math.max(...[false, true].flatMap((wide) => [worldView(w, h, wide).r, worldView(h, w, wide).r]));
  // A little less than it has is not worth painting it again
  const scale = (need: number, has: number) => (need < has * 0.95 ? need / has : 1);
  if (name === "friends") {
    const k = scale(r * UNIT * sharp * TO_TURN, SHEET.k);
    return k < 1 ? { cut: [0, 0, SHEET.w, SHEET.h], w: Math.ceil(SHEET.w * k), h: Math.ceil(SHEET.h * k) } : undefined;
  }
  const round = ROUND[name];
  if (!round) return undefined;
  const k = scale(r * PICTURE * sharp, round.side);
  return { cut: round.cut, w: Math.ceil(round.cut[2] * k), h: Math.ceil(round.cut[3] * k) };
}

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
const lapEase = bezier(0.3, 0, 0.2, 1);
const grow = bezier(0.55, 0, 0.15, 1);
const sink = bezier(0.5, 0, 0.8, 0.6);
const rise = bezier(0.15, 0.6, 0.25, 1);
const moonset = bezier(0.45, 0, 0.6, 1);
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
  /** Where the opening is (seconds, see WORDS), and how long the first pictures have been in: they come up out of the navy */
  opening: number;
  shown: number;
  /** How far the mark has turned on while it waited (degrees, see turnMark) */
  mark?: number;
  steps: readonly number[];
  stride: number;
  /** How far round the mark was as it came over from the starting screen (degrees, lib/splashTurn.ts) */
  came: number;
  /** 1 walking on, -1 walking back */
  facing: 1 | -1;
}

/** Where the world stands: under the headline on a phone, to the right of the words on a laptop. */
export function worldView(w: number, h: number, wide: boolean): WorldView {
  if (wide) return { w, h, r: Math.min(0.25 * w, 0.46 * h), x: 0.72 * w, ground: 0.46 * h, wide };
  const r = Math.min(0.8 * w, 0.37 * h);
  return { w, h, r, x: w / 2, ground: 0.57 * h, wide };
}

type Art = Partial<Record<WorldArt, CanvasImageSource | null>>;
type Ctx = CanvasRenderingContext2D;
type Rgb = readonly [number, number, number];

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (k: Rgb, a = 1) => `rgba(${Math.trunc(k[0])},${Math.trunc(k[1])},${Math.trunc(k[2])},${a})`;

function wash(c: Ctx, stops: [number, string][], ...at: number[]): CanvasGradient {
  const g = at.length === 4 ? c.createLinearGradient(at[0], at[1], at[2], at[3]) : c.createRadialGradient(at[0], at[1], at[2], at[3], at[4], at[5]);
  for (const [s, k] of stops) g.addColorStop(s, k);
  return g;
}

/** A copy of the friends in the blue of the night, laid over them until the sun is up */
export function nightCopy(sheet: ImageBitmap | HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement | null {
  const copy = document.createElement("canvas");
  copy.width = "naturalWidth" in sheet ? sheet.naturalWidth : sheet.width;
  copy.height = "naturalHeight" in sheet ? sheet.naturalHeight : sheet.height;
  const c = copy.getContext("2d");
  if (!c) return null;
  c.drawImage(sheet, 0, 0);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = "rgb(18,26,72)";
  c.fillRect(0, 0, copy.width, copy.height);
  return copy;
}

/** `night`: the copy above, laid over with this strength */
function friend(c: Ctx, sheet: CanvasImageSource, row: number, p: number, stride: number, night: CanvasImageSource | null, dim: number) {
  const S = FRIEND_SIZE[row];
  const at = pose(S, p, STRIDE * S * stride);
  // The sheet may have been unpacked smaller than it is (artFit), and its night copy with it
  const k = (SHEET.k * ((sheet as { width?: number }).width || SHEET.w)) / SHEET.w;
  // The sun is low behind them, so their shadows come long towards us
  c.save();
  c.transform(1, 0, -0.55, 1, 0, 0);
  c.fillStyle = wash(c, [[0, "rgba(62,52,66,.28)"], [1, "rgba(62,52,66,0)"]], 0, 0, 0, 40 * S);
  c.beginPath();
  c.moveTo(-12 * S, 0);
  c.bezierCurveTo(-17 * S, 14 * S, -15 * S, 30 * S, -9 * S, 40 * S);
  c.lineTo(9 * S, 40 * S);
  c.bezierCurveTo(15 * S, 30 * S, 17 * S, 14 * S, 14 * S, 0);
  c.fill();
  c.restore();
  for (const shoe of [at.shoeN, at.shoeF]) {
    const up = Math.max(0, -shoe[1] - 3 * S);
    c.fillStyle = `rgba(58,44,40,${Math.max(0, 0.34 - up * 0.026)})`;
    c.beginPath();
    c.ellipse(shoe[0] + 2 * S, 1.4, Math.max(0, 11 - up * 0.25) * S, 2.4 * S, 0, 0, TAU);
    c.fill();
  }
  for (const l of LAYERS) {
    if (l === "hair" && row !== 1) continue; // only she has long hair
    const [left, w, h, jx, jy] = PIECE[l.startsWith("shoe") ? "shoe" : l];
    const [x, y, turn] = at[l];
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    const piece = (from: CanvasImageSource) => c.drawImage(from, left * k, row * SHEET.row * k, w * k, h * k, -jx, -jy, w, h);
    piece(sheet);
    if (night && dim > 0) {
      c.globalAlpha = dim;
      piece(night);
      c.globalAlpha = 1;
    }
    c.restore();
  }
}

/** The mark's lap at the start of the opening, in seconds, and its ring's radius in px */
const LAP = 1.15;
const RING = 59.7;

/**
 * The mark at `T` seconds: `up` is how far it has come from the middle of the screen, where the app starts with it, to its
 * place in the sky (0 to 1), and `turn` how far it still has to go round (degrees, 0 or less). It starts at the pace it was
 * already turning, from where it was, and comes to rest upright.
 */
export function markAt(T: number, from: number): { up: number; turn: number } {
  const u = clamp(T / LAP);
  const pace = (360 / TURN_MS) * 1000 * LAP;
  // To upright, and far enough that it never has to turn back on the way
  let far = 360 - (((from % 360) + 360) % 360);
  if (far < pace / 3) far += 360;
  const gone = far * u * u * (3 - 2 * u) + pace * u * (1 - u) ** 2;
  return { up: lapEase(u), turn: gone - far };
}

/** The gap in the mark's ring, as angles: the same mark as public/icons/icon.svg */
const RING_FROM = Math.atan2(-8.49, 15.96);
const RING_TO = Math.atan2(-18.07, -0.63) + TAU;
/** The radius of the mark's gold heart, in px, on the same scale as RING */
const HEART = 33.6;

/** The colour of the page's own paper as morning comes: night blue, violet, peach, then cream */
function paper(day: number): Rgb {
  const night: Rgb = [16, 24, 58];
  const violet: Rgb = [88, 70, 118];
  const peach: Rgb = [238, 184, 160];
  if (day < 0.38) return mix(night, violet, day / 0.38);
  if (day < 0.68) return mix(violet, peach, (day - 0.38) / 0.3);
  return mix(peach, [251, 244, 230], (day - 0.68) / 0.32);
}

/**
 * The whole picture, once. A picture still on its way is left out and turns up in a later frame. It is drawn from the front
 * to the back where the light needs it: first the world, then the night laid over only what is drawn, then the sky behind.
 */
export function paintWorld(c: Ctx, art: Art, m: WorldMoment, friendsNight: CanvasImageSource | null = null) {
  const { w: W, h: H, r, x: X, ground, wide, turn, t, opening: T } = m;
  const middle = ground + r;
  /** How far the light has spread, and how much of the night is left */
  const lit = there(T, 2.15, 1.55, inOut);
  const dark = 1 - there(T, 2.15, 1.75, inOut);
  const open = there(Math.min(T, m.shown), 0, 0.75, inOut);
  /** The mark's middle and its size, on its way up from the middle of the screen, and where the sun ends up */
  const { up: lap, turn: lapLeft } = markAt(T, m.came);
  const markX = W / 2;
  const markY = (0.5 + ((wide ? 0.3 : 0.235) - 0.5) * lap) * H;
  const big = SPLASH_RING / RING + (Math.min(1.25, Math.max(1, H / 900)) - SPLASH_RING / RING) * lap;
  const sunX = X + r * 0.36;
  const sunY = ground - r * (wide ? 0.5 : 0.47);
  const sunR = r * 0.135;

  c.save();
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
  c.clearRect(0, 0, W, H);
  c.imageSmoothingQuality = "high";

  // The world: misty places far off, the world itself, its trees
  c.save();
  c.translate(X, middle);
  const disc = (name: WorldArt, degrees: number) => {
    const img = art[name];
    const round = ROUND[name];
    if (!img || !round) return;
    // Only its painted part is there (artFit): it goes where it was in the whole
    const [left, top, w, h] = round.cut;
    const k = (r * PICTURE) / round.side;
    c.save();
    c.rotate(degrees * RAD);
    c.drawImage(img, (left - round.side / 2) * k, (top - round.side / 2) * k, w * k, h * k);
    c.restore();
  };
  disc("far", turn * 0.55 - 9);
  disc("world", turn);
  const edge = Math.min(100, 62 + (W / r - 1.3) * 14); // further round than this is out of sight
  for (const [name, at, size, sway] of GROVE) {
    const img = art[name];
    const from = ((((at + turn + 180) % 360) + 360) % 360) - 180;
    if (!img || Math.abs(from) > edge) continue;
    // Width, height and foot of each picture, 372 to the world's radius
    const [w, h, fx, fy] = name === "palm" ? [200, 200, 97, 190] : name === "sails" ? [130, 130, 65, 139] : [130, 150, 65, 142];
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
  // Light falls across the world from the sun, and the side away from it stays cool
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = wash(c, [[0, "rgba(255,220,150,.30)"], [0.3, "rgba(255,222,160,.11)"], [0.55, "rgba(255,220,170,0)"], [0.72, "rgba(58,60,104,.05)"], [1, "rgba(48,50,98,.30)"]], r * 0.36, -r * 1.34, 0, r * 0.36, -r * 1.34, r * 2.1);
  c.beginPath();
  c.arc(0, 0, r * 1.7, 0, TAU);
  c.fill();
  c.globalCompositeOperation = "source-over";
  disc("near", turn * 1.1);
  c.restore();

  // Night lies over all of it until the light has spread out from the sun
  if (dark > 0) {
    const night = (a: number) => `rgba(16,24,72,${a})`;
    const q = Math.max(0.0001, lit);
    const edgeOf = Math.min(1, dark * 2);
    c.globalCompositeOperation = "source-atop";
    c.fillStyle =
      lit <= 0
        ? night(0.7)
        : wash(c, [[0, "rgba(255,196,120,0)"], [q * 0.45, "rgba(255,190,120,0)"], [q * 0.72, `rgba(255,150,96,${0.42 * edgeOf})`], [Math.min(0.98, q * 0.86 + 0.02), `rgba(120,70,120,${0.62 * edgeOf})`], [Math.min(1, q + 0.06), night(0.7)], [1, night(0.7)]], sunX, sunY, 0, sunX, sunY, Math.hypot(W, H) * 1.25);
    c.fillRect(0, 0, W, H);
    if (art.lights) {
      // The lamps in the windows go out as it gets light
      c.globalCompositeOperation = "lighter";
      c.save();
      c.translate(X, middle);
      c.globalAlpha = dark ** 2.6 * (0.92 + 0.08 * Math.sin(t * 3));
      disc("lights", turn);
      c.restore();
    }
  }

  // The four friends
  c.globalCompositeOperation = "source-over";
  const sheet = art.friends;
  if (sheet) {
    c.save();
    c.translate(X, middle);
    FRIEND_AT.forEach((at, i) => {
      c.save();
      c.rotate(at * RAD);
      c.translate(0, -r * 0.994);
      c.scale(r * UNIT * m.facing, r * UNIT);
      friend(c, sheet, i, m.steps[i], m.stride, friendsNight, 0.72 * (1 - there(T, 2.62 - i * 0.11, 0.8, inOut)));
      c.restore();
    });
    c.restore();
  }

  // Behind it all, from the nearest back to the farthest: clouds, sun, its glow, the night, the day
  c.globalCompositeOperation = "destination-over";
  const clouds = art["dawn-clouds"];
  if (clouds && lit > 0) {
    c.globalAlpha = lit * 0.92;
    const h = r * 0.4;
    const w = (h * 1500) / 170;
    for (let x = -(((t * r * 2.2) / 160) % w); x < W; x += w) c.drawImage(clouds, x, (wide ? 0.12 : 0.255) * H, w, h);
    c.globalAlpha = 1;
  }
  // The gold heart of the mark sinks behind the world, and comes up again as its sun
  const heart = HEART * big;
  const low = ground + r * 0.35;
  const risen = T >= DAWN + 0.02;
  const down = there(T, 1.3, 0.85, sink);
  const up = there(T, DAWN, 1.7, rise);
  const hot = there(T, 2.2, 1.9);
  const atX = risen ? sunX : markX + (sunX - markX) * down;
  const atY = risen ? low + (sunY - low) * up : markY + (low - markY) * down;
  const size = risen ? sunR * (1.25 - 0.25 * up) : heart + (sunR - heart) * down;
  c.fillStyle = risen ? wash(c, [[0, rgba(mix([255, 214, 120], [255, 252, 236], hot))], [0.82, rgba(mix([255, 180, 84], [255, 246, 212], hot))], [1, rgba(mix([255, 170, 84], [255, 240, 196], hot))]], atX, atY, 0, atX, atY, size) : "#e9c46a";
  c.beginPath();
  c.arc(atX, atY, size, 0, TAU);
  c.fill();
  if (T > 1.9) {
    c.globalAlpha = there(T, 1.9, 1.1);
    c.fillStyle = wash(c, [[0, "rgba(255,238,190,.95)"], [0.1, rgba(mix([255, 150, 80], [255, 226, 160], hot), 0.72)], [0.3, rgba(mix([255, 120, 90], [255, 216, 160], hot), 0.36)], [0.62, rgba(mix([220, 90, 110], [255, 212, 170], hot), 0.13)], [1, "rgba(255,212,170,0)"]], atX, atY, size * 0.6, atX, atY, r * 1.55);
    c.fillRect(0, 0, W, H);
  }
  const nightSky = 1 - there(T, 2, 1.45, inOut);
  const rose = 1 - there(T, 2.75, 1.5, inOut);
  if (nightSky > 0) {
    c.globalAlpha = nightSky * 0.999;
    if (art.night) {
      const s = Math.max(W / 900, (ground + r * 0.34) / 1300);
      c.drawImage(art.night, (W - 900 * s) / 2, 0, 900 * s, 1300 * s);
    }
    c.fillStyle = "#16224a";
    c.fillRect(0, 0, W, H);
  }
  if (rose > 0) {
    c.globalAlpha = rose;
    c.fillStyle = wash(c, [[0, "#4a4f8c"], [0.28, "#8a6a9e"], [0.46, "#d88a92"], [0.6, "#f7b088"], [1, "#fbc98e"]], 0, 0, 0, H);
    c.fillRect(0, 0, W, H);
  }
  c.globalAlpha = 1;
  c.fillStyle = wash(c, wide ? [[0, "#b9d3df"], [0.26, "#dbe3dc"], [0.48, "#f7dcc0"], [0.62, "#fce0ae"], [1, "#fbf4e6"]] : [[0, "#b7d2df"], [0.2, "#d6e1dd"], [0.36, "#f1dfcb"], [0.5, "#f9d3b0"], [0.6, "#fcdca4"], [1, "#fbf4e6"]], 0, 0, 0, H);
  c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = "source-over";

  // The sun's own light in the air, in front of everything near it
  if (lit > 0) {
    c.globalAlpha = lit;
    c.fillStyle = wash(c, [[0, "rgba(255,240,200,.40)"], [0.22, "rgba(255,228,176,.14)"], [1, "rgba(255,224,176,0)"]], sunX, sunY, sunR * 0.7, sunX, sunY, r);
    c.fillRect(0, 0, W, H);
  }
  // Stars that twinkle, on top of the painted ones
  if (nightSky > 0) {
    c.fillStyle = "#fff3d6";
    for (let i = 0; i < 26; i++) {
      c.globalAlpha = nightSky * (0.35 + 0.6 * Math.abs(Math.sin(t * (0.9 + (i % 5) * 0.23) + i * 1.7)));
      c.beginPath();
      c.arc(((i * 0.6180339 + 0.13) % 1) * W, ((i * 0.7548777) % 1) ** 1.4 * 0.36 * H, 0.7 + ((i * 0.31) % 1) * 0.9, 0, TAU);
      c.fill();
    }
  }

  const flying = T - 3;
  if (flying > 0) {
    c.globalAlpha = there(flying, 0, 1.3);
    BALLOONS.forEach(([ax, ay, size_], i) => {
      const img = art[`balloon-${i + 1}` as WorldArt];
      if (!img) return;
      const span = r * 3.4;
      const gone = (((ax * r - (turn - m.start) * BALLOON_DRIFT * r) % span) + span) % span;
      const w = r * size_;
      const h = w * 1.32;
      c.save();
      c.translate(X + (gone > span / 2 ? gone - span : gone), ground + ay * r + r * 0.3 * (1 - there(flying, 0, 2.6, slide)) + Math.sin(t * 0.7 + i * 2) * r * 0.022 + h / 2);
      c.rotate(Math.sin(t * 0.5 + i) * 2 * RAD);
      c.drawImage(img, -w / 2, -h / 2, w, h);
      c.restore();
    });
    c.fillStyle = "#4a4a62";
    BIRDS.forEach(([bx, by, k], i) => {
      const span = r * 3.6;
      const x = ((t * r * 0.1 + bx * r + span) % span) - span * 0.45;
      c.save();
      c.translate(X + x + r * 0.05, ground - r * (0.74 + by) + Math.sin(t * 1.3 + i) * r * 0.012 + r * 0.033);
      c.scale((k * r) / 330, (k * r) / 330);
      c.beginPath();
      c.ellipse(0, 0.5, 6, 1.7, 0, 0, TAU);
      c.fill();
      c.scale(1, 1 - 1.75 * swayAt(t + i * 0.13, 0.42));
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
  const y = wide ? 0.66 * H : ground + r * 0.2;
  const q = H - y;
  if (q > 0) {
    const [half, full] = wide ? [0.2 * H, 0.3 * H] : [Math.min(0.15 * H, 135), Math.min(0.2 * H, 175)];
    const top = paper(there(T, DAWN, 1.45, inOut));
    const foot = paper(there(T, 2.32, 1.45, inOut));
    c.globalAlpha = 1;
    c.fillStyle = wash(c, [[0, rgba(top, 0)], [Math.min(0.98, half / q), rgba(top, 0.86)], [Math.min(0.99, full / q), rgba(mix(top, foot, 0.35))], [1, rgba(foot)]], 0, y, 0, H);
    c.fillRect(0, y, W, q + 1);
  }

  // Before the night has come up out of the navy: the mark's heart alone
  if (open < 1) {
    c.globalAlpha = 1 - open;
    c.fillStyle = "#101a3c";
    c.fillRect(0, 0, W, H);
    // One heart: where the one behind is, and once that sinks this one goes as the night comes up
    if (!risen) {
      c.globalAlpha = T < 1.3 ? 1 : 1 - open;
      c.fillStyle = "#e9c46a";
      c.beginPath();
      c.arc(atX, atY, size, 0, TAU);
      c.fill();
    }
  }
  // The ring of the mark opens out and settles as the edge of the world; its moon goes round and sets
  if (T < 3.6) {
    const spin = (lapLeft + (m.mark ?? 0)) * RAD;
    const grown = there(T, 1.25, 1.15, grow);
    const ring = RING * big + (r - RING * big) * grown;
    const seen = 1 - there(T, 2.35, 0.8);
    c.lineCap = "round";
    if (seen > 0) {
      const to = RING_TO + (RING_FROM + TAU - RING_TO) * there(T, 1.25, 0.6);
      const wide_ = 12.7 * big;
      c.save();
      c.translate(markX + (X - markX) * grown, markY + (middle - markY) * grown);
      c.rotate(spin);
      const stroke = (width: number) => {
        c.lineWidth = width;
        c.beginPath();
        c.arc(0, 0, ring, RING_FROM, to);
        c.stroke();
      };
      if (grown > 0) {
        c.strokeStyle = "#ffd98a";
        c.globalAlpha = seen * 0.12 * (1 - (1 - grown) ** 3);
        for (const glow of [6, 14, 24]) stroke(wide_ * (1 - grown) + glow);
      }
      c.globalAlpha = seen;
      c.strokeStyle = rgba(mix([233, 196, 106], [255, 226, 150], grown));
      stroke(wide_ + (2.2 - wide_) * grown);
      c.restore();
    }
    const gone = there(T, 1.25, 1.9, moonset);
    const moon = 1 - there(T, 2.6, 0.6);
    if (moon > 0) {
      const far = RING * big + (r * 1.62 - RING * big) * gone;
      const at = (-60 - 108 * gone) * RAD + spin;
      const px = markX + (X - markX) * gone + Math.cos(at) * far;
      const py = markY + (middle - markY) * gone + Math.sin(at) * far;
      c.globalAlpha = moon * 0.5 * gone;
      c.fillStyle = wash(c, [[0, "rgba(255,246,222,.7)"], [1, "rgba(255,246,222,0)"]], px, py, 6, px, py, 46);
      c.fillRect(px - 46, py - 46, 92, 92);
      c.globalAlpha = moon;
      c.fillStyle = "#fffaf0";
      c.beginPath();
      c.arc(px, py, 11.2 * big * (1 + 0.25 * gone), 0, TAU);
      c.fill();
    }
  }
  c.restore();
}
