import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { textSize } from "./textSize";

describe("the phone's text size", () => {
  it("is 1 at the usual size, and for smaller text", () => {
    expect(textSize(100, 16)).toEqual({ tz: 1, big: false });
    expect(textSize(85, 14)).toEqual({ tz: 1, big: false });
  });

  it("follows the setting, and calls it big from half as large again", () => {
    expect(textSize(130, 21)).toEqual({ tz: 1.3, big: false });
    expect(textSize(150, 24)).toEqual({ tz: 1.5, big: true });
    expect(textSize(200, 32)).toEqual({ tz: 2, big: true });
  });

  it("knows a browser with large text of its own, where only sizes in rem grow", () => {
    expect(textSize(100, 32)).toEqual({ tz: 1, big: true });
  });

  it("stays usable when nothing could be measured", () => {
    expect(textSize(0, 0)).toEqual({ tz: 1, big: false });
    expect(textSize(NaN, NaN)).toEqual({ tz: 1, big: false });
    expect(textSize(5000, 800)).toEqual({ tz: 3, big: true });
  });
});

/** Every rule for a selector, joined */
function rules(file: string, selector: string): string {
  const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(",").some((s) => s.trim() === selector))
    .map((m) => m[2])
    .join("\n");
}

describe("titles sized to the screen's width", () => {
  it.each([
    ["app/globals.css", ".ij-lock"],
    ["app/globals.css", ".ij-title h1"],
    ["app/globals.css", ".ij-title h1 b"],
    ["app/globals.css", ".lg-title"],
    ["components/screens/home/home.css", ".hm-where"],
  ])("%s %s counts the phone's text size in", (file, selector) => {
    const sizes = [...rules(file, selector).matchAll(/font-size:([^;]+);/g)].map((m) => m[1]);
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) expect(s).toContain("var(--tz, 1)");
  });
});
