import { afterEach, describe, expect, it } from "vitest";
import { fmtTime, setClock24 } from "./dates";
import { barsApart } from "./native";

describe("the phone's clock", () => {
  afterEach(() => setClock24(null));
  it("wins over the one of the phone's language", () => {
    setClock24(true);
    expect(fmtTime("16:30")).toBe("16:30");
    setClock24(false);
    expect(fmtTime("16:30")).toMatch(/^4:30\sPM$/i);
  });
});

describe("barsApart", () => {
  const ua = (v: number) => `Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${v}.0.0.0 Mobile Safari/537.36`;
  it("is so only on Android web views older than 140", () => {
    expect([ua(124), ua(139), ua(140), ua(143)].map((u) => barsApart("android", u))).toEqual([true, true, false, false]);
    expect(barsApart("ios", ua(124))).toBe(false);
    expect(barsApart("android", "something else")).toBe(false);
  });
});
