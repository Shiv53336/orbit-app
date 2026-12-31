/* Orbit service worker — makes the app shell open with no signal.
   Trip data, photos and vault files already live on the device (localStorage + IndexedDB),
   so caching the shell is all that's needed for a fully offline vault. */
const VERSION = "orbit-v0-5";
const SHELL = ["/", "/manifest.webmanifest", "/icons/icon.svg", "/icons/icon-192.png"];

/* The small drawings of stops (lib/silhouette.ts KINDS, about 1.4 MB): a stop typed with no signal has its picture too.
   The big scenes are kept once they are seen. Fetched when the page asks, once a trip is open (lib/offlineHelper.ts). */
const KINDS =
  "temple temple-2 temple-3 temple-4 temple-5 temple-6 temple-7 temple-8 temple-9 temple-10 temple-11 temple-12 temple-13 temple-14 temple-15 stupa shrine church mosque pagoda fort castle palace ruins ruins-2 columns monument statue museum tower clock keep spire minar lighthouse bridge street market market-2 shop park stadium beach sea island lake lake-2 waterfall river ghat ghat-2 ghat-3 mountain snow desert forest bamboo cave view trek city cafe food thali chaat drink night show theatre hotel train bus flight car road ship";
const ART = ["/art/own-stop.jpg", "/art/own-stop-dark.jpg", ...KINDS.split(" ").map((k) => `/art/p-${k}.jpg`)];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Orbit's own pictures and lettering (lib/offlineHelper.ts has the same) */
const PICTURE = /^\/(art|icons|welcome)\/[\w-]+\.(webp|jpg|png|svg|woff2)$/;

/** Keep this file unless it is kept already: the browser's own copy if it has one, so what was seen isn't fetched twice.
    One that fails is left out, without losing the others. */
const keep = (cache, path) =>
  cache
    .match(path, { ignoreVary: true })
    .then((hit) => hit || fetch(path, { cache: "force-cache" }).then((res) => (res.ok ? cache.put(path, res) : undefined)))
    .catch(() => undefined);

/* What the page asks for (lib/offlineHelper.ts): `keep`, the program files and pictures it loaded before this helper was
   there, or one visit would not be enough to see Orbit with no signal; `art`, the small drawings, one after another. */
self.addEventListener("message", (event) => {
  const { keep: files, art } = event.data || {};
  const seen = Array.isArray(files) ? files.filter((f) => typeof f === "string" && (f.startsWith("/_next/static/") || PICTURE.test(f))) : [];
  if (!seen.length && !art) return;
  event.waitUntil(
    caches.open(VERSION).then(async (cache) => {
      await Promise.all(seen.map((f) => keep(cache, f)));
      if (art) for (const f of ART) await keep(cache, f);
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: network first, fall back to the cached shell (the app is a single hash-routed page).
  // Only the app itself refreshes the cached shell: /join, /privacy and /delete-account are separate pages.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && url.pathname === "/") {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(() => caches.match("/").then((r) => r || Response.error())),
    );
    return;
  }

  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Everything else same-origin: stale-while-revalidate. A picture is the same whoever asks for it, an image or this helper.
  event.respondWith(
    caches.match(req, { ignoreVary: PICTURE.test(url.pathname) }).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit || Response.error());
      return hit || net;
    }),
  );
});
