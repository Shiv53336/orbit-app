/**
 * Things shared to Orbit from other apps on Android (UX-29). MainActivity copies the item into
 * the app's cache (shared/) and describes it in shared/pending.json; this reads and clears it.
 * On the web there is nothing to read.
 */
import { isNative } from "./native";
import { isTrackFile } from "./track";

export interface SharedIn {
  file?: File;
  text?: string;
  /** Several photos shared at once: the pages of one plan */
  files?: File[];
  /** It could not be taken: over 25 MB */
  tooBig?: boolean;
  /** What to call it: the file's name, or the first words of the text */
  label: string;
}

interface Pending {
  path?: string;
  name?: string;
  mime?: string;
  text?: string;
  /** Shared together ("Select two pages, Share") */
  items?: { path: string; name?: string; mime?: string }[];
  tooBig?: boolean;
}

/** A photo, by its type or, when another app sends it as a general file, by its name */
export const isPhotoFile = (f: Pick<File, "type" | "name">): boolean => /^image\//i.test(f.type) || (!/^(?:text\/|application\/pdf)/i.test(f.type) && /\.(?:png|jpe?g|webp|heic|heif)$/i.test(f.name.trim()));

/** What Orbit does with a shared item: read it into the plan, put it on the days as a track, or say it can't. */
export function shareKind(s: SharedIn): "plan" | "track" | "other" | "big" {
  if (s.tooBig) return "big";
  if (s.files) return s.files.every(isPhotoFile) ? "plan" : "other";
  if (!s.file) return "plan";
  const { name, type } = s.file;
  if (isTrackFile(name, type)) return "track";
  // Files the plan import reads. The phone may give any of them a general type, so the name counts too
  return /^(image\/|text\/plain|application\/pdf)/i.test(type) || /\.(pdf|png|jpe?g|webp|heic|heif|txt)$/i.test(name.trim()) ? "plan" : "other";
}

/** The shared item, read once; null when nothing was shared (or not on Android). */
export async function readPendingShare(): Promise<SharedIn | null> {
  if (!isNative()) return null;
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  let info: Pending;
  try {
    const r = await Filesystem.readFile({ path: "shared/pending.json", directory: Directory.Cache, encoding: Encoding.UTF8 });
    info = JSON.parse(String(r.data)) as Pending;
  } catch {
    return null;
  }
  await Filesystem.deleteFile({ path: "shared/pending.json", directory: Directory.Cache }).catch(() => undefined);
  if (info.text) return { text: info.text, label: labelOfText(info.text, info.name) };
  if (info.tooBig) return { tooBig: true, label: info.name ?? "Shared file" };
  const take = async (it: { path: string; name?: string; mime?: string }) => {
    const r = await Filesystem.readFile({ path: it.path, directory: Directory.Cache });
    const data = r.data instanceof Blob ? r.data : base64ToBlob(String(r.data), it.mime ?? "application/octet-stream");
    const file = new File([data], it.name ?? "Shared file", { type: it.mime ?? data.type });
    await Filesystem.deleteFile({ path: it.path, directory: Directory.Cache }).catch(() => undefined);
    return file;
  };
  try {
    if (info.items?.length) {
      const files: File[] = [];
      for (const it of info.items) files.push(await take(it));
      return files.length > 1 ? { files, label: `${files.length} ${files.every(isPhotoFile) ? "photos" : "files"}` } : { file: files[0], label: files[0].name };
    }
    if (!info.path) return null;
    const file = await take({ path: info.path, name: info.name, mime: info.mime });
    return { file, label: file.name };
  } catch {
    return null;
  }
}

export function labelOfText(text: string, subject?: string): string {
  if (subject?.trim()) return subject.trim().slice(0, 60);
  const first = text.trim().split(/\s+/).slice(0, 8).join(" ");
  return first.length < text.trim().length ? `${first}…` : first;
}

export function base64ToBlob(b64: string, mime: string): Blob {
  const bin = atob(b64.replace(/^data:[^,]*,/, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Held between "which trip?" and that trip opening it: each for the trip it was picked for, so it never opens in another */
const held = new Map<string, SharedIn>();
export function holdShared(tripId: string, s: SharedIn): void {
  held.set(tripId, s);
}
export function takeHeldShared(tripId: string): SharedIn | null {
  const s = held.get(tripId) ?? null;
  held.delete(tripId);
  return s;
}

/** Calls back when something may have been shared: now, when the app comes back, and on the native event. */
export function watchShares(check: () => void): () => void {
  if (!isNative()) return () => undefined;
  check();
  const onEvent = () => check();
  const onVisible = () => document.visibilityState === "visible" && check();
  window.addEventListener("orbitshare", onEvent);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    window.removeEventListener("orbitshare", onEvent);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
