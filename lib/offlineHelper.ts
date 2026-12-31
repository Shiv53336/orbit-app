import { savesData } from "./net";

/**
 * The website's offline helper (public/sw.js), as the page talks to it. The Android app has none: all of it is inside the app.
 */

/** The program and its styles, and Orbit's own pictures and lettering (public/sw.js has the same two). Not the films: they play only with a signal */
const BUILT = "/_next/static/";
const PICTURE = /^\/(art|icons|welcome)\/[\w-]+\.(webp|jpg|png|svg|woff2)$/;

/** The files of Orbit's own among what a page has loaded, each once: they came before the helper was there to keep them */
export function seenFiles(loaded: readonly string[], origin: string): string[] {
  const out = new Set<string>();
  for (const at of loaded) {
    let url: URL;
    try {
      url = new URL(at, origin);
    } catch {
      continue;
    }
    if (url.origin === origin && (url.pathname.startsWith(BUILT) || PICTURE.test(url.pathname))) out.add(url.pathname + url.search);
  }
  return [...out];
}

/** Everything this page was made of so far */
function loadedHere(): string[] {
  const tags = [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>("script[src]:not([nomodule]), link[href]")];
  return [...performance.getEntriesByType("resource").map((e) => e.name), ...tags.map((t) => ("src" in t ? t.src : t.href))];
}

const usable = () => process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_DISABLE_SW !== "1" && "serviceWorker" in navigator && window.isSecureContext;

/** Hands the helper the files Orbit is running on and the pictures seen so far, so one visit is enough to see them with no signal. It asks again for none that it has. */
export function keepSeen(): void {
  if (usable()) navigator.serviceWorker.controller?.postMessage({ keep: seenFiles(loadedHere(), location.origin) });
}

/** Pictures that were still on their way when the helper came are handed over this much later, in ms */
const LATE_ONES = 5_000;

export function startOfflineHelper(): void {
  if (!usable()) return;
  const helper = navigator.serviceWorker;
  // Once it looks after this page: what is loaded from then on it sees by itself. A new version of it starts empty and is handed them too
  helper.addEventListener("controllerchange", () => {
    keepSeen();
    setTimeout(keepSeen, LATE_ONES);
  });
  // And on a slow signal, those that took longer still: when Orbit is left
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) keepSeen();
  });
  helper.register("/sw.js").then(keepSeen, () => {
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
