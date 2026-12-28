import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { freeName, zipOneByOne } from "./zipStream";

const bytes = (n: number, fill: number) => new Uint8Array(n).fill(fill);

describe("an album saved as one .zip", () => {
  it("loads a photo only when its turn comes, and lets it go before the next", async () => {
    const order: string[] = [];
    let open = 0;
    let most = 0;
    const photo = (name: string, size: number, fill: number) => ({
      load: async () => {
        open++;
        most = Math.max(most, open);
        order.push(`load ${name}`);
        const blob = new Blob([bytes(size, fill)]);
        // Stands in for "let go": the next load must not start before this one was read to its end
        const slice = blob.slice.bind(blob);
        blob.slice = (start?: number, end?: number) => {
          if ((end ?? size) >= size) {
            order.push(`done ${name}`);
            open--;
          }
          return slice(start, end);
        };
        return { blob, name };
      },
    });
    const { zip, count } = await zipOneByOne([photo("a.jpg", 5_000_000, 1), photo("b.jpg", 9_000_000, 2), photo("c.jpg", 10, 3)]);
    expect(order).toEqual(["load a.jpg", "done a.jpg", "load b.jpg", "done b.jpg", "load c.jpg", "done c.jpg"]);
    expect(most).toBe(1);
    expect(count).toBe(3);
    const out = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(out)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(out["a.jpg"].length).toBe(5_000_000);
    expect(out["b.jpg"].length).toBe(9_000_000);
    expect(out["b.jpg"][8_999_999]).toBe(2);
    expect([...out["c.jpg"]]).toEqual(Array(10).fill(3));
  });

  it("leaves out a photo that can't be read, keeps an empty file, and never uses a name twice", async () => {
    const file = (name: string, text: string | null) => ({ load: async () => (text === null ? undefined : { blob: new Blob([text]), name }) });
    const { zip, count } = await zipOneByOne([file("IMG 1.jpg", "one"), file("gone.jpg", null), file("IMG 1.jpg", "two"), file("empty.txt", "")]);
    expect(count).toBe(3);
    const out = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(out)).toEqual(["IMG_1.jpg", "IMG_1-2.jpg", "empty.txt"]);
    expect(new TextDecoder().decode(out["IMG_1-2.jpg"])).toBe("two");
    expect(out["empty.txt"].length).toBe(0);
    const used = new Set<string>();
    expect([freeName("a.jpg", used), freeName("a.jpg", used), freeName("a.jpg", used)]).toEqual(["a.jpg", "a-2.jpg", "a-3.jpg"]);
  });
});
