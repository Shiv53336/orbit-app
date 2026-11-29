// Renders Android launcher icons + splash screens from the Orbit mark.
// Run after `npx cap add android` or when the brand changes: node scripts/make-android-assets.mjs
import sharp from "sharp";
import { readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const res = new URL("../android/app/src/main/res/", import.meta.url).pathname;
if (!existsSync(res)) throw new Error("android/ not found — run `npx cap add android` first");

const FROM = "#4F46E5";
const TO = "#6D28D9";

// The Orbit mark on a 40x40 grid: orbital ring, compass pin, amber moon.
const mark = `
  <ellipse cx="20" cy="20" rx="15.5" ry="6.5" transform="rotate(-26 20 20)" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="2.2"/>
  <path d="M20 9.5C16.4 9.5 13.5 12.4 13.5 16c0 4.6 6.5 12 6.5 12s6.5-7.4 6.5-12c0-3.6-2.9-6.5-6.5-6.5z" fill="#fff"/>
  <circle cx="20" cy="16" r="2.6" fill="${FROM}"/>
  <circle cx="32.5" cy="13.5" r="2.6" fill="#FBBF24"/>`;

const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${FROM}"/><stop offset="1" stop-color="${TO}"/></linearGradient></defs>`;

/** mark centred in a w×h box, occupying `scale` of the shorter side */
function markGroup(w, h, scale) {
  const size = Math.min(w, h) * scale;
  const k = size / 40;
  return `<g transform="translate(${(w - size) / 2} ${(h - size) / 2}) scale(${k})">${mark}</g>`;
}

const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const png = (buf, path) => sharp(buf).png().toFile(path);

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

for (const [d, m] of Object.entries(densities)) {
  const L = Math.round(48 * m); // legacy icon
  const F = Math.round(108 * m); // adaptive foreground canvas
  const dir = `${res}mipmap-${d}/`;
  await png(svg(L, L, `${gradient}<rect width="${L}" height="${L}" rx="${L * 0.22}" fill="url(#g)"/>${markGroup(L, L, 0.62)}`), `${dir}ic_launcher.png`);
  await png(svg(L, L, `${gradient}<circle cx="${L / 2}" cy="${L / 2}" r="${L / 2}" fill="url(#g)"/>${markGroup(L, L, 0.58)}`), `${dir}ic_launcher_round.png`);
  // Adaptive icons show the middle 72dp of 108dp; keep the mark well inside the 66dp safe zone.
  await png(svg(F, F, markGroup(F, F, 0.5)), `${dir}ic_launcher_foreground.png`);
}

// Splash images (pre-Android 12 devices), same sizes the template shipped with.
for (const dir of (await readdir(res)).filter((n) => n.startsWith("drawable"))) {
  const file = `${res}${dir}/splash.png`;
  if (!existsSync(file)) continue;
  const { width: w, height: h } = await sharp(file).metadata();
  await png(svg(w, h, `${gradient}<rect width="${w}" height="${h}" fill="url(#g)"/>${markGroup(w, h, 0.3)}`), file);
}

await writeFile(
  `${res}drawable/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient android:angle="315" android:startColor="${FROM}" android:endColor="${TO}" android:type="linear" />
</shape>
`,
);

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
await writeFile(`${res}mipmap-anydpi-v26/ic_launcher.xml`, adaptive);
await writeFile(`${res}mipmap-anydpi-v26/ic_launcher_round.xml`, adaptive);
await writeFile(
  `${res}values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${FROM}</color>
</resources>
`,
);
console.log("android icons + splash written");
