import { describe, expect, it } from "vitest";
import { iconsFor } from "./statusIcons";

describe("status bar icons", () => {
  it("follow the theme over a page in the page's own colour", () => {
    expect(iconsFor("page", false)).toBe("dark");
    expect(iconsFor("page", true)).toBe("light");
    expect(iconsFor(null, false)).toBe("dark");
    expect(iconsFor(null, true)).toBe("light");
  });
  it("stay as asked over a picture or a viewer, whatever the theme", () => {
    expect(iconsFor("light", false)).toBe("light");
    expect(iconsFor("dark", true)).toBe("dark");
  });
});
