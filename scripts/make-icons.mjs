// Renders the PWA PNG icons from public/icons/icon.svg (run: node scripts/make-icons.mjs)
import sharp from "sharp";
import { readFile } from "node:fs/promises";

const svg = await readFile(new URL("../public/icons/icon.svg", import.meta.url));
const out = (name) => new URL(`../public/icons/${name}`, import.meta.url).pathname;

await sharp(svg).resize(192, 192).png().toFile(out("icon-192.png"));
await sharp(svg).resize(512, 512).png().toFile(out("icon-512.png"));
await sharp(svg).resize(180, 180).flatten({ background: "#4F46E5" }).png().toFile(out("apple-touch-icon.png"));

// Maskable: full-bleed gradient, mark kept inside the central safe zone (Android crops to a circle/squircle).
const maskable = Buffer.from(
  svg
    .toString()
    .replace('rx="116"', 'rx="0"')
    .replace("scale(8.6)", "scale(6.6)"),
);
await sharp(maskable).resize(512, 512).png().toFile(out("maskable-512.png"));
console.log("icons written");
