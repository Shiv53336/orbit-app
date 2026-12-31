import { existsSync, readFileSync, statSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DAWN, FIRST_ART, FIRST_STEP, FRIEND_SIZE, FULL_DAY, HOLD, HURRY, LAPPED, LIGHT, MARK_AT_REST, MARK_NEARLY, MORNING, NIGHT_ART, SHARPEST, SOFTEST, STROLL, UNIT, WORDS, WORLD_ART, artFit, markAt, markLeft, openingAfter, opensAt, paceAfter, paintWorld, pose, sharpnessAfter, strideFor, turnMark, walkOn, worldView } from "./littleWorld";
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

describe("the memory the pictures take", () => {
  /** The width and height in a webp file with see-through parts (VP8X), 24 bits each, one less than they are */
  const size = (name: string) => {
    const f = readFileSync(`public/welcome/${name}.webp`);
    expect(f.toString("latin1", 12, 16)).toBe("VP8X");
    return [f.readUIntLE(24, 3) + 1, f.readUIntLE(27, 3) + 1];
  };
  const round = ["world", "near", "far", "lights"] as const;
  const files = Object.fromEntries(WORLD_ART.map((a) => [a, a === "night" ? [900, 1300] : size(a)]));
  const mb = (w: number, h: number) => (w * h * 4) / 1e6;
  const kept = (name: (typeof WORLD_ART)[number], w: number, h: number, sharp: number) => {
    const fit = artFit(name, w, h, sharp);
    return fit ? mb(fit.w, fit.h) : mb(files[name][0], files[name][1]);
  };
  it("is far less than the whole files: no empty edges, and nothing larger than it is drawn", () => {
    // Every picture at once, with the blue copy of the friends
    const all = (w: number, h: number, sharp: number) => WORLD_ART.reduce((sum, a) => sum + kept(a, w, h, sharp), kept("friends", w, h, sharp));
    expect(all(412, 915, 2)).toBeLessThan(52);
    expect(all(360, 640, 2)).toBeLessThan(42);
    expect(all(412, 915, 1.5)).toBeLessThan(42);
    expect(all(1280, 800, 2)).toBeLessThan(65);
    // While one is unpacked it is there whole too: they come in one at a time, the first four in any order
    for (const first of FIRST_ART) {
      const others = FIRST_ART.filter((a) => a !== first).reduce((sum, a) => sum + kept(a, 412, 915, 2), 0);
      expect(others + kept(first, 412, 915, 2) + mb(files[first][0], files[first][1]), first).toBeLessThan(65);
    }
  });
  it("leaves out nothing that is painted", async () => {
    for (const name of round) {
      const [w, h] = files[name];
      expect(w).toBe(h);
      const { cut } = artFit(name, 1280, 800, 2)!;
      const [left, top, cw, ch] = cut;
      const alpha = await sharp(`public/welcome/${name}.webp`).extractChannel("alpha").raw().toBuffer();
      let outside = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] && (x < left || y < top || x >= left + cw || y >= top + ch)) outside++;
      expect(outside, name).toBe(0);
    }
  });
  it("is no softer than the screen can show, on its side too", () => {
    for (const [w, h] of [[320, 568], [360, 640], [412, 915], [820, 1180], [1280, 800]]) {
      const r = Math.max(worldView(w, h, false).r, worldView(h, w, false).r);
      for (const name of round) {
        const { cut, w: got } = artFit(name, w, h, 2)!;
        const drawn = (cut[2] / files[name][0]) * r * 4.0323 * 2;
        expect(got, `${name} at ${w}`).toBeGreaterThanOrEqual(Math.floor(Math.min(cut[2], drawn)));
        expect(got).toBeLessThanOrEqual(cut[2]);
        expect(artFit(name, h, w, 2)).toEqual(artFit(name, w, h, 2));
      }
      // The friends: 3.6 pixels to a unit in the file
      const fit = artFit("friends", w, h, 2);
      if (fit) expect((fit.w / files.friends[0]) * 3.6).toBeGreaterThan(r * UNIT * 2 * 1.25);
    }
    for (const name of WORLD_ART) if (name !== "friends" && !(round as readonly string[]).includes(name)) expect(artFit(name, 320, 568, 1), name).toBeUndefined();
  });
  it("shows the same picture, however large it was unpacked", () => {
    const drawn = (art: Record<string, unknown>) => {
      const out: number[][] = [];
      const c = new Proxy({} as Record<string, unknown>, {
        get: (_, k) => (String(k).startsWith("create") ? () => ({ addColorStop: () => {} }) : (_what: unknown, ...n: number[]) => void (k === "drawImage" && out.push(n))),
        set: () => true,
      }) as unknown as CanvasRenderingContext2D;
      paintWorld(c, art as never, { ...worldView(412, 915, false), turn: -70, start: -62, t: 3, opening: FULL_DAY, shown: FULL_DAY, came: 0, steps: FIRST_STEP, stride: 1, facing: 1 });
      return out;
    };
    // The world's painted part, round the same middle as the whole was
    const [x, y, w] = drawn({ world: {} })[0];
    const k = (worldView(412, 915, false).r * 4.0323) / 2800;
    expect([x, y, w]).toEqual([(398 - 1400) * k, (322 - 1400) * k, 1986 * k]);
    // The friends' pieces: from half as far across a sheet of half the size, to the same place
    const whole = drawn({ friends: { width: 1245 } });
    const half = drawn({ friends: { width: 622.5 } });
    expect(whole.length).toBeGreaterThan(40);
    whole.forEach((n, i) => n.forEach((v, at) => expect(half[i][at]).toBeCloseTo(at < 4 ? v / 2 : v, 6)));
  });
  it("gets less in the morning: nothing of the night is drawn from then on", () => {
    const drawn = (opening: number) => {
      const seen = new Set<unknown>();
      const c = new Proxy({} as Record<string, unknown>, {
        get: (_, k) => (String(k).startsWith("create") ? () => ({ addColorStop: () => {} }) : (what: unknown) => void (k === "drawImage" && seen.add(what))),
        set: () => true,
      }) as unknown as CanvasRenderingContext2D;
      const art = Object.fromEntries(WORLD_ART.map((a) => [a, a as unknown as CanvasImageSource]));
      paintWorld(c, art, { ...worldView(360, 640, false), turn: -70, start: -62, t: 3, opening, shown: opening, came: 0, steps: FIRST_STEP, stride: 1, facing: 1 }, "copy" as unknown as CanvasImageSource);
      return [...NIGHT_ART, "copy"].filter((a) => seen.has(a));
    };
    expect(drawn(WORDS)).toEqual([...NIGHT_ART, "copy"]);
    expect(drawn(MORNING)).toEqual([]);
    expect(drawn(FULL_DAY)).toEqual([]);
  });
});

describe("a slow phone", () => {
  const softenedAfter = (gap: number) => {
    let q = { sharp: SHARPEST, late: 0 };
    for (let ms = gap; ms < 20_000; ms += gap) {
      q = sharpnessAfter(q, gap);
      if (q.sharp < SHARPEST) return { ms, sharp: q.sharp };
    }
    return null;
  };
  it("gets a softer picture within a second, the slowest one the softest at once", () => {
    expect(softenedAfter(1000 / 60)).toBeNull();
    expect(softenedAfter(1000 / 45)).toBeNull();
    expect(softenedAfter(40)!.ms).toBeLessThan(1000);
    for (const gap of [120, 250, 340]) {
      expect(softenedAfter(gap)!.ms).toBeLessThan(1200);
      expect(softenedAfter(gap)!.sharp).toBe(SOFTEST);
    }
  });
  it("isn't judged by one late frame, and never gets softer than the softest", () => {
    expect(sharpnessAfter({ sharp: SHARPEST, late: 0 }, 400).sharp).toBe(SHARPEST);
    expect(sharpnessAfter({ sharp: SOFTEST, late: 0.9 }, 400).sharp).toBe(SOFTEST);
    expect(sharpnessAfter({ sharp: 1, late: 0.9 }, 400).sharp).toBe(1); // a plain screen
  });
  it("opens in the same time as a quick one", () => {
    const takes = (gap: number) => {
      let at = 0;
      let ms = 0;
      while (at < WORDS) {
        at = openingAfter(at, gap / 1000, true, false);
        ms += gap;
      }
      return ms;
    };
    for (const gap of [120, 250, 340]) expect(takes(gap) - takes(16)).toBeLessThan(gap + 16);
  });
});

describe("a welcome left open", () => {
  it("comes gently to rest, and sets off again at a touch", () => {
    let pace = 1;
    let s = 0;
    for (; pace > 0; s += 1 / 60) {
      const next = paceAfter(pace, 1 / 60, true);
      expect(pace - next).toBeLessThan(0.01);
      pace = next;
    }
    expect(s).toBeGreaterThan(2);
    expect(s).toBeLessThan(5);
    for (s = 0; pace < 1; s += 1 / 60) pace = paceAfter(pace, 1 / 60, false);
    expect(s).toBeLessThan(1);
    expect(paceAfter(1, 1, false)).toBe(1);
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
