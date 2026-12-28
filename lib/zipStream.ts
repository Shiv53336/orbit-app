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

export function safeName(name: string): string {
  return name.replace(/[^\w.\-]+/g, "_") || "orbit-file";
}

/** A name not used yet in this archive: "IMG_1.jpg", then "IMG_1-2.jpg". */
export function freeName(name: string, used: Set<string>): string {
  let out = safeName(name);
  for (let i = 2; used.has(out); i++) out = safeName(name).replace(/(\.\w+)?$/, (ext) => `-${i}${ext}`);
  used.add(out);
  return out;
}

export async function zipOneByOne(files: LazyFile[]): Promise<{ zip: Blob; count: number }> {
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
  for (const f of files) {
    const got = await f.load();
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
