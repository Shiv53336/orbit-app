import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { measured } from "./fit";

/** A box as the browser treats it with less motion on: a new size can be read at once only while it is measured */
function box(words: number, room: number) {
  let wanted = 1;
  let shown = 1;
  let measuring = false;
  const read = () => {
    if (measuring) shown = wanted;
    return shown;
  };
  const el = {
    setAttribute: () => void (measuring = true),
    removeAttribute: () => void (measuring = false),
    get offsetWidth() {
      return words * read();
    },
  };
  const fit = () => {
    wanted = 1;
    wanted = Math.min(1, room / el.offsetWidth);
  };
  return { el, fit, shown: () => shown };
}

describe("text sized by measuring it", () => {
  it("keeps its fit when it is measured again, also with less motion on", () => {
    const b = box(400, 200);
    for (let i = 0; i < 3; i++) {
      measured(b.el, b.fit);
      expect(b.shown()).toBe(0.5);
    }
  });

  it("goes back to taking its time when measuring fails", () => {
    let on = false;
    const el = { setAttribute: () => void (on = true), removeAttribute: () => void (on = false), offsetWidth: 1 };
    expect(() =>
      measured(el, () => {
        throw new Error("gone");
      }),
    ).toThrow();
    expect(on).toBe(false);
  });

  it("has the style that makes a measured box change at once", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const at = css.search(/\[data-measure\],\s*\[data-measure\] \*\s*\{\s*transition: none !important;/);
    expect(at).toBeGreaterThan(css.indexOf("transition-duration: 0.01ms !important"));
  });
});
