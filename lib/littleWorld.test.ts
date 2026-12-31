import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DAWN, FIRST_ART, FIRST_STEP, FRIEND_SIZE, FULL_DAY, HOLD, HURRY, LAPPED, LIGHT, MARK_AT_REST, MARK_NEARLY, STROLL, UNIT, WORDS, WORLD_ART, markAt, markLeft, openingAfter, opensAt, paintWorld, pose, strideFor, turnMark, walkOn, worldView } from "./littleWorld";
import { TURN_MS, leaveSplash, splashTurn } from "./splashTurn";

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
    expect(step * 66 * FRIEND_SIZE[0] * UNIT).toBeCloseTo((STROLL * Math.PI) / 180, 6);
    expect(strideFor(-HURRY)).toBeGreaterThan(1.5);
    expect(strideFor(1000)).toBeLessThanOrEqual(1.9);
    for (const s of walkOn(FIRST_STEP, 500, 1)) expect(s).toBeLessThan(1);
  });
});

describe("where the world stands", () => {
  it("keeps the four friends clear of the headline and the buttons on every phone", () => {
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [412, 915], [768, 1024]]) {
      const v = worldView(w, h, false);
      const feet = v.ground + v.r * (1 - Math.cos((20.5 * Math.PI) / 180));
      expect(feet).toBeLessThan(h - 170); // two rows of buttons
      expect(v.ground - v.r * 0.31).toBeGreaterThan(h * 0.3);
    }
  });
  it("puts it beside the words on a laptop", () => {
    const v = worldView(1440, 900, true);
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
    expect(total).toBeLessThan(1_150_000);
  });
  it("can be painted at any moment, before they have arrived too", () => {
    const calls: number[] = [];
    const c = new Proxy({} as Record<string, unknown>, {
      get: (_, k) => (String(k).startsWith("create") ? () => ({ addColorStop: (n: number) => calls.push(n) }) : (...n: unknown[]) => calls.push(...n.filter((x): x is number => typeof x === "number"))),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const art = Object.fromEntries(WORLD_ART.map((a) => [a, {} as CanvasImageSource]));
    for (const wide of [false, true]) {
      for (const opening of [0, 0.4, HOLD, 1.8, DAWN - 0.001, DAWN, 2.5, WORDS, 3.7, 5, FULL_DAY]) {
        for (const pictures of [{}, art]) {
          const v = wide ? worldView(1280, 720, true) : worldView(360, 640, false);
          paintWorld(c, pictures, { ...v, turn: -500, start: -62, t: opening * 7, opening, shown: opening, came: 200, steps: FIRST_STEP, stride: 1.4, facing: -1 }, {} as CanvasImageSource);
        }
      }
    }
    expect(calls.length).toBeGreaterThan(500);
    expect(calls.every(Number.isFinite)).toBe(true);
  });
});

describe("the opening", () => {
  it("goes from the mark to the sunrise, then the words", () => {
    expect(HOLD).toBeLessThan(DAWN);
    expect(DAWN).toBeLessThan(LIGHT);
    expect(LIGHT).toBeLessThan(WORDS);
    expect(WORDS).toBeLessThan(3.5); // nobody waits longer for the buttons
  });
  it("takes the mark over where the starting screen had it, and carries it up in one movement", () => {
    for (let from = 0; from < 360; from += 15) {
      const first = markAt(0, from);
      expect(first.up).toBe(0);
      expect((((first.turn - from) % 360) + 360) % 360).toBeCloseTo(0, 6);
      // At the pace it already had
      expect((markAt(0.01, from).turn - first.turn) / 10).toBeCloseTo(360 / TURN_MS, 1);
      for (let T = 0; T < 1.2; T += 0.01) {
        expect(markAt(T + 0.01, from).turn).toBeGreaterThanOrEqual(markAt(T, from).turn - 1e-9);
        expect(markAt(T + 0.01, from).up).toBeGreaterThanOrEqual(markAt(T, from).up);
      }
      expect(markAt(HOLD, from).up).toBe(1);
      expect(markAt(HOLD, from).turn).toBeCloseTo(0, 9);
    }
  });
  it("brings the words in on a light sky after a tap too, and never stops for the pictures then", () => {
    // Tapped half a second in
    let at = openingAfter(0.5, 0.016, false, true);
    expect(at).toBe(DAWN);
    let waits = 0;
    while (at < WORDS) {
      at = openingAfter(at, 0.016, false, true);
      waits += 0.016;
    }
    expect(waits).toBeGreaterThan(0.8); // the sky needs that long
    expect(waits).toBeLessThan(1);
    // Without a tap the mark waits for them
    expect(openingAfter(HOLD, 0.1, false, false)).toBe(HOLD);
    expect(openingAfter(HOLD, 0.1, true, false)).toBeCloseTo(HOLD + 0.1, 9);
  });
  it("counts the turn on over the moment between the two screens", () => {
    leaveSplash(TURN_MS * 2.25, 5000);
    expect(splashTurn(5000)).toBeCloseTo(90, 6);
    expect(splashTurn(5000 + TURN_MS / 2)).toBeCloseTo(270, 6);
  });
  it("draws the mark whole and in the middle at first", () => {
    const arcs: number[][] = [];
    const moved: number[][] = [];
    const c = new Proxy({} as Record<string, unknown>, {
      get: (_, k) => (String(k).startsWith("create") ? () => ({ addColorStop: () => {} }) : (...n: number[]) => void (k === "arc" ? arcs.push(n) : k === "translate" && moved.push(n))),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    paintWorld(c, {}, { ...worldView(390, 844, false), turn: -62, start: -62, t: 0, opening: 0, shown: 0, came: 30, steps: FIRST_STEP, stride: 1, facing: 1 });
    expect(arcs.some(([x, y, r]) => x === 195 && y === 422 && Math.abs(r - 30.5) < 0.1)).toBe(true); // its heart
    expect(moved).toContainEqual([195, 422]); // its ring
  });
  it("waits only for pictures it has", () => {
    for (const a of FIRST_ART) expect(WORLD_ART).toContain(a);
  });
});

describe("the mark while the pictures are on their way", () => {
  it("never moves when they were in on time", () => {
    expect(turnMark(MARK_AT_REST, 0.016, false)).toEqual(MARK_AT_REST);
    expect(LAPPED).toBeLessThan(HOLD);
  });
  for (const fps of [12, 60, 120]) {
    it(`turns on without a stop, and rests at a whole turn at ${fps} frames a second`, () => {
      const dt = 1 / fps;
      for (const waits of [0.1, 0.7, 1.3, 2.4, 3.5]) {
        let m = MARK_AT_REST;
        for (let t = 0; t < waits; t += dt) {
          const was = m.turn;
          m = turnMark(m, dt, true);
          expect(m.turn).toBeGreaterThan(was);
          expect(markLeft(m)).toBe(0); // it doesn't know yet when it will rest
        }
        let last = m.turn;
        let t = 0;
        let held = 0;
        while (m.turn && t < 5) {
          m = turnMark(m, dt, false);
          t += dt;
          if (markLeft(m) > MARK_NEARLY) held = t;
          if (!m.turn) break;
          expect(m.turn).toBeGreaterThan(last);
          expect(m.turn - last).toBeLessThan(Math.max(300 * dt, 1));
          last = m.turn;
        }
        expect(m).toEqual(MARK_AT_REST);
        // Where it was seen last is the place it rests at: no jump
        const off = last % 360;
        expect(Math.min(off, 360 - off)).toBeLessThan(fps < 60 ? 8 : 3);
        expect(held).toBeLessThan(1.7); // and nobody is kept waiting by it
      }
    });
  }
});
