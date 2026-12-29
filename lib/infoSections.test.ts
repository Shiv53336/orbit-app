import { describe, expect, it } from "vitest";
import { headless, infoChanged, tidyInfo } from "./infoSections";

const part = (id: string, title: string, text: string) => ({ id, title, text });

describe("Good to know, being edited", () => {
  it("a part with points and no heading is pointed out, never dropped", () => {
    const list = [part("a", "Meeting point", "Platform 1"), part("b", "  ", "Bring a torch")];
    expect(headless(list)?.id).toBe("b");
    expect(tidyInfo(list).map((s) => s.id)).toEqual(["a", "b"]);
    expect(headless([part("a", "Meeting point", "")])).toBeUndefined();
    expect(headless([part("a", "", " ")])).toBeUndefined();
  });
  it("leaves out a part that says nothing", () => {
    expect(tidyInfo([part("a", "Weather", " "), part("b", " Food ", " Veg on request ")])).toEqual([part("b", "Food", "Veg on request")]);
  });
  it("a part taken away counts as a change, an empty one does not", () => {
    const list = [part("a", "Meeting point", "Platform 1"), part("b", "Weather", "")];
    expect(infoChanged(list, list.slice(1))).toBe(true);
    expect(infoChanged(list, list.slice(0, 1))).toBe(false);
    expect(infoChanged(list, [...list, part("c", "", "")])).toBe(false);
    expect(infoChanged(list, [part("a", "Meeting point", "Platform 2"), list[1]])).toBe(true);
    expect(infoChanged(list, [list[0], part("b", "Weather", "")])).toBe(false);
  });
});
