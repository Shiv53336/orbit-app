/**
 * A .zip made one file at a time. The album download used to load every original into memory, copy each
 * into a second buffer and then build the archive as a third: 200 photos of 15 MB is several gigabytes on a
 * phone that has one or two. Here a file is loaded only when its turn comes, goes into the archive in
 * slices, and what is finished is handed to the browser as a Blob (which it may keep on disk) every few
 * megabytes, so memory holds about one file at a time whatever the size of the album.
 */
export interface NamedBlob {
  blob: Blob;
  name: string;
}

/** A file that is fetched only when it is needed. Undefined: it could not be read, and is left out. */
export interface LazyFile {
  load(): Promise<NamedBlob | undefined>;
}

const SLICE = 4 * 1024 * 1024;
const HAND_OVER = 32 * 1024 * 1024;

/** Safe as a file name everywhere, and still readable: letters of every script stay, with their vowel signs. */
export function safeName(name: string): string {
  const [, base, ext] = name.trim().match(/^(.*?)(\.\w{1,8})?$/s) ?? [];
  const clean = (base ?? "").replace(/[^\p{L}\p{M}\p{N}_.\-]+/gu, "_").replace(/^\.+/, "");
  // Counted in characters, not cut through one: a file name has room for about 250 bytes
  return ([...clean].slice(0, 70).join("") || "orbit-file") + (ext ?? "");
}

/** A name not used yet in this archive: "IMG_1.jpg", then "IMG_1-2.jpg". */
export function freeName(name: string, used: Set<string>): string {
  let out = safeName(name);
  for (let i = 2; used.has(out); i++) out = safeName(name).replace(/(\.\w+)?$/, (ext) => `-${i}${ext}`);
  used.add(out);
  return out;
}

/** While files are taken out one by one: told how many are done, and asked whether to go on. */
export interface Watch {
  onStep?: (done: number) => void;
  stopped?: () => boolean;
}
export class Stopped extends Error {}

export async function zipOneByOne(files: LazyFile[], watch: Watch = {}): Promise<{ zip: Blob; count: number }> {
  const { Zip, ZipPassThrough } = await import("fflate");
  let done = new Blob([], { type: "application/zip" });
  let parts: BlobPart[] = [];
  let waiting = 0;
  let failed: Error | null = null;
  let finished = false;
  const archive = new Zip((err, chunk, final) => {
    if (err) failed = err;
    else {
      parts.push(chunk as BlobPart);
      waiting += chunk.length;
    }
    if (final) finished = true;
  });
  const handOver = () => {
    done = new Blob([done, ...parts], { type: "application/zip" });
    parts = [];
    waiting = 0;
  };
  const used = new Set<string>();
  let count = 0;
  let tried = 0;
  for (const f of files) {
    if (watch.stopped?.()) throw new Stopped();
    const got = await f.load();
    watch.onStep?.(++tried);
    if (!got) continue;
    // Photos and PDFs are already compressed: stored, not deflated
    const entry = new ZipPassThrough(freeName(got.name, used));
    archive.add(entry);
    if (got.blob.size === 0) entry.push(new Uint8Array(0), true);
    for (let at = 0; at < got.blob.size; at += SLICE) {
      entry.push(new Uint8Array(await got.blob.slice(at, at + SLICE).arrayBuffer()), at + SLICE >= got.blob.size);
      if (failed) throw failed;
      if (waiting >= HAND_OVER) handOver();
    }
    count++;
  }
  archive.end();
  if (failed) throw failed;
  if (!finished) throw new Error("The archive could not be finished");
  handOver();
  return { zip: done, count };
}
