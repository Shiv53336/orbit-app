"use client";

import { freeName, safeName, zipOneByOne, type LazyFile, type NamedBlob } from "./zipStream";
import { Capacitor } from "@capacitor/core";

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
    let name = safeName(f.name);
    for (let i = 2; used.has(name); i++) name = safeName(f.name).replace(/(\.\w+)?$/, (ext) => `-${i}${ext}`);
    used.add(name);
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
      const uris: string[] = [];
      const stamp = Date.now();
      for (const f of files) {
        const { uri } = await Filesystem.writeFile({ path: `shared/${stamp}/${safeName(f.name)}`, data: await blobToBase64(f.blob), directory: Directory.Cache, recursive: true });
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

/**
 * saveFiles for many or large files (an album's originals): each one is loaded only when its turn comes and
 * let go once it is written, so the phone never holds the whole album in memory (lib/zipStream.ts).
 * `saved` is how many files went in.
 */
export async function saveFilesOneByOne(files: LazyFile[], zipName: string, title: string): Promise<{ result: "shared" | "downloaded" | "cancelled" | "failed"; saved: number }> {
  if (!files.length) return { result: "failed", saved: 0 };
  if (isNative()) {
    let saved = 0;
    try {
      const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
      const uris: string[] = [];
      const used = new Set<string>();
      const stamp = Date.now();
      for (const f of files) {
        const got = await f.load();
        if (!got) continue;
        const { uri } = await Filesystem.writeFile({ path: `shared/${stamp}/${freeName(got.name, used)}`, data: await blobToBase64(got.blob), directory: Directory.Cache, recursive: true });
        uris.push(uri);
        saved++;
      }
      if (!uris.length) return { result: "failed", saved: 0 };
      await Share.share({ title, files: uris, dialogTitle: title });
      return { result: "shared", saved };
    } catch (err) {
      return { result: isCancel(err) ? "cancelled" : "failed", saved };
    }
  }
  try {
    if (files.length === 1) {
      const got = await files[0].load();
      return got ? { result: await saveFile(got.blob, got.name, title), saved: 1 } : { result: "failed", saved: 0 };
    }
    const { zip, count } = await zipOneByOne(files);
    if (!count) return { result: "failed", saved: 0 };
    return { result: await saveFile(zip, zipName.endsWith(".zip") ? zipName : `${zipName}.zip`, title), saved: count };
  } catch {
    return { result: "failed", saved: 0 };
  }
}

/** Share files to another app (WhatsApp etc.); falls back to saving them. */
export async function shareFiles(files: NamedBlob[], title: string, text?: string): Promise<"shared" | "downloaded" | "cancelled" | "failed"> {
  if (isNative()) return saveFiles(files, title, title);
  const asFiles = files.map((f) => new File([f.blob], safeName(f.name), { type: f.blob.type || "application/octet-stream" }));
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

const LAUNCH_LINK_KEY = "orbit.launchLinkHandled";

/**
 * Links that open the Android app (https://…/join/CODE via App Links, or the
 * app's own com.minionlabs.orbit://join/CODE from the /join page): the one it
 * was launched with, then any that arrive while it's running. The launch link
 * is handled once per session so a reload doesn't reopen the invite.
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
  } catch {
    /* no launch URL, or sessionStorage blocked */
  }
  return () => handle.remove();
}

/**
 * Android hardware back: close the top sheet/dialog first (they all listen for
 * Escape), then a trip tab -> its Plan -> Home -> leave the app (backStep in lib/router.ts).
 */
export async function installBackButton(overlayRootId: string): Promise<() => void> {
  if (!isNative()) return () => {};
  const { App } = await import("@capacitor/app");
  const { backStep, belowHash, navigate, parseHash } = await import("./router");
  const handle = await App.addListener("backButton", () => {
    const overlays = document.getElementById(overlayRootId);
    const step = backStep(!!overlays && overlays.childElementCount > 0, parseHash(window.location.hash), belowHash());
    if (step === "close") window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    else if (step === "exit") App.exitApp();
    // Stepping back to the entry underneath keeps the history short; anything else takes this screen's place
    else navigate(step.to, { replace: !step.pop });
  });
  return () => handle.remove();
}

/**
 * Status-bar icon colour in the app. "light" = white icons, for a screen whose top is a
 * dark photo or navy band; "dark" = dark icons on Orbit's light background. No-op in a browser.
 */
export function setStatusIcons(icons: "light" | "dark"): void {
  if (!isNative()) return;
  import("@capacitor/core")
    .then(({ SystemBars, SystemBarsStyle }) => SystemBars.setStyle({ style: icons === "light" ? SystemBarsStyle.Dark : SystemBarsStyle.Light }))
    .catch(() => {});
}
