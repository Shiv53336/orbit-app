import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIRST_STEP, FRIEND_SIZE, HURRY, STROLL, WORLD_ART, opensAt, paintWorld, pose, strideFor, walkOn, worldView } from "./littleWorld";

const STEPS = 480;
const at = (size: number, i: number) => pose(size, (((i % STEPS) + STEPS) % STEPS) / STEPS, 66 * size);

describe("the friends' walk", () => {
  it("never jumps, not even where the step starts again", () => {
    for (const size of FRIEND_SIZE) {
      for (let i = 0; i < STEPS; i++) {
        const a = at(size, i);
        const b = at(size, i + 1);
        for (const k of Object.keys(a) as (keyof typeof a)[]) {
          expect(Math.hypot(b[k][0] - a[k][0], b[k][1] - a[k][1]), `${k} at ${i}`).toBeLessThan(1);
          expect(Math.abs(b[k][2] - a[k][2]), `${k} turns at ${i}`).toBeLessThan(0.06);
        }
      }
    }
  });
  it("keeps a foot that is flat on the ground moving exactly as fast as the ground", () => {
    for (const size of FRIEND_SIZE) {
      const ground = (66 * size) / STEPS;
      for (let i = Math.ceil(STEPS * 0.1); i < STEPS * 0.34 - 1; i++) {
        const [x0, y0] = at(size, i).shoeN;
        const [x1, y1] = at(size, i + 1).shoeN;
        expect(x0 - x1).toBeCloseTo(ground, 6);
        expect(y1).toBeCloseTo(y0, 6);
      }
    }
  });
  it("covers as much ground as the world turns, with longer steps when it is spun fast", () => {
    const stride = strideFor(STROLL);
    expect(stride).toBe(1);
    const [step] = walkOn([0, 0, 0, 0], -STROLL, stride);
    expect(step * 66 * FRIEND_SIZE[0] * 0.00185).toBeCloseTo((STROLL * Math.PI) / 180, 6);
    expect(strideFor(-HURRY)).toBeGreaterThan(1.5);
    expect(strideFor(1000)).toBeLessThanOrEqual(1.9);
    for (const s of walkOn(FIRST_STEP, 500, 1)) expect(s).toBeLessThan(1);
  });
});

describe("where the world stands", () => {
  it("keeps the four friends above the question's panel, clear of the top row, on every phone", () => {
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [412, 915], [768, 1024]]) {
      for (const share of [0.4, 0.52, 0.64]) {
        const v = worldView(w, h, false, h * share);
        const feet = v.ground + v.r * (1 - Math.cos((16.4 * Math.PI) / 180));
        expect(feet).toBeLessThan(h - h * share);
        expect(v.ground - v.r * 0.31).toBeGreaterThan(56);
      }
    }
  });
  it("puts it beside the words on a laptop, whatever the question's height", () => {
    const v = worldView(1440, 900, true, 500);
    expect(v).toEqual(worldView(1440, 900, true));
    expect(v.x - v.r * 1.2).toBeGreaterThan(1440 * 0.41); // clear of the words
  });
  it("opens on four different places", () => {
    expect(new Set([opensAt("palace"), opensAt("tower"), opensAt("pyramids"), opensAt("pagoda")]).size).toBe(4);
  });
});

describe("the pictures", () => {
  it("are all there, and small enough for a first open on mobile data", () => {
    let total = 0;
    for (const a of WORLD_ART) {
      const f = `public/welcome/${a}.webp`;
      expect(existsSync(f), f).toBe(true);
      total += statSync(f).size;
    }
    expect(total).toBeLessThan(800_000);
  });
  it("can be painted at any moment, before they have arrived too", () => {
    const calls: number[] = [];
    const c = new Proxy({} as Record<string, unknown>, {
      get: (_, k) => (String(k).startsWith("create") ? () => ({ addColorStop: (n: number) => calls.push(n) }) : (...n: unknown[]) => calls.push(...n.filter((x): x is number => typeof x === "number"))),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const art = Object.fromEntries(WORLD_ART.map((a) => [a, {} as CanvasImageSource]));
    for (const wide of [false, true]) {
      for (const day of [0, 0.05, 1, 60]) {
        for (const pictures of [{}, art]) {
          const v = wide ? worldView(1280, 720, true) : worldView(360, 640, false, 400);
          paintWorld(c, pictures, { ...v, turn: -500, start: -62, t: day * 7, day, out: Math.max(0, day - 0.8), steps: FIRST_STEP, stride: 1.4, facing: -1 });
        }
      }
    }
    expect(calls.length).toBeGreaterThan(500);
    expect(calls.every(Number.isFinite)).toBe(true);
  });
});
