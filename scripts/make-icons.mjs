// Renders every app icon and launch image from public/icons/icon.svg (run: npm run icons)
//   PWA:     public/icons/icon-192.png, icon-512.png, apple-touch-icon.png, maskable-512.png
//   Android: launcher icons (legacy, round, adaptive foreground) and the pre-Android-12 splash.png
//   Play:    store/play-icon-512.png, the Play Console listing icon (full square: Play adds the corners)
import sharp from "sharp";
import { mkdir, readFile, stat } from "node:fs/promises";

const NAVY = "#14213D";
const svg = (await readFile(new URL("../public/icons/icon.svg", import.meta.url))).toString();
const at = (rel) => new URL(`../${rel}`, import.meta.url).pathname;
const png = (src, size) => sharp(Buffer.from(src)).resize(size, size).png();

// ---- PWA ----
await png(svg, 192).toFile(at("public/icons/icon-192.png"));
await png(svg, 512).toFile(at("public/icons/icon-512.png"));
await sharp(Buffer.from(svg)).resize(180, 180).flatten({ background: NAVY }).png().toFile(at("public/icons/apple-touch-icon.png"));
// Maskable: full-bleed, mark kept inside the central safe zone (Android crops to a circle/squircle).
const maskable = svg.replace('rx="116"', 'rx="0"').replace("scale(8.6)", "scale(6.6)");
await png(maskable, 512).toFile(at("public/icons/maskable-512.png"));

// ---- Google Play listing icon: 512 full square, 32-bit PNG; Play applies the rounded mask and shadow ----
const play = svg.replace('rx="116"', 'rx="0"').replace("scale(8.6)", "scale(8.85)");
await mkdir(at("store"), { recursive: true });
await sharp(Buffer.from(play)).resize(512, 512).ensureAlpha().png().toFile(at("store/play-icon-512.png"));

// ---- Android ----
const RES = "android/app/src/main/res";
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// The mark alone on a transparent square (no background tile)
const markOnly = (scale) => svg.replace(/<rect[^>]*\/>/, "").replace("scale(8.6)", `scale(${scale})`);
const round = svg.replace('rx="116"', 'rx="256"');
for (const [d, k] of Object.entries(DENSITIES)) {
  await png(svg, 48 * k).toFile(at(`${RES}/mipmap-${d}/ic_launcher.png`));
  await png(round, 48 * k).toFile(at(`${RES}/mipmap-${d}/ic_launcher_round.png`));
  // Adaptive foreground: 108dp canvas, the mark inside the 66dp safe zone
  await png(markOnly(6.2), 108 * k).toFile(at(`${RES}/mipmap-${d}/ic_launcher_foreground.png`));
}

// Pre-Android-12 launch image: navy with the mark in the middle, at the size each folder already uses
const splashes = ["drawable", ...["land", "port"].flatMap((o) => Object.keys(DENSITIES).map((d) => `drawable-${o}-${d}`))];
for (const dir of splashes) {
  const file = at(`${RES}/${dir}/splash.png`);
  try {
    await stat(file);
  } catch {
    continue;
  }
  const { width, height } = await sharp(file).metadata();
  const side = Math.round(Math.min(width, height) * 0.42);
  const mark = await png(markOnly(9.5), side).toBuffer();
  await sharp({ create: { width, height, channels: 4, background: NAVY } })
    .composite([{ input: mark, left: Math.round((width - side) / 2), top: Math.round((height - side) / 2) }])
    .png()
    .toFile(file);
}
console.log("icons written");
