import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WIDE_WELCOME } from "./intro";

const css = readFileSync("app/globals.css", "utf8");

describe("the sign-in picture", () => {
  it("has every painting it asks for, small enough for a first open on mobile data", () => {
    const asked = [...new Set([...css.matchAll(/url\("\/(welcome\/[^"]+)"\)/g)].map((m) => m[1]))];
    expect(asked).toEqual(expect.arrayContaining(["welcome/van.webp", "welcome/coach.webp", "welcome/crew-wave.webp", "welcome/guide.webp", "welcome/wheel.webp", "welcome/place.webp"]));
    let total = 0;
    for (const f of asked) {
      expect(existsSync(`public/${f}`), f).toBe(true);
      total += statSync(`public/${f}`).size;
    }
    expect(total).toBeLessThan(330_000);
  });
  it("stands beside the words from the same width as the welcome", () => {
    expect(css).toMatch(new RegExp(`@media ${WIDE_WELCOME.replace(/[()]/g, "\\$&")} \\{\\s*\\.lg-stage`));
  });
});
