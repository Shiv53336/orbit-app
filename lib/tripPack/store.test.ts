import { describe, expect, it } from "vitest";
import { MemoryPackFiles, PIECE, readRange, readWhole, savedBytes, writeWhole } from "./store";

const bytes = (n: number, seed = 0) => new Uint8Array(n).map((_, i) => (i * 31 + seed) % 251);
const blob = (u: Uint8Array) => new Blob([u as BlobPart]);

describe("pack files kept in pieces", () => {
  it("reads any byte range back, across piece edges", async () => {
    const store = new MemoryPackFiles();
    const data = bytes(PIECE * 2 + 5000);
    await writeWhole(store, "t1/map.pmtiles", blob(data));
    expect(await store.pieces("t1/map.pmtiles")).toEqual([0, 1, 2]);
    for (const [off, len] of [[0, 127], [PIECE - 10, 20], [PIECE * 2 - 1, 3000], [PIECE * 2 + 4990, 10]] as const) {
      expect(new Uint8Array(await readRange(store, "t1/map.pmtiles", off, len))).toEqual(data.slice(off, off + len));
    }
  });

  it("returns what there is at the end of the file, not padding", async () => {
    const store = new MemoryPackFiles();
    await writeWhole(store, "f", blob(bytes(100)));
    expect((await readRange(store, "f", 90, 50)).byteLength).toBe(10);
  });

  it("refuses to read through a missing piece", async () => {
    const store = new MemoryPackFiles();
    await store.put("f", 0, blob(bytes(PIECE)));
    await store.put("f", 2, blob(bytes(PIECE)));
    await expect(readRange(store, "f", PIECE - 5, 10)).rejects.toThrow(/piece 1 is missing/);
  });

  it("counts only the unbroken start of a half-saved file", async () => {
    const store = new MemoryPackFiles();
    expect(await savedBytes(store, "f")).toBe(0);
    await store.put("f", 0, blob(bytes(PIECE)));
    await store.put("f", 1, blob(bytes(PIECE)));
    await store.put("f", 3, blob(bytes(PIECE)));
    expect(await savedBytes(store, "f")).toBe(PIECE * 2);
    await store.put("f", 2, blob(bytes(700)));
    expect(await savedBytes(store, "f")).toBe(PIECE * 2 + 700);
  });

  it("removes one file, or everything under a trip", async () => {
    const store = new MemoryPackFiles();
    await writeWhole(store, "t1/map.pmtiles", blob(bytes(10)));
    await writeWhole(store, "t1/plan.json", blob(bytes(10)));
    await writeWhole(store, "t10/plan.json", blob(bytes(10)));
    await store.remove("t1/plan.json");
    expect((await store.names()).sort()).toEqual(["t1/map.pmtiles", "t10/plan.json"]);
    await store.remove("t1/");
    expect(await store.names()).toEqual(["t10/plan.json"]);
  });

  it("writes a whole small file over the old one and reads it back", async () => {
    const store = new MemoryPackFiles();
    await writeWhole(store, "p", blob(bytes(PIECE + 9)));
    await writeWhole(store, "p", blob(bytes(40, 7)));
    expect(new Uint8Array(await (await readWhole(store, "p"))!.arrayBuffer())).toEqual(bytes(40, 7));
    expect(await readWhole(store, "nothing")).toBeUndefined();
  });
});
