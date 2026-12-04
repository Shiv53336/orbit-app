// Copies MapLibre (library + web worker) and pdf.js (itinerary import) into public/vendor. The app loads it
// from its own origin on demand instead of bundling it: the bundler would
// otherwise copy every file in maplibre-gl/dist (~5 MB) into the build, and
// this keeps the map off the first-load path. Works in the Android WebView and
// offline through the service worker.
// Runs on `npm install` / `npm ci` (postinstall); the output is git-ignored.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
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

// pdf.js (legacy build: runs in older Android WebViews) for reading itinerary PDFs on the phone.
const pdf = join(root, "node_modules", "pdfjs-dist");
if (existsSync(join(pdf, "legacy", "build", "pdf.min.mjs"))) {
  const pdfOut = join(outDir, "pdfjs");
  mkdirSync(join(pdfOut, "wasm"), { recursive: true });
  copyFileSync(join(pdf, "legacy", "build", "pdf.min.mjs"), join(pdfOut, "pdf.js"));
  copyFileSync(join(pdf, "legacy", "build", "pdf.worker.min.mjs"), join(pdfOut, "pdf.worker.js"));
  // decoders for scanned pages (JPEG 2000 / JBIG2)
  for (const f of readdirSync(join(pdf, "wasm"))) if (f.endsWith(".wasm") && !f.startsWith("quickjs")) copyFileSync(join(pdf, "wasm", f), join(pdfOut, "wasm", f));
  console.log("[copy-vendor] public/vendor/pdfjs/");
} else {
  console.warn("[copy-vendor] pdfjs-dist not installed yet — skipping");
}
