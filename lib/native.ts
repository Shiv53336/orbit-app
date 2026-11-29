"use client";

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
      const safeName = fileName.replace(/[^\w.\-]+/g, "_") || "orbit-file";
      const { uri } = await Filesystem.writeFile({
        path: `shared/${Date.now()}-${safeName}`,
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

/**
 * Android hardware back: close the top sheet/dialog first (they all listen for
 * Escape), then go back through the hash routes, then leave the app.
 */
export async function installBackButton(overlayRootId: string): Promise<() => void> {
  if (!isNative()) return () => {};
  const { App } = await import("@capacitor/app");
  const handle = await App.addListener("backButton", ({ canGoBack }) => {
    const overlays = document.getElementById(overlayRootId);
    if (overlays && overlays.childElementCount > 0) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    } else if (canGoBack && window.location.hash && window.location.hash !== "#orbits") {
      window.history.back();
    } else {
      App.exitApp();
    }
  });
  return () => handle.remove();
}
