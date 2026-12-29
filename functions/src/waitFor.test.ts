import { describe, expect, it, vi } from "vitest";
import { READ_AGAIN_MS, readWhenThere } from "./waitFor";

describe("reading a record the phone has only just saved", () => {
  const noSleep = vi.fn(async () => {});

  it("returns at once when it is there", async () => {
    const read = vi.fn(async () => ({ id: "e1" }));
    expect(await readWhenThere(read, READ_AGAIN_MS, noSleep)).toEqual({ id: "e1" });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("looks again when it isn't there yet, and finds it once it arrives", async () => {
    const answers = [null, undefined, { id: "e1" }];
    const read = vi.fn(async () => answers.shift());
    const slept: number[] = [];
    expect(await readWhenThere(read, READ_AGAIN_MS, async (ms) => void slept.push(ms))).toEqual({ id: "e1" });
    expect(read).toHaveBeenCalledTimes(3);
    expect(slept).toEqual([400, 800]);
  });

  it("gives up after the last pause, well inside the function's 30 seconds", async () => {
    const read = vi.fn(async () => null);
    expect(await readWhenThere(read, READ_AGAIN_MS, noSleep)).toBeNull();
    expect(read).toHaveBeenCalledTimes(READ_AGAIN_MS.length + 1);
    expect(READ_AGAIN_MS.reduce((s, n) => s + n, 0)).toBeLessThan(10_000);
  });
});
