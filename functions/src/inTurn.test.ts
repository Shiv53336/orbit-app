import { describe, expect, it } from "vitest";
import { inTurn } from "./inTurn";

const tick = () => new Promise<void>((r) => setTimeout(r, 1));
const busy = () => Object.assign(new Error("Transaction lock timeout"), { code: 10 });

describe("changes to one trip, in turn", () => {
  it("runs one at a time and in order for a trip, and doesn't hold up another trip", async () => {
    let now = 0;
    let most = 0;
    const done: string[] = [];
    const change = (name: string) => async () => {
      most = Math.max(most, ++now);
      await tick();
      now--;
      done.push(name);
      return name;
    };
    expect(await Promise.all(["a", "b", "c"].map((n) => inTurn("goa", change(n))))).toEqual(["a", "b", "c"]);
    expect(done).toEqual(["a", "b", "c"]);
    expect(most).toBe(1);
    await Promise.all([inTurn("goa", change("d")), inTurn("kashi", change("e"))]);
    expect(most).toBe(2);
  });

  it("one that fails is told so, and the next still gets its turn", async () => {
    const first = inTurn("goa", () => Promise.reject(new Error("no longer exists")));
    const second = inTurn("goa", async () => "in");
    await expect(first).rejects.toThrow("no longer exists");
    expect(await second).toBe("in");
  });

  it("tries again when another server held the record, and gives up in the end", async () => {
    let n = 0;
    const waits: number[] = [];
    const wait = async (ms: number) => void waits.push(ms);
    expect(await inTurn("goa", async () => (++n < 3 ? Promise.reject(busy()) : "in"), wait)).toBe("in");
    expect(waits).toHaveLength(2);
    n = 0;
    await expect(inTurn("goa", async () => (n++, Promise.reject(busy())), wait)).rejects.toThrow("lock timeout");
    expect(n).toBe(4);
  });

  it("never repeats a change that failed for another reason", async () => {
    let n = 0;
    await expect(inTurn("goa", async () => (n++, Promise.reject(new Error("denied"))))).rejects.toThrow("denied");
    expect(n).toBe(1);
  });
});
