import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PMTiles } from "pmtiles";
import { describe, expect, it } from "vitest";
import { SavedFileSource, forgetSavedMap, mapFileName, openSavedMap, readMapInfo } from "./mapSource";
import { MemoryPackFiles, writeWhole } from "./store";

/**
 * fixtures/khumbu-tiny.pmtiles is a real PMTiles v3 archive (zoom 0 to 9) made with tippecanoe from a few
 * hand-drawn shapes of the Everest region. It is not OpenStreetMap data: it tests the file format only.
 */
const FIXTURE = readFileSync(join(__dirname, "fixtures", "khumbu-tiny.pmtiles"));

async function saved(tripId = "t1") {
  const store = new MemoryPackFiles();
  await writeWhole(store, mapFileName(tripId), new Blob([FIXTURE as BlobPart]));
  return store;
}

describe("a map file saved in the pack", () => {
  it("is read by the pmtiles library from saved pieces: header, then a real tile", async () => {
    const store = await saved();
    const info = await readMapInfo(store, mapFileName("t1"));
    expect(info).toMatchObject({ minZoom: 0, maxZoom: 9, vector: true });
    expect(info.bounds.map((n) => +n.toFixed(1))).toEqual([86.3, 27.4, 87.3, 28.3]);

    const p = new PMTiles(new SavedFileSource(store, mapFileName("t1"), "k"));
    // Zoom 9 tile over Namche Bazaar (86.71 E, 27.81 N)
    const tile = await p.getZxy(9, 379, 214);
    expect(tile?.data.byteLength).toBeGreaterThan(100);
    expect(await p.getZxy(9, 0, 0)).toBeUndefined();
  });

  it("fails loudly on a file that is not a map", async () => {
    const store = new MemoryPackFiles();
    await writeWhole(store, mapFileName("t1"), new Blob(["<html>Not found</html>".repeat(20)]));
    await expect(readMapInfo(store, mapFileName("t1"))).rejects.toThrow();
  });

  it("hands MapLibre a style that reads through the pmtiles protocol, registered once", async () => {
    const store = await saved();
    const info = await readMapInfo(store, mapFileName("t1"));
    const calls: string[] = [];
    let load: ((req: { url: string; type?: string }, abort: AbortController) => Promise<{ data: unknown }>) | undefined;
    const ml = { addProtocol: (name: string, fn: never) => (calls.push(name), (load = fn)) };
    const map = openSavedMap(store, "t1", info);
    const style = map.style(ml) as { sources: { pack: { url: string } } };
    map.style(ml, { dark: true });
    expect(calls).toEqual(["pmtiles"]);
    expect(style.sources.pack.url).toBe("pmtiles://orbit-pack-t1");

    // What MapLibre does next: ask for the tile list, then a tile.
    const json = (await load!({ url: style.sources.pack.url, type: "json" }, new AbortController())).data as { tiles: string[]; maxzoom: number };
    expect(json.maxzoom).toBe(9);
    const tile = (await load!({ url: json.tiles[0].replace("{z}", "9").replace("{x}", "379").replace("{y}", "214") }, new AbortController())).data as ArrayBuffer;
    expect(tile.byteLength).toBeGreaterThan(100);
    forgetSavedMap("t1");
  });
});
