import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DownloadError, downloadFile } from "./download";
import { mapFileName } from "./mapSource";
import { MemoryPackFiles, PIECE, readRange, savedBytes } from "./store";
import { checkMapFile, checkSmallFile, checkTicket, sha256Hex } from "./verify";
import { writeWhole } from "./store";

const pattern = (n: number) => new Uint8Array(n).map((_, i) => (i * 131 + (i >> 9)) % 256);

/** A stand-in map server that serves byte ranges, counts requests and can break on command. */
function server(file: Uint8Array, opts: { failAt?: number; cutAt?: number; ranges?: boolean; size?: number } = {}) {
  const log: string[] = [];
  const state = { ...opts };
  const fake = (async (_url: string, init?: RequestInit) => {
    const range = (init?.headers as Record<string, string>).Range;
    log.push(range);
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(range)!.map(Number);
    if (state.failAt != null && a >= state.failAt) throw new TypeError("Failed to fetch");
    if (state.ranges === false) return new Response(file as BodyInit, { status: 200 });
    const size = state.size ?? file.length;
    if (a >= size) return new Response(null, { status: 416 });
    const end = state.cutAt != null && a >= state.cutAt ? a + 1000 : b + 1;
    return new Response(file.slice(a, end) as BodyInit, { status: 206, headers: { "Content-Range": `bytes ${a}-${b}/${size}` } });
  }) as unknown as typeof fetch;
  return { fetch: fake, log, state };
}

const FILE = pattern(PIECE * 3 + 12_345);
const base = (store: MemoryPackFiles, s: ReturnType<typeof server>) => ({ url: "https://maps.test/x.pmtiles", name: "t1/map.pmtiles", bytes: FILE.length, store, fetch: s.fetch });

describe("downloading the map in pieces", () => {
  it("asks for 1 MB ranges, reports real progress and saves every byte", async () => {
    const store = new MemoryPackFiles();
    const s = server(FILE);
    const seen: number[] = [];
    expect(await downloadFile({ ...base(store, s), onProgress: (n) => seen.push(n) })).toBe(FILE.length);
    expect(s.log).toEqual([`bytes=0-${PIECE - 1}`, `bytes=${PIECE}-${PIECE * 2 - 1}`, `bytes=${PIECE * 2}-${PIECE * 3 - 1}`, `bytes=${PIECE * 3}-${FILE.length - 1}`]);
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(FILE.length);
    expect(seen.every((n, i) => i === 0 || n >= seen[i - 1])).toBe(true);
    expect(new Uint8Array(await readRange(store, "t1/map.pmtiles", 0, FILE.length))).toEqual(FILE);
  });

  it("after the connection drops, goes on from the first missing byte and fetches nothing twice", async () => {
    const store = new MemoryPackFiles();
    const s = server(FILE, { failAt: PIECE * 2 });
    await expect(downloadFile(base(store, s))).rejects.toMatchObject({ kind: "network" });
    expect(await savedBytes(store, "t1/map.pmtiles")).toBe(PIECE * 2);

    s.state.failAt = undefined;
    s.log.length = 0;
    const seen: number[] = [];
    await downloadFile({ ...base(store, s), onProgress: (n) => seen.push(n) });
    expect(s.log).toEqual([`bytes=${PIECE * 2}-${PIECE * 3 - 1}`, `bytes=${PIECE * 3}-${FILE.length - 1}`]);
    expect(seen[0]).toBe(PIECE * 2);
    expect(await sha256Hex(await readRange(store, "t1/map.pmtiles", 0, FILE.length))).toBe(await sha256Hex(FILE.buffer as ArrayBuffer));
  });

  it("does not keep a piece that arrived short", async () => {
    const store = new MemoryPackFiles();
    const s = server(FILE, { cutAt: PIECE });
    await expect(downloadFile(base(store, s))).rejects.toMatchObject({ kind: "network" });
    expect(await store.pieces("t1/map.pmtiles")).toEqual([0]);
  });

  it("throws the half-saved file away when the server's file is not the one promised", async () => {
    const store = new MemoryPackFiles();
    const first = server(FILE, { failAt: PIECE });
    await expect(downloadFile(base(store, first))).rejects.toMatchObject({ kind: "network" });
    const other = server(FILE, { size: FILE.length + 77 });
    await expect(downloadFile(base(store, other))).rejects.toMatchObject({ kind: "changed" });
    expect(await store.pieces("t1/map.pmtiles")).toEqual([]);
  });

  it("says so when the server ignores byte ranges, or is in trouble", async () => {
    await expect(downloadFile(base(new MemoryPackFiles(), server(FILE, { ranges: false })))).rejects.toMatchObject({ kind: "server" });
    const down = (async () => new Response("busy", { status: 503 })) as unknown as typeof fetch;
    await expect(downloadFile({ ...base(new MemoryPackFiles(), server(FILE)), fetch: down })).rejects.toMatchObject({ kind: "server" });
  });

  it("stops at once when asked, keeping what it has", async () => {
    const store = new MemoryPackFiles();
    const s = server(FILE);
    const stop = new AbortController();
    const p = downloadFile({ ...base(store, s), signal: stop.signal, onProgress: (n) => n >= PIECE && stop.abort() });
    await expect(p).rejects.toBeInstanceOf(DownloadError);
    await expect(p).rejects.toMatchObject({ kind: "aborted" });
    expect(await savedBytes(store, "t1/map.pmtiles")).toBeGreaterThanOrEqual(PIECE);
  });

  it("gives up on a connection that hangs without failing, keeping the pieces before it", async () => {
    const store = new MemoryPackFiles();
    const s = server(FILE);
    // The second piece never answers: the request only ends when it is aborted, as on a dead signal
    const hang = ((url: string, init?: RequestInit) =>
      /bytes=0-/.test((init?.headers as Record<string, string>).Range)
        ? s.fetch(url, init)
        : new Promise((_, no) => init!.signal!.addEventListener("abort", () => no(Object.assign(new Error("aborted"), { name: "AbortError" }))))) as unknown as typeof fetch;
    const p = downloadFile({ ...base(store, s), fetch: hang, stallMs: 30 });
    await expect(p).rejects.toMatchObject({ kind: "network" });
    expect(await savedBytes(store, "t1/map.pmtiles")).toBe(PIECE);
  });

  it("fetches only the pieces the check found damaged", async () => {
    const store = new MemoryPackFiles();
    const s = server(FILE);
    await downloadFile(base(store, s));
    await store.put("t1/map.pmtiles", 1, new Blob([new Uint8Array(PIECE) as BlobPart]));
    s.log.length = 0;
    await downloadFile({ ...base(store, s), redo: [1] });
    expect(s.log).toEqual([`bytes=${PIECE}-${PIECE * 2 - 1}`]);
    expect(new Uint8Array(await readRange(store, "t1/map.pmtiles", 0, FILE.length))).toEqual(FILE);
  });
});

describe("the check that every part arrived", () => {
  const MAP = new Uint8Array(readFileSync(join(__dirname, "fixtures", "khumbu-tiny.pmtiles")));
  const name = mapFileName("t1");

  it("passes a real map file whose size and checksum match", async () => {
    const store = new MemoryPackFiles();
    await writeWhole(store, name, new Blob([MAP as BlobPart]));
    const sha256 = await sha256Hex(MAP.buffer as ArrayBuffer);
    expect(await checkMapFile(store, name, { bytes: MAP.length, sha256 })).toEqual({ ok: true, bytes: MAP.length });
    expect(await checkMapFile(store, name, { bytes: MAP.length, sha256, pieces: [sha256], pieceBytes: PIECE })).toEqual({ ok: true, bytes: MAP.length });
  });

  it("fails a file that is missing, short, or has one wrong byte", async () => {
    const store = new MemoryPackFiles();
    const sha256 = await sha256Hex(MAP.buffer as ArrayBuffer);
    expect(await checkMapFile(store, name, { bytes: MAP.length, sha256 })).toMatchObject({ ok: false, problem: "missing" });
    await writeWhole(store, name, new Blob([MAP.slice(0, MAP.length - 1) as BlobPart]));
    expect(await checkMapFile(store, name, { bytes: MAP.length, sha256 })).toMatchObject({ ok: false, problem: "short", bytes: MAP.length - 1 });
    const flipped = MAP.slice();
    flipped[MAP.length - 5] ^= 1;
    await writeWhole(store, name, new Blob([flipped as BlobPart]));
    expect(await checkMapFile(store, name, { bytes: MAP.length, sha256 })).toMatchObject({ ok: false, problem: "changed" });
    expect(await checkMapFile(store, name, { bytes: MAP.length, sha256, pieces: [sha256], pieceBytes: PIECE })).toMatchObject({ ok: false, problem: "changed", badPieces: [0] });
  });

  it("fails a file of the right size and checksum that is not a map (a Wi-Fi sign-in page)", async () => {
    const store = new MemoryPackFiles();
    const page = new TextEncoder().encode("<html>Sign in to hotel Wi-Fi</html>".repeat(50));
    await writeWhole(store, name, new Blob([page as BlobPart]));
    expect(await checkMapFile(store, name, { bytes: page.length, sha256: await sha256Hex(page.buffer as ArrayBuffer) })).toMatchObject({ ok: false, problem: "not-a-map" });
  });

  it("checks the plan's copy by size and checksum", async () => {
    const store = new MemoryPackFiles();
    const blob = new Blob(['{"days":[]}']);
    const want = { bytes: blob.size, sha256: await sha256Hex(blob) };
    expect(await checkSmallFile(store, "t1/plan.json", want)).toMatchObject({ ok: false, problem: "missing" });
    await writeWhole(store, "t1/plan.json", blob);
    expect(await checkSmallFile(store, "t1/plan.json", want)).toEqual({ ok: true, bytes: blob.size });
    await writeWhole(store, "t1/plan.json", new Blob(['{"days":[1]}']));
    expect((await checkSmallFile(store, "t1/plan.json", want)).ok).toBe(false);
  });

  it("checks a ticket against the vault's record, and against its own last checksum", async () => {
    const pdf = new Blob([pattern(5000) as BlobPart]);
    expect(await checkTicket(undefined, { bytes: 5000 })).toMatchObject({ ok: false, problem: "missing" });
    expect(await checkTicket(pdf, { bytes: 5001 })).toMatchObject({ ok: false, problem: "short" });
    const first = await checkTicket(pdf, { bytes: 5000 });
    expect(first.ok).toBe(true);
    expect(await checkTicket(new Blob([new Uint8Array(5000) as BlobPart]), { bytes: 5000, sha256: first.sha256 })).toMatchObject({ ok: false, problem: "changed" });
  });
});
