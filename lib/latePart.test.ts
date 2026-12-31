import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { latePart, mayReload } from "./latePart";

describe("a screen that comes after the first load", () => {
  it("is fetched once, and is there from then on without waiting", async () => {
    let asked = 0;
    const p = latePart(async () => ({ n: ++asked }));
    expect(p.now()).toBeNull();
    const [a, b] = await Promise.all([p.load(), p.load()]);
    expect(a).toBe(b);
    expect(p.now()).toBe(a);
    expect(asked).toBe(1);
  });
  it("can be asked for again after it failed", async () => {
    let up = false;
    const p = latePart(async () => {
      if (!up) throw new Error("no signal");
      return "screen";
    });
    await expect(p.load()).rejects.toThrow("no signal");
    expect(p.now()).toBeNull();
    up = true;
    expect(await p.load()).toBe("screen");
  });
});

describe("opening the page again when a screen can't be had", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("happens once, not round and round", () => {
    const s = store();
    expect(mayReload(s, 1_000_000, true)).toBe(true);
    expect(mayReload(s, 1_004_000, true)).toBe(false);
    expect(mayReload(s, 1_000_000 + 6 * 60_000, true)).toBe(true);
  });
  it("never happens with no signal, or where it can't be noted", () => {
    expect(mayReload(store(), 1_000_000, false)).toBe(false);
    const shut = { getItem: () => null, setItem: () => { throw new Error("blocked"); } };
    expect(mayReload(shut, 1_000_000, true)).toBe(false);
  });
});

describe("the styles of the late screens", () => {
  it("are all in the first load, so their order, and with it the look, never depends on what was opened first", () => {
    const listed = [...readFileSync("components/styles.ts", "utf8").matchAll(/^import "\.\/(.+\.css)";/gm)].map((m) => m[1]).sort();
    // paper.css comes before all of them (app/layout.tsx); shared.css is another page's
    const all = readdirSync("components", { recursive: true, encoding: "utf8" }).map((f) => f.split("\\").join("/")).filter((f) => f.endsWith(".css") && f !== "paper/paper.css" && f !== "share/shared.css").sort();
    expect(listed).toEqual(all);
  });
});
