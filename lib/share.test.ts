import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./native", () => ({ isNative: vi.fn(() => false), nativeShareText: vi.fn(async () => false) }));

import { isNative } from "./native";
import { shareOrCopy } from "./clipboard";
import { canShare, canShareText, shareLabel, thisDevice } from "./share";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(isNative).mockReturnValue(false);
});

describe("can this device share?", () => {
  it("shares in the Orbit app and in a phone browser with a share sheet; only copies elsewhere", () => {
    expect(canShare({ native: true, webShare: false })).toBe(true);
    expect(canShare({ native: false, webShare: true })).toBe(true);
    expect(canShare({ native: true, webShare: true })).toBe(true);
    // A browser with no share sheet: the gap was a "Share ... on WhatsApp" button that copied
    expect(canShare({ native: false, webShare: false })).toBe(false);
    expect(canShare({ native: false, webShare: false, computer: false })).toBe(false);
  });

  it("copies on a computer even when its browser has a share sheet, as the agency screens always did", () => {
    expect(canShare({ native: false, webShare: true, computer: true })).toBe(false);
    expect(canShare({ native: false, webShare: false, computer: true })).toBe(false);
    expect(canShare({ native: false, webShare: true, computer: false })).toBe(true);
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

  const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
  const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  const pointer = (fine: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: fine }));

  it("tells a computer from a phone", () => {
    vi.stubGlobal("navigator", { userAgent: WINDOWS });
    pointer(true);
    expect(thisDevice()).toBe("computer");
    vi.stubGlobal("navigator", { userAgent: ANDROID });
    pointer(false);
    expect(thisDevice()).toBe("phone");
    vi.stubGlobal("navigator", undefined);
    expect(thisDevice()).toBe("phone");
  });

  it("gives one answer for the button and for what it does: Chrome on Windows has a share sheet and still copies", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { userAgent: WINDOWS, share, clipboard: { writeText } });
    pointer(true);
    expect(shareLabel("Share invite", "Copy invite")).toBe("Copy invite");
    expect(await shareOrCopy({ title: "Goa", text: "Join Goa" })).toBe("copied");
    expect(share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith("Join Goa");
  });

  it("shares on a phone with a share sheet, and copies on a phone without one", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { userAgent: ANDROID, share, clipboard: { writeText } });
    pointer(false);
    expect(shareLabel("Share invite", "Copy invite")).toBe("Share invite");
    expect(await shareOrCopy({ title: "Goa", text: "Join Goa" })).toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: "Goa", text: "Join Goa" });
    vi.stubGlobal("navigator", { userAgent: ANDROID, clipboard: { writeText } });
    expect(shareLabel("Share invite", "Copy invite")).toBe("Copy invite");
    expect(await shareOrCopy({ title: "Goa", text: "Join Goa" })).toBe("copied");
  });
});
