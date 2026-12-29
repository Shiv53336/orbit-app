import { afterEach, describe, expect, it, vi } from "vitest";
import { makeReader, type PieceStore } from "./mapTiles";

const store = () => {
  const kept = new Map<string, ArrayBuffer>();
  return { kept, get: async (k: string) => kept.get(k) ?? null, put: async (k: string, d: ArrayBuffer) => void kept.set(k, d) } satisfies PieceStore & { kept: Map<string, ArrayBuffer> };
};
const about = (folder: string) => new Response(JSON.stringify({ tiles: [`https://tiles.test/${folder}/{z}/{x}/{y}.pbf`] }));
const text = (b: ArrayBuffer) => new TextDecoder().decode(b);

afterEach(() => vi.unstubAllGlobals());

describe("the online map's pieces", () => {
  it("come from the folder the server names, and are there again with no signal", async () => {
    const s = store();
    const fetchMock = vi.fn(async (url: string) => (url.endsWith("about") ? about("v1") : new Response(url)));
    vi.stubGlobal("fetch", fetchMock);
    const piece = makeReader("https://tiles.test/about", s);
    expect(text(await piece(5, 1, 2))).toBe("https://tiles.test/v1/5/1/2.pbf");
    await piece(5, 1, 3);
    // The description is asked for once
    expect(fetchMock.mock.calls.filter(([u]) => u.endsWith("about"))).toHaveLength(1);

    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    const later = makeReader("https://tiles.test/about", s);
    expect(text(await later(5, 1, 2))).toBe("https://tiles.test/v1/5/1/2.pbf");
    await expect(later(5, 9, 9)).rejects.toThrow("offline");
  });

  it("a new version of the map on the server: the old folder is gone, today's is asked for", async () => {
    let now = "v1";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("about") ? about(now) : url.includes(`/${now}/`) ? new Response("ok") : new Response("", { status: 404 }))));
    const piece = makeReader("https://tiles.test/about", store());
    expect(text(await piece(1, 0, 0))).toBe("ok");
    now = "v2";
    expect(text(await piece(1, 0, 1))).toBe("ok");
  });

  it("open sea is an empty piece, not a fault", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("about") ? about("v1") : new Response(null, { status: 204 }))));
    expect((await makeReader("https://tiles.test/about", store())(3, 0, 0)).byteLength).toBe(0);
  });
});
