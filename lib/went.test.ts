import { afterEach, describe, expect, it, vi } from "vitest";
import { markWords, nextMark, readMark, shareSheet } from "./went";

const native = vi.hoisted(() => ({ on: false, share: async (): Promise<{ activityType?: string }> => ({}) }));
vi.mock("./native", () => ({ isNative: () => native.on }));
vi.mock("@capacitor/share", () => ({ Share: { share: () => native.share() } }));

const data = { title: "Photo ID", text: "Hi" };
const refuse = (name: string, message = name) => () => Promise.reject(Object.assign(new Error(message), { name }));

afterEach(() => {
  vi.unstubAllGlobals();
  native.on = false;
});

describe("what the share sheet says", () => {
  it("in a browser: sent, closed, or not there", async () => {
    vi.stubGlobal("navigator", { share: async () => undefined });
    expect(await shareSheet(data)).toBe("sent");
    vi.stubGlobal("navigator", { share: refuse("AbortError") });
    expect(await shareSheet(data)).toBe("closed");
    vi.stubGlobal("navigator", { share: refuse("NotAllowedError") });
    expect(await shareSheet(data)).toBe("failed");
    vi.stubGlobal("navigator", {});
    expect(await shareSheet(data)).toBe("failed");
  });
  it("in the app: sent only when Android names the app that took it", async () => {
    native.on = true;
    native.share = async () => ({ activityType: "com.whatsapp" });
    expect(await shareSheet(data)).toBe("sent");
    native.share = async () => ({ activityType: "" });
    expect(await shareSheet(data)).toBe("opened");
    native.share = refuse("Error", "Share canceled") as typeof native.share;
    expect(await shareSheet(data)).toBe("closed");
    native.share = refuse("Error", "Can't share while sharing is in progress") as typeof native.share;
    expect(await shareSheet(data)).toBe("failed");
  });
});

describe("the mark beside a name", () => {
  const day = 86_400_000;
  it("reads what older versions kept as opened, never as sent", () => {
    expect(readMark(5)).toEqual({ at: 5, how: "opened" });
    expect(readMark({ at: 5, how: "sent" })).toEqual({ at: 5, how: "sent" });
    expect(readMark({ at: 5, how: "?" })).toEqual({ at: 5, how: "opened" });
    expect([readMark(undefined), readMark(null), readMark("x"), readMark({})]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it("says asked only for a message that was sent", () => {
    expect((["sent", "opened", "copied"] as const).map((how) => markWords({ at: 1, how }, "today"))).toEqual(["Asked today", "Message opened today", "Message copied today"]);
  });
  it("opening the chat again the same day does not undo a sent one; on another day it counts", () => {
    const at = new Date(2026, 0, 5, 9).getTime();
    expect(nextMark({ at, how: "sent" }, "opened", at + 1000)).toEqual({ at, how: "sent" });
    expect(nextMark({ at, how: "sent" }, "opened", at + day)).toEqual({ at: at + day, how: "opened" });
    expect(nextMark({ at, how: "opened" }, "sent", at + 1000).how).toBe("sent");
    expect(nextMark(undefined, "copied", 7)).toEqual({ at: 7, how: "copied" });
  });
});
