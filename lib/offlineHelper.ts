import { savesData } from "./net";

/**
 * The website's offline helper (public/sw.js), as the page talks to it. The Android app has none: all of it is inside the app.
 */

const BUILT = "/_next/static/";

/** The program and style files among what a page has loaded, each once: they came before the helper was there to keep them */
export function programFiles(loaded: readonly string[], origin: string): string[] {
  const out = new Set<string>();
  for (const at of loaded) {
    let url: URL;
    try {
      url = new URL(at, origin);
    } catch {
      continue;
    }
    if (url.origin === origin && url.pathname.startsWith(BUILT)) out.add(url.pathname + url.search);
  }
  return [...out];
}

/** Everything this page was made of so far */
function loadedHere(): string[] {
  const tags = [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src]:not([nomodule]), link[href]")];
  return [...performance.getEntriesByType("resource").map((e) => e.name), ...tags.map((t) => ("src" in t ? t.src : t.href))];
}

const usable = () => process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_DISABLE_SW !== "1" && "serviceWorker" in navigator && window.isSecureContext;

/** Hands the helper the files Orbit is running on, so one visit is enough to open it with no signal. It asks again for none that it has. */
export function keepProgram(): void {
  if (usable()) navigator.serviceWorker.controller?.postMessage({ keep: programFiles(loadedHere(), location.origin) });
}

export function startOfflineHelper(): void {
  if (!usable()) return;
  const helper = navigator.serviceWorker;
  // Once it looks after this page: what is loaded from then on it sees by itself. A new version of it starts empty and is handed them too
  helper.addEventListener("controllerchange", keepProgram);
  helper.register("/sw.js").then(keepProgram, () => {
    /* sandboxed frames and some webviews refuse service workers — the app still works online */
  });
}

/** How long a trip has been open before its small drawings are fetched for later, in ms */
const ART_AFTER = 10_000;

/** A trip is open: fetch the small drawings of stops for when there is no signal, once the screen is quiet, and not for somebody who saves data. */
export function keepDrawings(): () => void {
  if (!usable()) return () => undefined;
  const t = setTimeout(() => {
    if (!savesData()) navigator.serviceWorker.controller?.postMessage({ art: true });
  }, ART_AFTER);
  return () => clearTimeout(t);
}
