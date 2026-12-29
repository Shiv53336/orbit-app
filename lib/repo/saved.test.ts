import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAVE_FAILED, saved, saveFailedWords } from "./saved";

const never = () => new Promise<void>(() => undefined);
const heard: unknown[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  heard.length = 0;
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("window", { dispatchEvent: (e: CustomEvent) => heard.push([e.type, e.detail]) });
});
afterEach(async () => {
  await saved(Promise.resolve()); // an answer: the next test waits again
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const settled = async (p: Promise<void>) => {
  let s = "pending";
  p.then(() => (s = "saved"), () => (s = "refused"));
  await vi.advanceTimersByTimeAsync(0);
  return () => s;
};

describe("saved", () => {
  it("passes an answer straight on", async () => {
    await expect(saved(Promise.resolve())).resolves.toBeUndefined();
    await expect(saved(Promise.reject(new Error("no")))).rejects.toThrow("no");
  });
  it("carries on after a second with no answer, and at once for the next ones", async () => {
    const one = await settled(saved(never()));
    expect(one()).toBe("pending");
    await vi.advanceTimersByTimeAsync(1000);
    expect(one()).toBe("saved");
    const two = await settled(saved(never()));
    await vi.advanceTimersByTimeAsync(1);
    expect(two()).toBe("saved");
  });
  it("doesn't wait at all with no signal", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const one = await settled(saved(never()));
    await vi.advanceTimersByTimeAsync(1);
    expect(one()).toBe("saved");
  });
  it("announces a refusal that comes after the screen moved on", async () => {
    let refuse!: (e: Error) => void;
    const p = saved(new Promise<void>((_, r) => (refuse = r)), "t1");
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    const e = new Error("denied");
    refuse(e);
    await vi.advanceTimersByTimeAsync(0);
    expect(heard).toEqual([[SAVE_FAILED, { error: e, tripId: "t1" }]]);
  });
  it("doesn't send anyone to a trip that is gone", () => {
    expect(saveFailedWords("Tirth Yatra", true)).toBe(`"Tirth Yatra" was deleted, or you are no longer on it. Your last change to it wasn't saved.`);
    expect(saveFailedWords(undefined, true)).toMatch(/^The trip you changed was deleted/);
    expect(saveFailedWords("Goa", false)).toBe(`A change to "Goa" couldn't be saved. Open the trip and check it.`);
    expect(saveFailedWords(undefined, null)).toBe("One change couldn't be saved. Open the trip and check it.");
  });
  it("a quick answer doesn't make later saves impatient", async () => {
    await saved(Promise.resolve());
    await vi.advanceTimersByTimeAsync(5000);
    const next = await settled(saved(never()));
    await vi.advanceTimersByTimeAsync(500);
    expect(next()).toBe("pending");
  });
});
