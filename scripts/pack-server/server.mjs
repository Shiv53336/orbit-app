#!/usr/bin/env node
/**
 * Orbit pack server: cuts a trip's offline map out of a Protomaps planet file and serves it.
 * Plain Node (20 or newer), no packages. Needs the `pmtiles` command-line tool on the same machine.
 * Full instructions: docs/TRIP_PACK.md.
 *
 *   PLANET=/data/planet.pmtiles PACK_DIR=/data/packs PORT=8090 node scripts/pack-server/server.mjs
 *
 * What it answers (all under the address the app has in NEXT_PUBLIC_PACK_URL):
 *   GET  /v1/health                 {"ok":true,...}
 *   POST /v1/packs                  body {"boxes":[[west,south,east,north],...],"maxZoom":14}
 *                                   -> the manifest: id, url, bytes, sha256, pieces[], minZoom, maxZoom, boxes
 *                                   The same boxes and zoom give the same id: a trip is cut once, however
 *                                   many phones ask. If the cut comes out over MAX_MB the zoom is lowered
 *                                   one level at a time until it fits (never below MIN_ZOOM: then 413).
 *   GET  /v1/files/<id>.pmtiles     the file, with byte ranges (the phone downloads it 1 MB at a time)
 *
 * Settings (environment):
 *   PLANET     the planet file: a path, or an https address (pmtiles reads only the ranges it needs)
 *   PACK_DIR   where cuts are kept (default ./packs)
 *   PORT       default 8090
 *   PMTILES    the pmtiles program (default "pmtiles")
 *   MAX_MB     largest pack served (default 40)
 *   MAX_KM2    largest area accepted, summed over the boxes (default 150000)
 *   MAX_BOXES  default 120 (the app sends at most that)
 *   KEEP_DAYS  cuts not asked for in this many days are deleted (default 60)
 *   ALLOW_ORIGIN  the Access-Control-Allow-Origin value (default "*": the files are public map data)
 *   PLANET_LABEL  shown in manifests, e.g. the build date 20261220
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const env = process.env;
const PLANET = env.PLANET;
const PACK_DIR = env.PACK_DIR || "./packs";
const PORT = Number(env.PORT || 8090);
const PMTILES = env.PMTILES || "pmtiles";
const MAX_BYTES = Number(env.MAX_MB || 40) * 1024 * 1024;
const MAX_KM2 = Number(env.MAX_KM2 || 150_000);
const MAX_BOXES = Number(env.MAX_BOXES || 120);
const KEEP_MS = Number(env.KEEP_DAYS || 60) * 86_400_000;
const ALLOW_ORIGIN = env.ALLOW_ORIGIN || "*";
const TOP_ZOOM = 15;
const MIN_ZOOM = 10;
/** The app keeps the file in pieces of this size and checks each one */
const PIECE = 1024 * 1024;

if (!PLANET) {
  console.error("Set PLANET to the planet file (a path or an https address). See docs/TRIP_PACK.md.");
  process.exit(1);
}

// ---------- the request: boxes and zoom ----------

const round = (n) => Math.round(n * 100) / 100;

/** Throws a message for the caller when the request is not one this server will cut. */
export function readRequest(body) {
  const boxes = body?.boxes;
  if (!Array.isArray(boxes) || boxes.length === 0) throw new Error("boxes: a list of [west, south, east, north] is needed");
  if (boxes.length > MAX_BOXES) throw new Error(`boxes: at most ${MAX_BOXES}`);
  let km2 = 0;
  const clean = boxes.map((b) => {
    if (!Array.isArray(b) || b.length !== 4 || b.some((n) => typeof n !== "number" || !Number.isFinite(n))) throw new Error("each box is four numbers: west, south, east, north");
    const [w, s, e, n] = b.map(round);
    if (w < -180 || e > 180 || s < -85 || n > 85 || w >= e || s >= n) throw new Error("a box is out of range or inside out");
    km2 += (e - w) * 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180) * (n - s) * 111.32;
    return [w, s, e, n];
  });
  if (km2 > MAX_KM2) throw Object.assign(new Error(`the area is ${Math.round(km2)} km2; at most ${MAX_KM2}`), { status: 413 });
  const maxZoom = Math.min(TOP_ZOOM, Math.max(MIN_ZOOM, Math.round(Number(body.maxZoom) || 14)));
  clean.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
  return { boxes: clean, maxZoom };
}

const idOf = (req) => createHash("sha256").update(JSON.stringify([req.boxes, req.maxZoom])).digest("hex").slice(0, 24);

/** The boxes as one GeoJSON MultiPolygon, the shape `pmtiles extract --region` takes. */
const region = (boxes) => ({ type: "MultiPolygon", coordinates: boxes.map(([w, s, e, n]) => [[[w, s], [e, s], [e, n], [w, n], [w, s]]]) });

// ---------- cutting ----------

const making = new Map();

async function sha256File(path) {
  const whole = createHash("sha256");
  const pieces = [];
  let piece = createHash("sha256");
  let inPiece = 0;
  for await (const chunk of createReadStream(path)) {
    whole.update(chunk);
    let at = 0;
    while (at < chunk.length) {
      const take = Math.min(chunk.length - at, PIECE - inPiece);
      piece.update(chunk.subarray(at, at + take));
      inPiece += take;
      at += take;
      if (inPiece === PIECE) {
        pieces.push(piece.digest("hex"));
        piece = createHash("sha256");
        inPiece = 0;
      }
    }
  }
  if (inPiece > 0) pieces.push(piece.digest("hex"));
  return { sha256: whole.digest("hex"), pieces };
}

async function cut(id, req) {
  const tmp = join(PACK_DIR, `${id}.part.pmtiles`);
  const regionFile = join(PACK_DIR, `${id}.region.json`);
  await writeFile(regionFile, JSON.stringify(region(req.boxes)));
  try {
    for (let z = req.maxZoom; z >= MIN_ZOOM; z--) {
      await rm(tmp, { force: true });
      const started = Date.now();
      await run(PMTILES, ["extract", PLANET, tmp, `--region=${regionFile}`, `--maxzoom=${z}`, "--quiet"], { maxBuffer: 16 * 1024 * 1024 });
      const { size } = await stat(tmp);
      console.log(`[cut] ${id} zoom ${z}: ${(size / 1048576).toFixed(1)} MB in ${Date.now() - started} ms`);
      if (size > MAX_BYTES) continue; // too big: one zoom level less
      const sums = await sha256File(tmp);
      const header = await readHeaderZooms(tmp);
      const manifest = { id, url: `v1/files/${id}.pmtiles`, bytes: size, ...sums, pieceBytes: PIECE, minZoom: header.minZoom, maxZoom: header.maxZoom, boxes: req.boxes, planet: env.PLANET_LABEL || undefined, madeAt: Date.now() };
      await rename(tmp, join(PACK_DIR, `${id}.pmtiles`));
      await writeFile(join(PACK_DIR, `${id}.json`), JSON.stringify(manifest));
      return manifest;
    }
    throw Object.assign(new Error(`over ${MAX_BYTES / 1048576} MB even at zoom ${MIN_ZOOM}`), { status: 413 });
  } finally {
    await rm(tmp, { force: true });
    await rm(regionFile, { force: true });
  }
}

/** Min and max zoom from the PMTiles v3 header (bytes 100 and 101). */
async function readHeaderZooms(path) {
  const chunks = [];
  for await (const c of createReadStream(path, { start: 0, end: 126 })) chunks.push(c);
  const h = Buffer.concat(chunks);
  if (h.subarray(0, 7).toString() !== "PMTiles" || h[7] !== 3) throw new Error("the cut is not a PMTiles v3 file");
  return { minZoom: h[100], maxZoom: h[101] };
}

async function manifestFor(req) {
  const id = idOf(req);
  try {
    const manifest = JSON.parse(await readFile(join(PACK_DIR, `${id}.json`), "utf8"));
    await stat(join(PACK_DIR, `${id}.pmtiles`));
    const now = new Date();
    await utimes(join(PACK_DIR, `${id}.json`), now, now).catch(() => {}); // asked for today: keep it
    return manifest;
  } catch {
    /* not cut yet */
  }
  // Two phones asking for the same trip at once share one cut
  if (!making.has(id)) making.set(id, cut(id, req).finally(() => making.delete(id)));
  return making.get(id);
}

/** Deletes cuts nobody has asked for in KEEP_DAYS. Runs at start and once a day. */
async function sweep() {
  const cutoff = Date.now() - KEEP_MS;
  for (const name of await readdir(PACK_DIR).catch(() => [])) {
    if (!name.endsWith(".json") || name.endsWith(".region.json")) continue;
    const s = await stat(join(PACK_DIR, name)).catch(() => null);
    if (s && s.mtimeMs < cutoff) {
      await rm(join(PACK_DIR, name), { force: true });
      await rm(join(PACK_DIR, name.replace(/\.json$/, ".pmtiles")), { force: true });
      console.log(`[sweep] removed ${name}`);
    }
  }
}

// ---------- http ----------

const CORS = {
  "Access-Control-Allow-Origin": ALLOW_ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range",
  "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges",
  "Access-Control-Max-Age": "86400",
};

const json = (res, status, body) => res.writeHead(status, { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body));

async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error("request too large"), { status: 413 });
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

async function serveFile(req, res, id) {
  const path = join(PACK_DIR, `${id}.pmtiles`);
  const s = await stat(path).catch(() => null);
  if (!s) return json(res, 404, { error: "no such pack" });
  const head = { ...CORS, "Content-Type": "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=31536000, immutable" };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
  if (!m) {
    res.writeHead(200, { ...head, "Content-Length": s.size });
    return req.method === "HEAD" ? res.end() : createReadStream(path).pipe(res);
  }
  const from = Number(m[1]);
  const to = m[2] ? Math.min(Number(m[2]), s.size - 1) : s.size - 1;
  if (from > to) return res.writeHead(416, { ...CORS, "Content-Range": `bytes */${s.size}` }).end();
  res.writeHead(206, { ...head, "Content-Range": `bytes ${from}-${to}/${s.size}`, "Content-Length": to - from + 1 });
  if (req.method === "HEAD") return res.end();
  createReadStream(path, { start: from, end: to }).pipe(res);
}

export const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://x").pathname.replace(/\/+$/, "");
    if (req.method === "OPTIONS") return res.writeHead(204, CORS).end();
    if (path.endsWith("/v1/health")) return json(res, 200, { ok: true, planet: env.PLANET_LABEL ?? null, maxMB: MAX_BYTES / 1048576 });
    if (path.endsWith("/v1/packs") && req.method === "POST") return json(res, 200, await manifestFor(readRequest(await readBody(req))));
    const file = /\/v1\/files\/([0-9a-f]{24})\.pmtiles$/.exec(path);
    if (file && (req.method === "GET" || req.method === "HEAD")) return await serveFile(req, res, file[1]);
    json(res, 404, { error: "not found" });
  } catch (e) {
    const status = e.status ?? (e instanceof SyntaxError || /box|boxes/.test(e.message) ? 400 : 500);
    if (status === 500) console.error("[error]", e.stderr || e.message);
    json(res, status, { error: status === 500 ? "could not make the pack" : e.message });
  }
});

await mkdir(PACK_DIR, { recursive: true });
await sweep();
setInterval(sweep, 86_400_000).unref();
server.listen(PORT, () => console.log(`Orbit pack server on :${PORT}, planet ${PLANET}, packs in ${PACK_DIR}, at most ${MAX_BYTES / 1048576} MB each`));
