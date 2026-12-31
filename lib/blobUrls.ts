import { repo } from "./repo";

/** Object URLs of the files on screen (photos, covers, vault files), one per file for as long as Orbit is open. */
const urlCache = new Map<string, Promise<string | null>>();
/** The ones already made, to be read without waiting: a picture that was just on screen is there in the next screen's first frame */
const ready = new Map<string, string>();

export function loadUrl(key: string): Promise<string | null> {
  let p = urlCache.get(key);
  if (!p) {
    p = repo()
      .getBlob(key)
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null);
    urlCache.set(key, p);
    void p.then((u) => {
      if (urlCache.get(key) !== p) return;
      if (u) ready.set(key, u);
      // A file another phone hasn't finished uploading: look again next time instead of caching the miss.
      else urlCache.delete(key);
    });
  }
  return p;
}

/** The URL of a file that has been loaded before, else null. */
export function readyUrl(key: string | null | undefined): string | null {
  return (key && ready.get(key)) || null;
}

export function forgetBlobUrl(key: string) {
  const p = urlCache.get(key);
  urlCache.delete(key);
  ready.delete(key);
  p?.then((u) => u && URL.revokeObjectURL(u));
}
