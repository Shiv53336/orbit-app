"use client";

import { freeName, safeName, Stopped, zipOneByOne, type LazyFile, type NamedBlob, type Watch } from "./zipStream";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { installInvite, type InstallReferrer } from "./installInvite";
import { codeFromLink, inviteLink } from "./router";

/** True inside the Android/iOS app (Capacitor), false in a browser or installed PWA. */
export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function isCancel(err: unknown): boolean {
  return /cancel/i.test(String((err as Error)?.message ?? err));
}

/**
 * Save or open a file.
 * - Browser: a normal download.
 * - App: writes it to the app cache and opens Android's share sheet
 *   (Save to Files/Drive, open in a PDF viewer, send on WhatsApp…), because a
 *   WebView can't do browser-style downloads.
 */
export async function saveFile(blob: Blob, fileName: string, title?: string): Promise<"shared" | "downloaded" | "cancelled" | "failed"> {
  if (isNative()) {
    try {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
      await clearShared();
      const { uri } = await Filesystem.writeFile({
        path: `shared/${Date.now()}-${safeName(fileName)}`,
        data: await blobToBase64(blob),
        directory: Directory.Cache,
        recursive: true,
      });
      await Share.share({ title: title ?? fileName, files: [uri], dialogTitle: title ?? fileName });
      return "shared";
    } catch (err) {
      return isCancel(err) ? "cancelled" : "failed";
    }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

export type { LazyFile, NamedBlob } from "./zipStream";

async function zipBlobs(files: NamedBlob[]): Promise<Blob> {
  const { zip } = await import("fflate");
  const entries: Record<string, [Uint8Array, { level: 0 }]> = {};
  const used = new Set<string>();
  for (const f of files) {
    const name = freeName(f.name, used);
    // Photos and PDFs are already compressed: store, don't deflate.
    entries[name] = [new Uint8Array(await f.blob.arrayBuffer()), { level: 0 }];
  }
  const out = await new Promise<Uint8Array>((resolve, reject) => zip(entries, (err, data) => (err ? reject(err) : resolve(data))));
  return new Blob([out as BlobPart], { type: "application/zip" });
}

/**
 * Several files at once (a day's photos, a selection):
 * - App: one share sheet with every file (save to Gallery/Drive, WhatsApp…)
 * - Browser: a single file downloads as is; more come as one .zip
 */
export async function saveFiles(files: NamedBlob[], zipName: string, title: string): Promise<"shared" | "downloaded" | "cancelled" | "failed"> {
  if (!files.length) return "failed";
  if (isNative()) {
    try {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
      await clearShared();
      const uris: string[] = [];
      const used = new Set<string>();
      const stamp = Date.now();
      for (const f of files) {
        // Two photos of the same name (WhatsApp numbers them alike on every phone) each get a file
        const { uri } = await Filesystem.writeFile({ path: `shared/${stamp}/${freeName(f.name, used)}`, data: await blobToBase64(f.blob), directory: Directory.Cache, recursive: true });
        uris.push(uri);
      }
      await Share.share({ title, files: uris, dialogTitle: title });
      return "shared";
    } catch (err) {
      return isCancel(err) ? "cancelled" : "failed";
    }
  }
  if (files.length === 1) return saveFile(files[0].blob, files[0].name, title);
  try {
    return await saveFile(await zipBlobs(files), zipName.endsWith(".zip") ? zipName : `${zipName}.zip`, title);
  } catch {
    return "failed";
  }
}

type Outcome = "saved" | "shared" | "downloaded" | "cancelled" | "failed" | "stopped";

/** Orbit's own Android part (GalleryPlugin.java): what a WebView can't do with a photo. */
interface GalleryPlugin {
  /** gallery: files can go straight into the phone's gallery (Android 10+). heic: the phone can read HEIC photos (Android 9+) */
  can(): Promise<{ gallery: boolean; heic: boolean }>;
  /** Copies a file of Orbit's cache into the gallery's Orbit album, and removes it from the cache */
  save(opts: { uri: string; name: string; mime: string }): Promise<void>;
  /** A HEIC photo in the cache becomes a JPEG beside it */
  toJpeg(opts: { uri: string }): Promise<{ path: string }>;
  /** Whether "Use 24-hour format" is on in the phone's settings */
  clock(): Promise<{ h24: boolean }>;
}
const Gallery = registerPlugin<GalleryPlugin>("OrbitGallery");

/** The phone's own 24-hour setting, which a WebView can't see. null in a browser, or when it can't be read. */
export async function phoneClock24(): Promise<boolean | null> {
  if (!isNative() || !Capacitor.isPluginAvailable("OrbitGallery")) return null;
  return Gallery.clock().then((c) => c.h24, () => null);
}

async function galleryCan(): Promise<{ gallery: boolean; heic: boolean }> {
  if (!isNative() || !Capacitor.isPluginAvailable("OrbitGallery")) return { gallery: false, heic: false };
  return Gallery.can().catch(() => ({ gallery: false, heic: false }));
}

/** Files written for other apps to read: left where they are for a while after sharing, then cleared */
const SHARED = "shared";
const READ_BY = 30 * 60_000;

/** Every save and share left a full copy of the photos in Orbit's own storage for good. Those older than half an hour go. */
export async function clearShared(now = Date.now()): Promise<void> {
  if (!isNative()) return;
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { files } = await Filesystem.readdir({ path: SHARED, directory: Directory.Cache }).catch(() => ({ files: [] }));
  for (const f of files) {
    // Orbit's own copies begin with the moment they were made; what another app shared to Orbit has another name
    const made = Number(/^(\d{13})(?:-|$)/.exec(f.name)?.[1] ?? NaN);
    if (!(now - made > READ_BY)) continue;
    const path = `${SHARED}/${f.name}`;
    await (f.type === "directory" ? Filesystem.rmdir({ path, directory: Directory.Cache, recursive: true }) : Filesystem.deleteFile({ path, directory: Directory.Cache })).catch(() => undefined);
  }
}

/** A HEIC photo as a JPEG, by the phone itself. Null where that can't be done (a browser, Android 8 and older). */
export async function heicToJpeg(file: Blob): Promise<Blob | null> {
  if (!(await galleryCan()).heic) return null;
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const path = `${SHARED}/${Date.now()}-photo.heic`;
  const drop = (p: string) => Filesystem.deleteFile({ path: p, directory: Directory.Cache }).catch(() => undefined);
  let made = "";
  try {
    const { uri } = await Filesystem.writeFile({ path, data: await blobToBase64(file), directory: Directory.Cache, recursive: true });
    made = `${SHARED}/${(await Gallery.toJpeg({ uri })).path}`;
    const { data } = await Filesystem.readFile({ path: made, directory: Directory.Cache });
    if (data instanceof Blob) return data;
    return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/jpeg" });
  } catch {
    return null;
  } finally {
    await drop(path);
    if (made) await drop(made);
  }
}

/**
 * Photos and videos kept on the phone, many or large ones too (an album's originals): each one is loaded only when its
 * turn comes and let go once it is written, so the phone never holds the whole album in memory (lib/zipStream.ts).
 * - App: straight into the gallery, in an album called Orbit; on Android 9 and older one share sheet with every file
 * - Browser: a single file downloads as it is; more come as one .zip
 * `saved` is how many files went in: one that can't be loaded is left out.
 */
export async function saveFilesOneByOne(files: LazyFile[], zipName: string, title: string, watch: Watch = {}): Promise<{ result: Outcome; saved: number }> {
  if (!files.length) return { result: "failed", saved: 0 };
  let saved = 0;
  try {
    if (isNative()) {
      await clearShared();
      const [{ Filesystem, Directory }, { gallery }] = await Promise.all([import("@capacitor/filesystem"), galleryCan()]);
      const uris: string[] = [];
      const used = new Set<string>();
      const stamp = Date.now();
      let tried = 0;
      for (const f of files) {
        if (watch.stopped?.()) return { result: "stopped", saved: gallery ? saved : 0 };
        const got = await f.load();
        if (got) {
          const name = freeName(got.name, used);
          const { uri } = await Filesystem.writeFile({ path: `${SHARED}/${stamp}/${name}`, data: await blobToBase64(got.blob), directory: Directory.Cache, recursive: true });
          if (gallery) await Gallery.save({ uri, name, mime: got.blob.type || "image/jpeg" });
          else uris.push(uri);
          saved++;
        }
        watch.onStep?.(++tried);
      }
      if (!saved) return { result: "failed", saved };
      if (gallery) return { result: "saved", saved };
      const { Share } = await import("@capacitor/share");
      await Share.share({ title, files: uris, dialogTitle: title });
      return { result: "shared", saved };
    }
    if (files.length === 1) {
      const got = await files[0].load();
      return got ? { result: await saveFile(got.blob, got.name, title), saved: 1 } : { result: "failed", saved };
    }
    const { zip, count } = await zipOneByOne(files, watch);
    if (watch.stopped?.()) return { result: "stopped", saved };
    if (!count) return { result: "failed", saved };
    return { result: await saveFile(zip, zipName.endsWith(".zip") ? zipName : `${zipName}.zip`, title), saved: count };
  } catch (err) {
    return { result: err instanceof Stopped ? "stopped" : isCancel(err) ? "cancelled" : "failed", saved };
  }
}

/** Share files to another app (WhatsApp etc.); falls back to saving them. */
export async function shareFiles(files: NamedBlob[], title: string, text?: string): Promise<"shared" | "downloaded" | "cancelled" | "failed"> {
  if (isNative()) return saveFiles(files, title, title);
  const used = new Set<string>();
  const asFiles = files.map((f) => new File([f.blob], freeName(f.name, used), { type: f.blob.type || "application/octet-stream" }));
  if (typeof navigator.share === "function" && navigator.canShare?.({ files: asFiles })) {
    try {
      await navigator.share({ files: asFiles, title, text });
      return "shared";
    } catch (err) {
      return (err as DOMException)?.name === "AbortError" ? "cancelled" : "failed";
    }
  }
  return saveFiles(files, title, title);
}

/** Native share sheet for plain text (invite codes). Returns false when not in the app. */
export async function nativeShareText(title: string, text: string): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { Share } = await import("@capacitor/share");
    await Share.share({ title, text, dialogTitle: title });
  } catch {
    /* user closed the sheet */
  }
  return true;
}

const Install = registerPlugin<{ referrer(): Promise<InstallReferrer> }>("OrbitInstall");

const LAUNCH_LINK_KEY = "orbit.launchLinkHandled";

/**
 * Links that open the Android app (https://…/join/CODE via App Links, or the
 * app's own com.minionlabs.orbit://join/CODE from the /join page): the one it
 * was launched with, then any that arrive while it's running. The launch link
 * is handled once per session so a reload doesn't reopen the invite.
 * Opened without an invite link: the invite Orbit was installed for, until it is answered (lib/installInvite.ts).
 */
export async function installLinkHandler(onLink: (url: string) => void): Promise<() => void> {
  if (!isNative()) return () => {};
  const { App } = await import("@capacitor/app");
  const handle = await App.addListener("appUrlOpen", ({ url }) => onLink(url));
  try {
    const launch = await App.getLaunchUrl();
    if (launch?.url && sessionStorage.getItem(LAUNCH_LINK_KEY) !== launch.url) {
      sessionStorage.setItem(LAUNCH_LINK_KEY, launch.url);
      onLink(launch.url);
    }
    if (!codeFromLink(launch?.url ?? "")) {
      const code = await installInvite(() => Install.referrer(), localStorage);
      if (code) onLink(inviteLink(code));
    }
  } catch {
    /* no launch URL, or sessionStorage blocked */
  }
  return () => handle.remove();
}

/**
 * Android hardware back: close the top sheet/dialog first (they all listen for
 * Escape), then a step the screen itself knows (lib/backButton.ts), then a trip tab -> its Plan -> Home -> leave the app (backStep in lib/router.ts).
 */
export async function installBackButton(overlayRootId: string): Promise<() => void> {
  if (!isNative()) return () => {};
  const { App } = await import("@capacitor/app");
  const { backStep, belowHash, navigate, parseHash } = await import("./router");
  const { runBack } = await import("./backButton");
  const handle = await App.addListener("backButton", () => {
    const overlays = document.getElementById(overlayRootId);
    const sheet = !!overlays && overlays.childElementCount > 0;
    if (!sheet && runBack()) return;
    const step = backStep(sheet, parseHash(window.location.hash), belowHash());
    if (step === "close") window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    else if (step === "exit") App.exitApp();
    // Stepping back to the entry underneath keeps the history short; anything else takes this screen's place
    else navigate(step.to, { replace: !step.pop });
  });
  return () => handle.remove();
}

/**
 * Before version 140 an Android web view doesn't reach under the phone's bars: strips in the window's own colour stand
 * above and below the page. They are navy (orbit_background in colors.xml), so their icons are white on every screen.
 */
export function barsApart(platform: string, userAgent: string): boolean {
  const version = Number(/Chrome\/(\d+)/.exec(userAgent)?.[1] ?? NaN);
  return platform === "android" && version < 140;
}

/**
 * Status-bar icon colour in the app. "light" = white icons, for a screen whose top is a
 * dark photo or navy band; "dark" = dark icons on Orbit's light background. No-op in a browser.
 */
export function setStatusIcons(asked: "light" | "dark"): void {
  if (!isNative()) return;
  const icons = barsApart(Capacitor.getPlatform(), navigator.userAgent) ? "light" : asked;
  import("@capacitor/core")
    .then(({ SystemBars, SystemBarsStyle }) => SystemBars.setStyle({ style: icons === "light" ? SystemBarsStyle.Dark : SystemBarsStyle.Light }))
    .catch(() => {});
}
