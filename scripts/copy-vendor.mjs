// Copies MapLibre (library + web worker) into public/vendor. The app loads it
// from its own origin on demand instead of bundling it: the bundler would
// otherwise copy every file in maplibre-gl/dist (~5 MB) into the build, and
// this keeps the map off the first-load path. Works in the Android WebView and
// offline through the service worker.
// Runs on `npm install` / `npm ci` (postinstall); the output is git-ignored.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "node_modules", "maplibre-gl", "dist");
const src = join(dist, "maplibre-gl-worker.mjs");
const outDir = join(root, "public", "vendor");
if (!existsSync(src)) {
  console.warn("[copy-vendor] maplibre-gl not installed yet — skipping");
  process.exit(0);
}
mkdirSync(outDir, { recursive: true });
// .js, not .mjs: every static host and the Android WebView serve .js as JavaScript (module workers need that).
copyFileSync(src, join(outDir, "maplibre-gl-worker.js"));
copyFileSync(join(dist, "maplibre-gl.mjs"), join(outDir, "maplibre-gl.js"));
console.log("[copy-vendor] public/vendor/maplibre-gl.js + maplibre-gl-worker.js");
