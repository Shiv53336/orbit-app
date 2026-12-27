import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./native", () => ({ isNative: vi.fn(() => false) }));

import { isNative } from "./native";
import { canShare, canShareText, shareLabel } from "./share";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(isNative).mockReturnValue(false);
});

describe("can this device share?", () => {
  it("shares in the Orbit app and in a browser with a share sheet; only copies elsewhere", () => {
    expect(canShare({ native: true, webShare: false })).toBe(true);
    expect(canShare({ native: false, webShare: true })).toBe(true);
    expect(canShare({ native: true, webShare: true })).toBe(true);
    // A laptop browser with no share sheet: the gap was a "Share ... on WhatsApp" button that copied
    expect(canShare({ native: false, webShare: false })).toBe(false);
  });

  it("reads the device it runs on", () => {
    vi.stubGlobal("navigator", {});
    expect(canShareText()).toBe(false);
    vi.stubGlobal("navigator", { share: async () => {} });
    expect(canShareText()).toBe(true);
    vi.stubGlobal("navigator", {});
    vi.mocked(isNative).mockReturnValue(true);
    expect(canShareText()).toBe(true);
  });

  it("says nothing can be shared before there is a browser", () => {
    vi.stubGlobal("navigator", undefined);
    expect(canShareText()).toBe(false);
  });

  it("labels the button for what it will do", () => {
    expect(shareLabel("Share invite link", "Copy invite link", true)).toBe("Share invite link");
    expect(shareLabel("Share invite link", "Copy invite link", false)).toBe("Copy invite link");
    vi.stubGlobal("navigator", {});
    expect(shareLabel("Share", "Copy")).toBe("Copy");
  });
});
